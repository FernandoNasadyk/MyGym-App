/**
 * Lógica pura del entrenamiento del día (borradores de series en pantalla).
 *
 * Un borrador es un objeto
 * { [exerciseId]: [{ weight: '40', reps: '8', rir: 2, done: true }] } con peso y
 * repeticiones tal cual los escribe la persona (strings), el RIR de la serie
 * (null = sin RIR) y si la serie ya se confirmó (done). No depende de React
 * Native ni de SQLite, así que se puede testear con node.
 */

import { WEIGHT_STEP } from '../constants/training.js';

const MAX_SETS = 20;

/** Deja solo dígitos y una coma/punto decimal (máx. 2 decimales). */
export function sanitizeWeightInput(value) {
  const cleaned = String(value ?? '')
    .replace(/[^0-9.,]/g, '')
    .replace(',', '.');

  const [integer, ...rest] = cleaned.split('.');
  if (rest.length === 0) return integer.slice(0, 4);

  const decimals = rest.join('').slice(0, 2);
  return `${integer.slice(0, 4)}.${decimals}`;
}

/** Deja solo dígitos (máx. 3). */
export function sanitizeRepsInput(value) {
  return String(value ?? '')
    .replace(/[^0-9]/g, '')
    .slice(0, 3);
}

function toNumber(value) {
  const parsed = Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : NaN;
}

/** Una serie está completa cuando tiene repeticiones (el peso puede ser 0). */
export function isSetFilled(set) {
  const reps = Number.parseInt(set?.reps, 10);
  return Number.isInteger(reps) && reps > 0;
}

/** Un ejercicio está completo cuando todas sus series tienen repeticiones. */
export function isExerciseComplete(sets = []) {
  return sets.length > 0 && sets.every(isSetFilled);
}

/** Cuántos ejercicios del día están completos. */
export function countCompleted(exercises = [], drafts = {}) {
  return exercises.filter((exercise) =>
    isExerciseComplete(drafts[exercise.id])
  ).length;
}

/** El botón "Finalizar" aparece cuando todos los ejercicios están completos. */
export function isWorkoutComplete(exercises = [], drafts = {}) {
  return (
    exercises.length > 0 &&
    countCompleted(exercises, drafts) === exercises.length
  );
}

/**
 * Suma o resta un salto de peso (por defecto, el salto fijo de 2,5 kg).
 * Nunca baja de 0 y evita errores de coma flotante (2.5 + 2.5 + ... queda
 * siempre con a lo sumo 2 decimales).
 */
export function adjustWeight(value, step, direction) {
  const current = toNumber(value);
  const base = Number.isFinite(current) ? current : 0;
  const delta = Number(step) > 0 ? Number(step) : WEIGHT_STEP;
  const next = direction === 'down' ? base - delta : base + delta;
  const rounded = Math.round(Math.max(0, next) * 100) / 100;
  return String(rounded);
}

/**
 * Arma los borradores iniciales de todos los ejercicios.
 *
 * - Si hoy ya se guardó una sesión, se muestran esas series.
 * - Si no, la cantidad de series sale del ejercicio y el peso se precarga con
 *   el de la última sesión (las repeticiones quedan vacías).
 * - Si el ejercicio todavía no tiene historial, el peso se precarga con su
 *   "peso inicial" (si tiene uno). Siempre se puede editar en pantalla.
 */
export function buildInitialDrafts(exercises = [], lastLogs, savedLogs) {
  const drafts = {};

  for (const exercise of exercises) {
    const saved = savedLogs?.get(exercise.id);
    if (saved && saved.length > 0) {
      // Las series de una sesión ya guardada están confirmadas.
      drafts[exercise.id] = saved.map((set) => ({
        weight: String(set.weight),
        reps: String(set.reps),
        rir: set.rir != null ? Number(set.rir) : null,
        done: true,
      }));
      continue;
    }

    const last = lastLogs?.get(exercise.id) || [];
    const count = Math.min(
      Math.max(Number(exercise.default_sets) || 2, 1),
      MAX_SETS
    );
    const initialWeight = Number(exercise.initial_weight);
    const startWeight =
      Number.isFinite(initialWeight) && initialWeight > 0
        ? String(initialWeight)
        : '';
    const fallbackWeight = last.length > 0 ? String(last[0].weight) : startWeight;

    drafts[exercise.id] = Array.from({ length: count }, (_, index) => {
      const previous = last[index];
      return {
        weight: previous ? String(previous.weight) : fallbackWeight,
        reps: '',
        rir: null,
        done: false,
      };
    });
  }

  return drafts;
}

/**
 * Acomoda las series ya cargadas a la cantidad actual del ejercicio (que se
 * edita en la rutina o el catálogo): sobran -> se descartan las últimas; faltan
 * -> se suman series nuevas tomadas de `fresh`.
 */
export function fitSetsToCount(current = [], fresh = []) {
  const count = fresh.length > 0 ? fresh.length : current.length;
  if (current.length === count) return current;
  if (current.length > count) return current.slice(0, count);
  return [...current, ...fresh.slice(current.length, count)];
}

/**
 * Ejercicios que arrancan contraídos al cargar el día: todos menos el primero.
 * (El calentamiento y el primer ejercicio inician abiertos.)
 */
export function buildInitialCollapsed(exercises = []) {
  return new Set(exercises.slice(1).map((exercise) => exercise.id));
}

/** Convierte los borradores en las entradas que espera saveWorkout. */
export function buildWorkoutEntries(exercises = [], drafts = {}) {
  return exercises.map((exercise) => ({
    exerciseId: exercise.id,
    sets: (drafts[exercise.id] || []).map((set) => ({
      weight: set.weight,
      reps: set.reps,
      rir: set.rir ?? null,
    })),
  }));
}

/**
 * Texto corto con lo que se hizo la última vez: "40 kg × 8 · 8 · 7". Si se
 * registró RIR y es el mismo en todas las series: "... · RIR 2"; si cambia de
 * una serie a otra, se indica en cada una: "40 kg × 8 (RIR 2) · 7 (RIR 1)".
 */
export function describeLastSets(sets = [], formatWeight = String) {
  if (!sets || sets.length === 0) return '';

  const rirs = sets.map((set) => (set.rir != null ? Number(set.rir) : null));
  const hasRir = rirs.some((rir) => rir !== null);
  const sameRir = hasRir && rirs.every((rir) => rir === rirs[0]);
  const perSet = hasRir && !sameRir;

  const repsText = (set, index) =>
    perSet && rirs[index] !== null
      ? `${set.reps} (RIR ${rirs[index]})`
      : String(set.reps);

  const allSameWeight = sets.every((set) => set.weight === sets[0].weight);
  const base = allSameWeight
    ? `${formatWeight(sets[0].weight)} kg × ${sets.map(repsText).join(' · ')}`
    : sets
        .map((set, index) => `${formatWeight(set.weight)}×${repsText(set, index)}`)
        .join(' · ');

  return sameRir ? `${base} · RIR ${rirs[0]}` : base;
}
