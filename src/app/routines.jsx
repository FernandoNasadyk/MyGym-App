import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { getDatabase } from '../db/database';
import { getRoutineExerciseNames } from '../db/day-exercises';
import { getTodayCode, getRoutines } from '../db/routines';
import { getDayLabel } from '../constants/weekdays';
import { radius, spacing } from '../constants/app-theme';
import ScreenHeader from '../components/screen-header';
import { formatDateShort } from '../utils/format';
import { useStyles } from '../components/theme-provider';

function RoutineCard({ routine, index, isToday, names, onOpen }) {
  const { styles } = useStyles(createStyles);
  const exerciseCount = Number(routine.exercise_count) || 0;
  const preview = names.slice(0, 3).join(' · ');
  const remaining = names.length - 3;

  return (
    <View style={[styles.card, isToday && styles.cardToday]}>
      <TouchableOpacity
        style={styles.cardMain}
        onPress={onOpen}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`Editar ejercicios de ${getDayLabel(routine.day_code)}`}
      >
        <View style={styles.cardTop}>
          <View style={[styles.indexBadge, isToday && styles.indexBadgeToday]}>
            <Text style={styles.indexText}>
              {String(index + 1).padStart(2, '0')}
            </Text>
          </View>

          <View style={styles.cardInfo}>
            <View style={styles.titleRow}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {getDayLabel(routine.day_code)}
              </Text>
              {isToday ? (
                <View style={styles.todayBadge}>
                  <Text style={styles.todayBadgeText}>HOY</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.cardMeta}>
              {exerciseCount > 0
                ? `${exerciseCount} ${
                    exerciseCount === 1 ? 'ejercicio' : 'ejercicios'
                  }`
                : 'Descanso'}
              {routine.last_session_date
                ? ` · última ${formatDateShort(routine.last_session_date)}`
                : ''}
            </Text>
          </View>

          <Text style={styles.chevron}>→</Text>
        </View>

        <Text
          style={names.length > 0 ? styles.preview : styles.previewEmpty}
          numberOfLines={1}
        >
          {names.length > 0
            ? `${preview}${remaining > 0 ? ` +${remaining}` : ''}`
            : 'Sin ejercicios: queda como día de descanso. Tocá para cargarlos.'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export default function RoutinesScreen() {
  const { styles, colors } = useStyles(createStyles);
  const router = useRouter();

  const [routines, setRoutines] = useState([]);
  const [namesMap, setNamesMap] = useState(() => new Map());
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState(null);

  const todayCode = getTodayCode();

  const loadRoutines = useCallback(async () => {
    try {
      const db = await getDatabase();
      const [rows, names] = await Promise.all([
        getRoutines(db),
        getRoutineExerciseNames(db),
      ]);
      setRoutines(rows);
      setNamesMap(names);
    } catch (err) {
      console.error('Error cargando rutinas:', err);
      setStatusMsg('No se pudieron cargar los días.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRoutines();
    }, [loadRoutines])
  );

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const openEditor = (routine) => {
    router.push({
      pathname: '/routine',
      params: {
        routineId: String(routine.id),
        routineName: routine.name,
      },
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.helperText}>Cargando días...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const activeCount = routines.filter(
    (routine) => Number(routine.exercise_count) > 0
  ).length;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          eyebrow="ORGANIZÁ TU SEMANA"
          title="Rutinas"
          subtitle="Elegí un día de la semana y cargale sus ejercicios. Los días sin ejercicios quedan como descanso."
          backLabel="Inicio"
          onBack={handleGoBack}
        />

        {statusMsg ? (
          <View style={styles.statusBox}>
            <Text style={styles.statusText}>{statusMsg}</Text>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Tu semana</Text>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>
              {activeCount} {activeCount === 1 ? 'activo' : 'activos'}
            </Text>
          </View>
        </View>

        <View style={styles.list}>
          {routines.map((routine, index) => (
            <RoutineCard
              key={routine.id}
              routine={routine}
              index={index}
              isToday={routine.day_code === todayCode}
              names={namesMap.get(routine.id) || []}
              onOpen={() => openEditor(routine)}
            />
          ))}
        </View>

        <Text style={styles.footnote}>
          Un día aparece en la pantalla de inicio solo si tiene ejercicios
          cargados. Si quitás todos sus ejercicios, vuelve a ser un día de
          descanso.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scrollContent: {
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    gap: spacing.sm,
  },
  helperText: {
    color: colors.textSecondary,
    fontSize: 14,
  },
  statusBox: {
    backgroundColor: colors.surface,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  statusText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  countPill: {
    minWidth: 26,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
  },
  countPillText: {
    color: colors.primaryText,
    fontSize: 11,
    fontWeight: '800',
  },
  list: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...colors.cardShadow,
  },
  cardToday: {
    borderColor: colors.primaryBorder,
  },
  cardMain: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  indexBadge: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: 1,
    borderColor: colors.border,
  },
  indexBadgeToday: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  indexText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: '800',
  },
  cardInfo: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  cardTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    maxWidth: '65%',
  },
  todayBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  todayBadgeText: {
    color: colors.primaryText,
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  cardMeta: {
    color: colors.textMuted,
    fontSize: 11.5,
  },
  chevron: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: '800',
  },
  preview: {
    color: colors.textSecondary,
    fontSize: 11.5,
    paddingLeft: 50,
  },
  previewEmpty: {
    color: colors.textFaint,
    fontSize: 11.5,
    fontStyle: 'italic',
    paddingLeft: 50,
  },
  footnote: {
    color: colors.textFaint,
    fontSize: 10.5,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
});
