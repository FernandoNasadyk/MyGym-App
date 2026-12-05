import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { radius, spacing } from '../constants/app-theme';
import {
  REST_MAX_SECONDS,
  REST_MIN_SECONDS,
  REST_PRESETS,
  REST_STEP_SECONDS,
} from '../constants/training';
import { formatRestDuration } from '../utils/format';
import { useAppTheme, useStyles } from './theme-provider';

function NavRow({ glyph, title, subtitle, onPress, active = false }) {
  const { styles } = useStyles(createStyles);
  return (
    <TouchableOpacity
      style={[styles.navRow, active && styles.navRowActive]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={title}
    >
      <View style={[styles.navIcon, active && styles.navIconActive]}>
        <Text style={styles.navIconText}>{glyph}</Text>
      </View>

      <View style={styles.navText}>
        <Text style={[styles.navTitle, active && styles.navTitleActive]}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.navSubtitle}>{subtitle}</Text> : null}
      </View>

      <Text style={styles.navChevron}>›</Text>
    </TouchableOpacity>
  );
}

/**
 * Panel lateral (disponible en todas las pantallas): navegación entre
 * secciones con la actual resaltada, preferencia de progresión, cronómetro de
 * descanso, tema (claro/oscuro) y respaldo de datos.
 */
export default function SettingsDrawer({
  visible,
  onClose,
  pathname = '/',
  progressionWeeks,
  saving,
  onChangeWeeks,
  catalogCount,
  routinesCount = 0,
  onNavigate,
  restSettings,
  onChangeRestSettings,
  notifications,
  onRequestNotifications,
  onExportBackup,
  onRestoreBackup,
}) {
  const { styles, colors } = useStyles(createStyles);
  const { mode, setMode } = useAppTheme();
  const rest = restSettings || { enabled: true, seconds: 90, sound: false };
  const notificationsGranted = notifications?.status === 'granted';

  // Sección actual (el editor de un día cuenta como parte de Rutinas).
  const isActive = (path) =>
    path === '/' ? pathname === '/' : pathname.startsWith(path);

  const navigateTo = (path) => {
    onClose();
    onNavigate(path);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Cerrar ajustes"
        />

        <SafeAreaView
          style={styles.sheet}
          edges={['top', 'bottom', 'right']}
        >
          <ScrollView
            contentContainerStyle={styles.sheetContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              <View>
                <Text style={styles.eyebrow}>MI GYM</Text>
                <Text style={styles.title}>Ajustes</Text>
              </View>

              <TouchableOpacity
                style={styles.closeButton}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Cerrar ajustes"
              >
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionLabel}>Entrenamiento</Text>

            <View style={styles.navGroup}>
              <NavRow
                glyph="●"
                title="Entrenamiento de hoy"
                subtitle="Tu rutina del día"
                active={isActive('/')}
                onPress={() => navigateTo('/')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="▤"
                title="Rutinas"
                active={isActive('/routine')}
                subtitle={`Cargá ejercicios en cada día · ${routinesCount} ${
                  routinesCount === 1 ? 'día activo' : 'días activos'
                }`}
                onPress={() => navigateTo('/routines')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="↺"
                title="Historial de sesiones"
                subtitle="Revisá tus sesiones · filtrá por ejercicio"
                active={isActive('/history')}
                onPress={() => navigateTo('/history')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="▲"
                title="Progreso y comparativas"
                subtitle="Tu carga real: semana vs. semana o mes anterior"
                active={isActive('/progress')}
                onPress={() => navigateTo('/progress')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="▦"
                title="Catálogo de ejercicios"
                subtitle={`${catalogCount} ${
                  catalogCount === 1 ? 'ejercicio cargado' : 'ejercicios cargados'
                }`}
                active={isActive('/exercises')}
                onPress={() => navigateTo('/exercises')}
              />
            </View>

            <Text style={styles.sectionLabel}>Progresión</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ventana para subir peso</Text>
              <Text style={styles.cardHint}>
                Cuántas semanas tienen que pasar con el mismo peso, llegando al
                máximo de repeticiones, para que la app te sugiera subir de peso.
              </Text>

              <View style={styles.options}>
                {[1, 2].map((weeks) => {
                  const active = progressionWeeks === weeks;
                  return (
                    <TouchableOpacity
                      key={weeks}
                      style={[styles.option, active && styles.optionActive]}
                      onPress={() => onChangeWeeks(weeks)}
                      disabled={saving}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Progresión de ${weeks} ${
                        weeks === 1 ? 'semana' : 'semanas'
                      }`}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          active && styles.optionTextActive,
                        ]}
                      >
                        {weeks} {weeks === 1 ? 'semana' : 'semanas'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Text style={styles.sectionLabel}>Descanso</Text>

            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.cardTitle}>Cronómetro de descanso</Text>
                  <Text style={styles.cardHint}>
                    Se inicia solo al confirmar una serie con ✓.
                  </Text>
                </View>
                <Switch
                  value={rest.enabled}
                  onValueChange={(value) => onChangeRestSettings?.({ enabled: value })}
                  trackColor={{ false: colors.surfaceHigh, true: colors.primaryBorder }}
                  thumbColor={rest.enabled ? colors.primary : colors.textFaint}
                  accessibilityLabel="Activar el cronómetro de descanso"
                />
              </View>

              <View style={rest.enabled ? null : styles.dimmed}>
                <Text style={styles.cardTitle}>Duración</Text>

                <View style={styles.restStepper}>
                  <TouchableOpacity
                    style={[
                      styles.restStepButton,
                      rest.seconds <= REST_MIN_SECONDS && styles.restStepDisabled,
                    ]}
                    onPress={() =>
                      onChangeRestSettings?.({ seconds: rest.seconds - REST_STEP_SECONDS })
                    }
                    disabled={!rest.enabled || rest.seconds <= REST_MIN_SECONDS}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Restar 15 segundos al descanso"
                  >
                    <Text style={styles.restStepText}>−</Text>
                  </TouchableOpacity>

                  <Text style={styles.restDuration}>
                    {formatRestDuration(rest.seconds)}
                  </Text>

                  <TouchableOpacity
                    style={[
                      styles.restStepButton,
                      rest.seconds >= REST_MAX_SECONDS && styles.restStepDisabled,
                    ]}
                    onPress={() =>
                      onChangeRestSettings?.({ seconds: rest.seconds + REST_STEP_SECONDS })
                    }
                    disabled={!rest.enabled || rest.seconds >= REST_MAX_SECONDS}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Sumar 15 segundos al descanso"
                  >
                    <Text style={styles.restStepText}>+</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.restPresets}>
                  {REST_PRESETS.map((seconds) => {
                    const active = rest.seconds === seconds;
                    return (
                      <TouchableOpacity
                        key={seconds}
                        style={[styles.restPreset, active && styles.optionActive]}
                        onPress={() => onChangeRestSettings?.({ seconds })}
                        disabled={!rest.enabled}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Descanso de ${formatRestDuration(seconds)}`}
                      >
                        <Text
                          style={[
                            styles.optionText,
                            active && styles.optionTextActive,
                          ]}
                        >
                          {formatRestDuration(seconds)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.cardTitle}>Sonido al terminar</Text>
                  <Text style={styles.cardHint}>
                    Además de la vibración, suena un aviso al terminar.
                  </Text>
                </View>
                <Switch
                  value={rest.sound}
                  onValueChange={(value) => onChangeRestSettings?.({ sound: value })}
                  trackColor={{ false: colors.surfaceHigh, true: colors.primaryBorder }}
                  thumbColor={rest.sound ? colors.primary : colors.textFaint}
                  accessibilityLabel="Activar el sonido al terminar el descanso"
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.cardTitle}>Aviso con la app cerrada</Text>
                  <Text style={styles.cardHint}>
                    {notificationsGranted
                      ? 'Activo: llega una notificación al terminar, aunque cierres la app o bloquees la pantalla.'
                      : 'Desactivado: sin permiso de notificaciones, el aviso solo llega con la app abierta.'}
                  </Text>
                </View>
                {!notificationsGranted ? (
                  <TouchableOpacity
                    style={styles.notifButton}
                    onPress={onRequestNotifications}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Activar las notificaciones"
                  >
                    <Text style={styles.notifButtonText}>Activar</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <Text style={styles.cardHint}>
                La vibración siempre está activa cuando termina la cuenta.
              </Text>
            </View>

            <Text style={styles.sectionLabel}>Apariencia</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Tema</Text>
              <Text style={styles.cardHint}>
                Elegí entre modo claro u oscuro.
              </Text>

              <View style={styles.options}>
                {[
                  { value: 'light', label: '☀ Modo claro' },
                  { value: 'dark', label: '☾ Modo oscuro' },
                ].map((option) => {
                  const active = mode === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      style={[styles.option, active && styles.optionActive]}
                      onPress={() => setMode(option.value)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={option.label}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          active && styles.optionTextActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Text style={styles.sectionLabel}>Respaldo</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Copia de seguridad</Text>
              <Text style={styles.cardHint}>
                Exportá todos tus datos (rutinas, ejercicios, historial y
                ajustes) para guardarlos donde quieras, o restaurá una copia
                anterior. No necesita internet ni cuenta.
              </Text>

              <View style={styles.options}>
                <TouchableOpacity
                  style={styles.option}
                  onPress={() => {
                    onClose();
                    onExportBackup?.();
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Exportar copia de seguridad"
                >
                  <Text style={styles.optionText}>⇪ Exportar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.option}
                  onPress={() => {
                    onClose();
                    onRestoreBackup?.();
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Restaurar copia de seguridad"
                >
                  <Text style={styles.optionText}>⇩ Restaurar</Text>
                </TouchableOpacity>
              </View>
            </View>

            <Text style={styles.sectionLabel}>Datos</Text>

            <View style={styles.card}>
              <Text style={styles.cardHint}>
                Todo se guarda en tu teléfono. No hace
                falta internet ni cuenta.
              </Text>
            </View>

            <Text style={styles.footer}>My Gym · v1.1.1</Text>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
  },
  sheet: {
    width: '82%',
    maxWidth: 340,
    backgroundColor: colors.bgSoft,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  sheetContent: {
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 2,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  closeText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
  sectionLabel: {
    color: colors.textFaint,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
  },
  navGroup: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  navIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  navIconText: {
    color: colors.primaryText,
    fontSize: 17,
    fontWeight: '800',
  },
  navText: {
    flex: 1,
    gap: 2,
  },
  navRowActive: {
    backgroundColor: colors.primarySoft,
  },

  navIconActive: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
  },

  navTitleActive: {
    color: colors.primaryText,
  },

  notifButton: {
    paddingVertical: 9,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.primaryStrong,
  },

  notifButtonText: {
    color: colors.onPrimary,
    fontSize: 13,
    fontWeight: '800',
  },

  navTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  navSubtitle: {
    color: colors.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  navChevron: {
    color: colors.textFaint,
    fontSize: 22,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: 64,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: spacing.sm,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  cardHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },

  switchText: {
    flex: 1,
    gap: 2,
  },

  dimmed: {
    opacity: 0.45,
  },

  restStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    marginVertical: spacing.sm,
  },

  restStepButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: 1,
    borderColor: colors.border,
  },

  restStepDisabled: {
    opacity: 0.4,
  },

  restStepText: {
    color: colors.primaryText,
    fontSize: 22,
    fontWeight: '800',
    marginTop: -2,
  },

  restDuration: {
    minWidth: 84,
    textAlign: 'center',
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
  },

  restPresets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },

  restPreset: {
    flexGrow: 1,
    minWidth: 56,
    paddingVertical: 9,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },

  options: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  option: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: radius.md,
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  optionText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  optionTextActive: {
    color: colors.primaryText,
  },
  footer: {
    color: colors.textFaint,
    fontSize: 10,
    textAlign: 'center',
    marginTop: spacing.md,
    letterSpacing: 0.6,
  },
});
