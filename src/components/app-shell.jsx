import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, AppState, Share } from 'react-native';
import * as Updates from 'expo-updates';
import { usePathname, useRouter } from 'expo-router';
import { getDatabase } from '../db/database';
import { createBackup, serializeBackup } from '../db/backup';
import { getActiveRoutines } from '../db/routines';
import {
  DEFAULT_REST_SETTINGS,
  getRestSettings,
  saveRestSettings,
} from '../db/settings';
import {
  askNotificationPermissionOnce,
  configureRestNotifications,
} from '../utils/rest-notifications';
import { applyUpdate, checkAndFetchUpdate } from '../utils/ota';
import { toISODate } from '../utils/format';
import RestoreBackupModal from './restore-backup-modal';
import SettingsDrawer from './settings-drawer';
import { useAppTheme } from './theme-provider';

const ShellContext = createContext({
  openMenu: () => {},
  restSettings: DEFAULT_REST_SETTINGS,
  dataChange: { id: 0, reset: false },
});

/**
 * Barra lateral (ajustes y navegación) disponible en todas las pantallas.
 * Vive en el layout raíz: aloja el panel, la restauración de copias y los
 * ajustes compartidos (progresión, cronómetro de descanso, avisos).
 *
 * `dataChange` avisa a las pantallas que cambió algo que afecta lo que
 * muestran (ventana de progresión o una copia restaurada).
 */
export function AppShellProvider({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { reloadTheme } = useAppTheme();
  // Actualización OTA ya descargada, lista para aplicar al reiniciar
  const { isUpdatePending } = Updates.useUpdates();

  const [menuOpen, setMenuOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [progressionWeeks, setProgressionWeeks] = useState(2);
  const [savingWeeks, setSavingWeeks] = useState(false);
  const [catalogCount, setCatalogCount] = useState(0);
  const [routinesCount, setRoutinesCount] = useState(0);
  const [restSettings, setRestSettings] = useState(DEFAULT_REST_SETTINGS);
  const [dataChange, setDataChange] = useState({ id: 0, reset: false });

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const db = await getDatabase();
      const [settingsRow, catalogRow, active, rest] = await Promise.all([
        db.getFirstAsync(
          'SELECT progression_weeks FROM app_settings WHERE id = 1;'
        ),
        db.getFirstAsync(
          'SELECT COUNT(*) AS total FROM exercises WHERE is_active = 1;'
        ),
        getActiveRoutines(db),
        getRestSettings(db),
      ]);
      if (!mountedRef.current) return;
      setProgressionWeeks(Number(settingsRow?.progression_weeks) === 1 ? 1 : 2);
      setCatalogCount(Number(catalogRow?.total) || 0);
      setRoutinesCount(active.length);
      setRestSettings(rest);
    } catch (err) {
      console.error('Error cargando los ajustes:', err);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Al iniciar la app: canales de notificación (Android) y, una sola vez, el
  // permiso de notificaciones (diálogo del sistema). Si se rechaza, la app
  // sigue igual y no se vuelve a pedir.
  useEffect(() => {
    (async () => {
      await configureRestNotifications();
      await askNotificationPermissionOnce();
    })();
  }, []);

  // Al volver a primer plano se busca una actualización OTA (sin bloquear).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkAndFetchUpdate();
    });
    return () => subscription.remove();
  }, []);

  const openMenu = useCallback(() => {
    refresh();
    setMenuOpen(true);
  }, [refresh]);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  const notifyDataChanged = useCallback((reset) => {
    setDataChange((current) => ({ id: current.id + 1, reset }));
  }, []);

  const handleChangeWeeks = useCallback(
    async (weeks) => {
      try {
        setSavingWeeks(true);
        setProgressionWeeks(weeks);
        const db = await getDatabase();
        await db.runAsync(
          'UPDATE app_settings SET progression_weeks = ? WHERE id = 1;',
          [weeks]
        );
        notifyDataChanged(false);
      } catch (err) {
        console.error('Error guardando semanas:', err);
        Alert.alert('Ajustes', 'No se pudo guardar el cambio.');
        refresh();
      } finally {
        if (mountedRef.current) setSavingWeeks(false);
      }
    },
    [notifyDataChanged, refresh]
  );

  const handleChangeRest = useCallback(
    async (patch) => {
      setRestSettings((current) => ({ ...current, ...patch }));

      try {
        const db = await getDatabase();
        setRestSettings(await saveRestSettings(db, patch));
      } catch (err) {
        console.error('Error guardando el cronómetro de descanso:', err);
        Alert.alert('Ajustes', 'No se pudo guardar el cambio.');
        refresh();
        return;
      }

    },
    [refresh]
  );

  const handleNavigate = useCallback(
    (path) => {
      if (pathname === path) return;
      router.navigate(path);
    },
    [pathname, router]
  );

  const handleExportBackup = useCallback(() => {
    // Esperamos a que el panel termine de cerrarse antes de abrir "compartir"
    setTimeout(async () => {
      try {
        const db = await getDatabase();
        const backup = await createBackup(db);
        await Share.share({
          title: `Respaldo My Gym ${toISODate()}`,
          message: serializeBackup(backup),
        });
      } catch (err) {
        console.error('Error exportando la copia de seguridad:', err);
        Alert.alert('Respaldo', 'No se pudo exportar la copia de seguridad.');
      }
    }, 400);
  }, []);

  const handleOpenRestore = useCallback(() => {
    setTimeout(() => setRestoreOpen(true), 350);
  }, []);

  const handleRestored = useCallback(async () => {
    await reloadTheme();
    await refresh();
    notifyDataChanged(true);
    // Las demás pantallas recargan al volver a mostrarse; se vuelve al inicio.
    router.navigate('/');
  }, [notifyDataChanged, refresh, reloadTheme, router]);

  const value = useMemo(
    () => ({ openMenu, restSettings, dataChange }),
    [openMenu, restSettings, dataChange]
  );

  return (
    <ShellContext.Provider value={value}>
      {children}

      <SettingsDrawer
        visible={menuOpen}
        onClose={closeMenu}
        pathname={pathname}
        progressionWeeks={progressionWeeks}
        saving={savingWeeks}
        onChangeWeeks={handleChangeWeeks}
        catalogCount={catalogCount}
        routinesCount={routinesCount}
        onNavigate={handleNavigate}
        restSettings={restSettings}
        onChangeRestSettings={handleChangeRest}
        updatePending={isUpdatePending}
        onApplyUpdate={applyUpdate}
        onExportBackup={handleExportBackup}
        onRestoreBackup={handleOpenRestore}
      />

      <RestoreBackupModal
        visible={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        onRestored={handleRestored}
      />
    </ShellContext.Provider>
  );
}

export function useAppShell() {
  return useContext(ShellContext);
}
