import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { radius, spacing } from '../constants/app-theme';
import { formatClock } from '../utils/format';
import { notifyRestFinished } from '../utils/rest-alert';
import { useStyles } from './theme-provider';

/**
 * Cronómetro de descanso: cuenta regresiva que se reinicia cada vez que cambia
 * `run.id` (al confirmar una serie). Al llegar a cero vibra siempre y, si se
 * activó, suena. Se puede pausar, reiniciar o cerrar.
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

  const totalMs = run.seconds * 1000;

  const tick = useCallback(() => {
    if (pausedRef.current || finishedRef.current) return;

    const left = endsAtRef.current - Date.now();
    if (left <= 0) {
      finishedRef.current = true;
      remainingRef.current = 0;
      setRemainingMs(0);
      setFinished(true);
      notifyRestFinished({ sound: soundRef.current });
      return;
    }
    remainingRef.current = left;
    setRemainingMs(left);
  }, []);

  const restart = useCallback(() => {
    endsAtRef.current = Date.now() + run.seconds * 1000;
    remainingRef.current = run.seconds * 1000;
    pausedRef.current = false;
    finishedRef.current = false;
    setPaused(false);
    setFinished(false);
    setRemainingMs(run.seconds * 1000);
  }, [run.seconds]);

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

  const togglePause = () => {
    if (finishedRef.current) return;

    if (pausedRef.current) {
      endsAtRef.current = Date.now() + remainingRef.current;
      pausedRef.current = false;
      setPaused(false);
    } else {
      remainingRef.current = Math.max(0, endsAtRef.current - Date.now());
      setRemainingMs(remainingRef.current);
      pausedRef.current = true;
      setPaused(true);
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
