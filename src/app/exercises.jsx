import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { getDatabase } from '../db/database';
import {
  appendExerciseToDay,
  createExercise,
  deactivateExercise,
  getAssignedMap,
  normalizeExerciseInput,
  removeExerciseFromDay,
  updateExercise,
} from '../db/day-exercises';
import { getRoutines } from '../db/routines';
import ExerciseEditorModal from '../components/exercise-editor-modal';
import ConfirmDialog from '../components/confirm-dialog';
import ScreenHeader from '../components/screen-header';
import { radius, spacing } from '../constants/app-theme';
import { formatInitialWeight } from '../utils/format';
import { useStyles } from '../components/theme-provider';

export default function ExercisesCatalogScreen() {
  const { styles, colors } = useStyles(createStyles);
  const router = useRouter();

  const [routines, setRoutines] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [assignedMap, setAssignedMap] = useState(() => new Map());
  const [search, setSearch] = useState('');
  // El formulario de nuevo ejercicio arranca cerrado.
  const [showForm, setShowForm] = useState(false);

  // Formulario de nuevo ejercicio
  const [name, setName] = useState('');
  const [defaultSets, setDefaultSets] = useState('2');
  const [minReps, setMinReps] = useState('6');
  const [maxReps, setMaxReps] = useState('10');
  const [initialWeight, setInitialWeight] = useState('');
  const [selectedRoutineIds, setSelectedRoutineIds] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);

  // Modales de edición y baja
  const [editingExercise, setEditingExercise] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);

  const loadCatalog = useCallback(async () => {
    try {
      setStatusMsg(null);
      const db = await getDatabase();

      // Los 7 días de la semana, de lunes a domingo
      setRoutines(await getRoutines(db));

      const exerciseRows = await db.getAllAsync(
        'SELECT * FROM exercises WHERE is_active = 1 ORDER BY name COLLATE NOCASE ASC;'
      );
      setExercises(exerciseRows);

      setAssignedMap(await getAssignedMap(db));
    } catch (err) {
      console.error('Error cargando catálogo de ejercicios:', err);
      setStatusMsg('No se pudo cargar el catálogo desde SQLite.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadCatalog();
    }, [loadCatalog])
  );

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const toggleNewRoutineSelection = (routineId) => {
    setSelectedRoutineIds((prev) =>
      prev.includes(routineId)
        ? prev.filter((id) => id !== routineId)
        : [...prev, routineId]
    );
  };

  const resetForm = () => {
    setName('');
    setDefaultSets('2');
    setMinReps('6');
    setMaxReps('10');
    setInitialWeight('');
    setSelectedRoutineIds([]);
  };

  const handleOpenForm = () => {
    setStatusMsg(null);
    setShowForm(true);
  };

  // Cancelar descarta lo escrito y cierra el formulario sin guardar.
  const handleCancelForm = () => {
    resetForm();
    setStatusMsg(null);
    setShowForm(false);
  };

  const handleCreateExercise = async () => {
    try {
      setSaving(true);
      setStatusMsg(null);

      const data = normalizeExerciseInput({
        name,
        defaultSets,
        minReps,
        maxReps,
        initialWeight,
      });

      const db = await getDatabase();
      const created = await createExercise(db, data);

      for (const routineId of selectedRoutineIds) {
        await appendExerciseToDay(db, routineId, created.id);
      }

      resetForm();
      setShowForm(false);
      await loadCatalog();
      setStatusMsg(
        created.reactivated
          ? `"${data.name}" volvió al catálogo.`
          : `"${data.name}" guardado en tu catálogo.`
      );
    } catch (err) {
      setStatusMsg(err?.message || 'No se pudo guardar el ejercicio.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRoutineAssignment = async (exercise, routineId) => {
    try {
      setStatusMsg(null);
      const db = await getDatabase();
      const assignedSet = assignedMap.get(exercise.id) || new Set();

      if (assignedSet.has(routineId)) {
        await removeExerciseFromDay(db, routineId, exercise.id);
      } else {
        await appendExerciseToDay(db, routineId, exercise.id);
      }

      await loadCatalog();
    } catch (err) {
      console.error('Error actualizando asignación de día:', err);
      setStatusMsg('No se pudo actualizar el día del ejercicio.');
    }
  };

  const handleSaveExerciseEdit = async (data) => {
    const exercise = editingExercise;
    if (!exercise) return;

    const db = await getDatabase();
    await updateExercise(db, exercise.id, data);
    setEditingExercise(null);

    await loadCatalog();
    setStatusMsg(`"${data.name}" actualizado.`);
  };

  const handleConfirmDelete = async () => {
    const exercise = pendingDelete;
    setPendingDelete(null);
    if (!exercise) return;

    try {
      setStatusMsg(null);
      const db = await getDatabase();
      await deactivateExercise(db, exercise.id);
      await loadCatalog();
      setStatusMsg(
        `"${exercise.name}" se quitó del catálogo. El historial de series queda guardado.`
      );
    } catch (err) {
      console.error('Error quitando ejercicio del catálogo:', err);
      setStatusMsg('No se pudo quitar el ejercicio del catálogo.');
    }
  };

  const normalizedSearch = search.trim().toLowerCase();
  const visibleExercises = normalizedSearch
    ? exercises.filter((ex) => ex.name.toLowerCase().includes(normalizedSearch))
    : exercises;

  const pendingDeleteDays = pendingDelete
    ? (assignedMap.get(pendingDelete.id) || new Set()).size
    : 0;

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.helperText}>Cargando catálogo...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          eyebrow="CATÁLOGO BASE"
          title="Ejercicios"
          subtitle="Cargá una vez tus ejercicios y asignalos a los días. Después, en cada día, los podés ordenar como quieras."
          backLabel="Inicio"
          onBack={handleGoBack}
        />

        {!showForm ? (
          <TouchableOpacity
            style={styles.newExerciseButton}
            onPress={handleOpenForm}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Cargar nuevo ejercicio"
          >
            <Text style={styles.newExerciseButtonText}>+ Cargar nuevo ejercicio</Text>
          </TouchableOpacity>
        ) : (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Nuevo ejercicio</Text>

          <Text style={styles.label}>Nombre del ejercicio</Text>
          <TextInput
            style={styles.input}
            placeholder="Ej: Peso muerto rumano"
            placeholderTextColor={colors.textFaint}
            value={name}
            onChangeText={setName}
          />

          <View style={styles.rowInputs}>
            <View style={styles.halfInput}>
              <Text style={styles.label}>Series por defecto</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={defaultSets}
                onChangeText={setDefaultSets}
              />
            </View>
            <View style={styles.halfInput}>
              <Text style={styles.label}>Peso inicial (kg)</Text>
              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                placeholder="Opcional"
                placeholderTextColor={colors.textFaint}
                value={initialWeight}
                onChangeText={setInitialWeight}
              />
            </View>
          </View>

          <View style={styles.rowInputs}>
            <View style={styles.halfInput}>
              <Text style={styles.label}>Mín. repeticiones</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={minReps}
                onChangeText={setMinReps}
              />
            </View>
            <View style={styles.halfInput}>
              <Text style={styles.label}>Máx. repeticiones</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={maxReps}
                onChangeText={setMaxReps}
              />
            </View>
          </View>

          <Text style={styles.label}>Asignar a días (opcional)</Text>
          <View style={styles.daysWrap}>
            {routines.map((r) => {
              const active = selectedRoutineIds.includes(r.id);
              return (
                <TouchableOpacity
                  key={r.id}
                  style={[styles.dayChip, active && styles.dayChipActive]}
                  onPress={() => toggleNewRoutineSelection(r.id)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.dayChipText,
                      active && styles.dayChipTextActive,
                    ]}
                  >
                    {r.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.formActions}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={handleCancelForm}
              disabled={saving}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Cancelar y cerrar el formulario"
            >
              <Text style={styles.cancelButtonText}>Cancelar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.primaryButton, styles.formActionFlex]}
              onPress={handleCreateExercise}
              disabled={saving}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Guardar el ejercicio en el catálogo"
            >
              <Text style={styles.primaryButtonText}>
                {saving ? 'Guardando...' : 'Guardar'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        )}

        {statusMsg && (
          <View style={styles.statusBox}>
            <Text style={styles.statusText}>{statusMsg}</Text>
          </View>
        )}

        <View style={styles.listSection}>
          <View style={styles.listHeader}>
            <Text style={styles.sectionTitle}>Tu catálogo</Text>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{exercises.length}</Text>
            </View>
          </View>
          <Text style={styles.listHint}>
            Tocá un día para asignar o quitar el ejercicio. También podés
            editarlo o darlo de baja.
          </Text>

          {exercises.length === 0 ? (
            <Text style={styles.emptyText}>
              Todavía no cargaste ejercicios. Tocá "Cargar nuevo ejercicio"
              para agregar el primero.
            </Text>
          ) : (
            <>
              <TextInput
                style={styles.searchInput}
                placeholder="Buscar por nombre..."
                placeholderTextColor={colors.textFaint}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
              />

              {visibleExercises.length === 0 ? (
                <Text style={styles.emptyText}>
                  No hay ejercicios que coincidan con "{search.trim()}".
                </Text>
              ) : (
                visibleExercises.map((ex) => {
                  const assignedSet = assignedMap.get(ex.id) || new Set();
                  return (
                    <View key={ex.id} style={styles.exerciseCard}>
                      <View style={styles.exerciseTop}>
                        <View style={styles.exerciseTopText}>
                          <Text style={styles.exerciseName}>{ex.name}</Text>
                          <Text style={styles.exerciseMeta}>
                            {ex.default_sets} ser · {ex.min_reps}–{ex.max_reps}{' '}
                            reps{formatInitialWeight(ex.initial_weight)} · {assignedSet.size}{' '}
                            {assignedSet.size === 1 ? 'día' : 'días'}
                          </Text>
                        </View>

                        <View style={styles.cardActions}>
                          <TouchableOpacity
                            style={styles.smallButton}
                            onPress={() => setEditingExercise(ex)}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel={`Editar ${ex.name}`}
                          >
                            <Text style={styles.smallButtonText}>✎ Editar</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[styles.smallButton, styles.smallButtonDanger]}
                            onPress={() => setPendingDelete(ex)}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel={`Quitar ${ex.name} del catálogo`}
                          >
                            <Text
                              style={[
                                styles.smallButtonText,
                                styles.smallButtonDangerText,
                              ]}
                            >
                              ✕
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>

                      <Text style={styles.assignHint}>
                        Tocá un día para incluirlo o quitarlo:
                      </Text>
                      <View style={styles.daysWrap}>
                        {routines.map((r) => {
                          const isAssigned = assignedSet.has(r.id);
                          return (
                            <TouchableOpacity
                              key={r.id}
                              style={[
                                styles.miniDayChip,
                                isAssigned && styles.miniDayChipActive,
                              ]}
                              onPress={() =>
                                handleToggleRoutineAssignment(ex, r.id)
                              }
                              activeOpacity={0.8}
                            >
                              <Text
                                style={[
                                  styles.miniDayChipText,
                                  isAssigned && styles.miniDayChipTextActive,
                                ]}
                              >
                                {isAssigned ? `✓ ${r.name}` : r.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  );
                })
              )}
            </>
          )}
        </View>
      </ScrollView>

      <ExerciseEditorModal
        exercise={editingExercise}
        visible={Boolean(editingExercise)}
        onClose={() => setEditingExercise(null)}
        onSave={handleSaveExerciseEdit}
      />

      <ConfirmDialog
        visible={Boolean(pendingDelete)}
        title="Quitar del catálogo"
        message={
          pendingDelete
            ? `"${pendingDelete.name}" va a desaparecer del catálogo${
                pendingDeleteDays > 0
                  ? ` y de ${pendingDeleteDays} ${
                      pendingDeleteDays === 1 ? 'día' : 'días'
                    }`
                  : ''
              }. Las series ya registradas se conservan; si volvés a crearlo con el mismo nombre, arranca sin días asignados.`
            : ''
        }
        confirmLabel="Quitar"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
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
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  listHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  formCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: 10,
    ...colors.cardShadow,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: colors.text,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 15,
  },
  searchInput: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 15,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  halfInput: {
    flex: 1,
    gap: 4,
  },
  daysWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  dayChip: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  dayChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  dayChipText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  dayChipTextActive: {
    color: colors.primaryText,
    fontWeight: '700',
  },
  primaryButton: {
    backgroundColor: colors.primaryStrong,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryButtonText: {
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 15,
  },
  newExerciseButton: {
    backgroundColor: colors.primaryStrong,
    paddingVertical: 14,
    borderRadius: radius.lg,
    alignItems: 'center',
    ...colors.cardShadow,
  },

  newExerciseButtonText: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: '800',
  },

  formActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.xs,
  },

  formActionFlex: {
    flex: 1,
    marginTop: 0,
  },

  cancelButton: {
    flex: 1,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  cancelButtonText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '800',
  },

  statusBox: {
    backgroundColor: colors.surface,
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
    padding: 12,
    borderRadius: 10,
  },
  statusText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  listSection: {
    gap: spacing.md,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  exerciseCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 14,
    gap: spacing.sm,
    ...colors.cardShadow,
  },
  exerciseTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  exerciseTopText: {
    flex: 1,
    gap: 3,
  },
  exerciseName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  exerciseMeta: {
    fontSize: 12,
    color: colors.primaryText,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 6,
  },
  smallButton: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 9,
  },
  smallButtonText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  smallButtonDanger: {
    borderColor: colors.dangerBorder,
  },
  smallButtonDangerText: {
    color: colors.danger,
  },
  assignHint: {
    fontSize: 12,
    color: colors.textMuted,
  },
  miniDayChip: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  miniDayChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  miniDayChipText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  miniDayChipTextActive: {
    color: colors.primaryText,
    fontWeight: '700',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  helperText: {
    color: colors.textSecondary,
    marginTop: 12,
    fontSize: 15,
  },
});
