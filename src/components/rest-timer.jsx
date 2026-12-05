import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { radius, spacing } from '../constants/app-theme';
import { formatClock } from '../utils/format';
import { notifyRestFinished } from '../utils/rest-alert';
import {
  cancelRestNotification,
  dismissRestNotifications,
  scheduleRestNotification,
} from '../utils/rest-notifications';
import { useStyles } from './theme-provider';

/**
 * Cronómetro de descanso: cuenta regresiva que se reinicia cada vez que cambia
 * `run.id` (al confirmar una serie). Se puede pausar, reiniciar o cerrar.
 *
 * Aviso al terminar (sin duplicar):
 * - App abierta: vibra siempre y, si se activó, suena (aviso inmediato).
 * - App en segundo plano, cerrada o pantalla bloqueada: llega una notificación
 *   local programada para la hora exacta de fin. Se cancela y reprograma al
 *   pausar, reanudar, reiniciar o cerrar.
 *
 * La cuenta se calcula con la hora de fin (no sumando ticks), así sigue
 * siendo exacta si la app estuvo un rato en segundo plano.
 */
export default function RestTimer({ run, soundEnabled, onClose }) {
  const { styles } = useStyles(createStyles);

  const [remainingMs, setRemainingMs] = useState(run.seconds * 1000);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);

  const endsAtRef = useRef(Date.now() + run.seconds * 1000);
  const pausedRef = useRef(false);
  const finishedRef = useRef(false);
  const remainingRef = useRef(run.seconds * 1000);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  // Notificación programada (id) y un contador para descartar programaciones
  // que terminan de resolverse después de haber sido canceladas.
  const notificationIdRef = useRef(null);
  const scheduleTokenRef = useRef(0);
  // Terminó con la app fuera de pantalla y sin notificación: avisar al volver.
  const lateAlertRef = useRef(false);

  const totalMs = run.seconds * 1000;

  const cancelNotification = useCallback(() => {
    scheduleTokenRef.current += 1;
    const id = notificationIdRef.current;
    notificationIdRef.current = null;
    if (id) cancelRestNotification(id);
  }, []);

  const scheduleNotification = useCallback(
    (ms) => {
      cancelNotification();
      const token = scheduleTokenRef.current;
      scheduleRestNotification({ seconds: ms / 1000, sound: soundRef.current })
        .then((id) => {
          if (!id) return;
          if (token !== scheduleTokenRef.current) {
            cancelRestNotification(id);
            return;
          }
          notificationIdRef.current = id;
        })
        .catch(() => {});
    },
    [cancelNotification]
  );

  const tick = useCallback(() => {
    if (pausedRef.current) return;

    const isActive = AppState.currentState === 'active';

    if (finishedRef.current) {
      // Volvió a la app después de terminar: sin aviso nuevo si ya llegó la
      // notificación; si no había (sin permiso), se avisa ahora.
      if (isActive) {
        dismissRestNotifications();
        if (lateAlertRef.current) {
          lateAlertRef.current = false;
          notifyRestFinished({ sound: soundRef.current });
        }
      }
      return;
    }

    const left = endsAtRef.current - Date.now();
    if (left > 0) {
      remainingRef.current = left;
      setRemainingMs(left);
      return;
    }

    finishedRef.current = true;
    remainingRef.current = 0;
    setRemainingMs(0);
    setFinished(true);

    if (isActive) {
      // Aviso inmediato en pantalla; la notificación ya no hace falta.
      cancelNotification();
      notifyRestFinished({ sound: soundRef.current });
    } else if (!notificationIdRef.current) {
      lateAlertRef.current = true;
    }
  }, [cancelNotification]);

  const restart = useCallback(() => {
    const ms = run.seconds * 1000;
    endsAtRef.current = Date.now() + ms;
    remainingRef.current = ms;
    pausedRef.current = false;
    finishedRef.current = false;
    lateAlertRef.current = false;
    setPaused(false);
    setFinished(false);
    setRemainingMs(ms);
    scheduleNotification(ms);
  }, [run.seconds, scheduleNotification]);

  // Una serie nueva confirmada (otro run.id) reinicia la cuenta.
  useEffect(() => {
    restart();
  }, [run.id, restart]);

  useEffect(() => {
    const timer = setInterval(tick, 250);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [tick]);

  // Al cerrar el cronómetro (se desmonta) se cancela la notificación pendiente.
  useEffect(() => cancelNotification, [cancelNotification]);

  const togglePause = () => {
    if (finishedRef.current) return;

    if (pausedRef.current) {
      endsAtRef.current = Date.now() + remainingRef.current;
      pausedRef.current = false;
      setPaused(false);
      scheduleNotification(remainingRef.current);
    } else {
      remainingRef.current = Math.max(0, endsAtRef.current - Date.now());
      setRemainingMs(remainingRef.current);
      pausedRef.current = true;
      setPaused(true);
      cancelNotification();
    }
  };

  const ratio = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
  const label = finished
    ? '¡Descanso terminado!'
    : paused
      ? 'Descanso en pausa'
      : 'Descanso';

  return (
    <View style={[styles.container, finished && styles.containerFinished]}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
      </View>

      <View style={styles.row}>
        <View style={styles.timeBox}>
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
          <Text
            style={[styles.time, finished && styles.timeFinished]}
            accessibilityLabel={`Tiempo restante ${formatClock(remainingMs / 1000)}`}
          >
            {formatClock(remainingMs / 1000)}
          </Text>
        </View>

        <View style={styles.actions}>
          {!finished ? (
            <TouchableOpacity
              style={styles.actionButton}
              onPress={togglePause}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Seguir el descanso' : 'Pausar el descanso'}
            >
              <Text style={styles.actionText}>{paused ? '▶' : '❚❚'}</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.actionButton}
            onPress={restart}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Reiniciar el descanso"
          >
            <Text style={styles.actionText}>↻</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionButton}
            onPress={onClose}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Cerrar el cronómetro de descanso"
          >
            <Text style={styles.actionText}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.primaryBorder,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      gap: spacing.sm,
    },
    containerFinished: {
      backgroundColor: colors.primarySoft,
    },
    track: {
      height: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceHigh,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    timeBox: {
      flex: 1,
    },
    label: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    time: {
      color: colors.text,
      fontSize: 28,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    timeFinished: {
      color: colors.primaryText,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    actionButton: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bgSoft,
      borderWidth: 1,
      borderColor: colors.border,
    },
    actionText: {
      color: colors.primaryText,
      fontSize: 15,
      fontWeight: '800',
    },
  });
