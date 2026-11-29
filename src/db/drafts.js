/**
 * Borrador de la sesión en curso.
 *
 * Mientras se carga la rutina del día se guarda en SQLite lo que hay en
 * pantalla (pesos, repeticiones y RIR), así que si la app se cierra por
 * completo se recupera al volver a abrirla. `saveWorkout` borra el borrador
 * en la misma transacción en la que guarda la sesión.
 *
 * No importa expo-sqlite para poder testearse con node:sqlite.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SETS = 20;
const MAX_FIELD_LENGTH = 12;

function cleanField(value) {
  return String(value ?? '').slice(0, MAX_FIELD_LENGTH);
}

function cleanRir(value) {
  return [1, 2, 3].includes(Number(value)) ? Number(value) : null;
}

function cleanSet(set) {
  return {
    weight: cleanField(set?.weight),
    reps: cleanField(set?.reps),
    rir: cleanRir(set?.rir),
    done: Boolean(set?.done),
  };
}

/**
 * Arma el JSON del borrador solo con los ejercicios que se muestran.
 * { exercises: { [exerciseId]: { sets: [{ weight, reps, rir, done }] } } }
 */
export function buildDraftPayload(exercises = [], drafts = {}) {
  const payload = { exercises: {} };

  for (const exercise of exercises) {
    const sets = drafts[exercise.id];
    if (!Array.isArray(sets)) continue;
    payload.exercises[exercise.id] = {
      sets: sets.slice(0, MAX_SETS).map(cleanSet),
    };
  }

  return payload;
}

/** Guarda (o actualiza) el borrador de ese día y esa fecha. */
export async function saveWorkoutDraft(db, { routineId, date, payload }) {
  if (!ISO_DATE_RE.test(String(date))) return;

  await db.runAsync(
    `INSERT INTO workout_drafts (routine_id, session_date, payload, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (routine_id, session_date)
     DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at;`,
    [routineId, date, JSON.stringify(payload), new Date().toISOString()]
  );
}

/** Borrador guardado o null (también si el contenido está dañado). */
export async function getWorkoutDraft(db, routineId, date) {
  const row = await db.getFirstAsync(
    'SELECT payload FROM workout_drafts WHERE routine_id = ? AND session_date = ?;',
    [routineId, date]
  );
  if (!row) return null;

  try {
    const parsed = JSON.parse(row.payload);
    if (!parsed || typeof parsed.exercises !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function clearWorkoutDraft(db, routineId, date) {
  await db.runAsync(
    'DELETE FROM workout_drafts WHERE routine_id = ? AND session_date = ?;',
    [routineId, date]
  );
}

/** Un borrador deja de valer a los 7 días (1 semana) de la fecha de su sesión. */
export const DRAFT_MAX_AGE_DAYS = 7;

function toISODateLocal(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

/** Fecha (YYYY-MM-DD) del borrador más viejo que todavía vale. */
export function getOldestValidDraftDate(today = new Date()) {
  const limit = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - (DRAFT_MAX_AGE_DAYS - 1)
  );
  return toISODateLocal(limit);
}

/**
 * Borra los borradores caducados: los que tienen DRAFT_MAX_AGE_DAYS días o
 * más (por ejemplo, uno del lunes cuando ya es el lunes siguiente).
 */
export async function deleteExpiredDrafts(db, today = new Date()) {
  await db.runAsync('DELETE FROM workout_drafts WHERE session_date < ?;', [
    getOldestValidDraftDate(today),
  ]);
}

/** Borra borradores de fechas anteriores a `minDate` (YYYY-MM-DD). */
export async function deleteStaleDrafts(db, minDate) {
  if (!ISO_DATE_RE.test(String(minDate))) return;
  await db.runAsync('DELETE FROM workout_drafts WHERE session_date < ?;', [
    minDate,
  ]);
}

/** Series con repeticiones cargadas dentro de un borrador. */
function countFilledSets(payload) {
  let filled = 0;
  for (const entry of Object.values(payload?.exercises || {})) {
    for (const set of entry?.sets || []) {
      if (String(set?.reps ?? '').trim() !== '') filled += 1;
    }
  }
  return filled;
}

/**
 * Borradores sin terminar de días anteriores a hoy y con menos de 7 días,
 * del más reciente al más antiguo:
 * [{ routineId, routineName, sessionDate, filledSets, exerciseCount }]
 *
 * Antes limpia lo que no sirve: los caducados, los de rutinas que ya no
 * tienen ejercicios y los que no tienen ninguna serie cargada (no hay nada
 * para recuperar).
 */
export async function getPendingPastDrafts(db, today = new Date()) {
  await deleteExpiredDrafts(db, today);

  const todayIso = toISODateLocal(today);
  const rows = await db.getAllAsync(
    `SELECT d.routine_id, d.session_date, d.payload, r.name AS routine_name,
            (
              SELECT COUNT(*)
              FROM routine_exercises re
              INNER JOIN exercises e ON e.id = re.exercise_id AND e.is_active = 1
              WHERE re.routine_id = d.routine_id
            ) AS exercise_count
     FROM workout_drafts d
     LEFT JOIN routines r ON r.id = d.routine_id
     WHERE d.session_date < ?
     ORDER BY d.session_date DESC;`,
    [todayIso]
  );

  const pending = [];
  for (const row of rows) {
    let payload = null;
    try {
      payload = JSON.parse(row.payload);
    } catch {
      payload = null;
    }

    const filledSets = countFilledSets(payload);
    if (filledSets === 0 || Number(row.exercise_count) === 0) {
      await clearWorkoutDraft(db, row.routine_id, row.session_date);
      continue;
    }

    pending.push({
      routineId: Number(row.routine_id),
      routineName: row.routine_name || 'Rutina',
      sessionDate: String(row.session_date),
      filledSets,
      exerciseCount: Number(row.exercise_count),
    });
  }

  return pending;
}

/**
 * Aplica un borrador sobre los borradores iniciales de pantalla. Solo toca
 * ejercicios que siguen en la rutina y respeta los demás tal como están. La
 * cantidad de series sigue siendo la del ejercicio: si el borrador trae más
 * o menos series, se acomoda a la cantidad actual.
 * Devuelve { drafts, restored } (restored = hubo algo para recuperar).
 */
export function applyDraftPayload(exercises = [], drafts = {}, payload) {
  const nextDrafts = { ...drafts };
  let restored = false;

  for (const exercise of exercises) {
    const saved = payload?.exercises?.[exercise.id];
    if (!saved || !Array.isArray(saved.sets) || saved.sets.length === 0) continue;

    const current = drafts[exercise.id] || [];
    const count = current.length > 0 ? current.length : saved.sets.length;

    nextDrafts[exercise.id] = Array.from({ length: count }, (_, index) => {
      const savedSet = saved.sets[index];
      if (!savedSet) return current[index] || cleanSet({});
      // Formato anterior: el RIR era de todo el ejercicio.
      return cleanSet({ ...savedSet, rir: savedSet.rir ?? saved.rir });
    });
    restored = true;
  }

  return { drafts: nextDrafts, restored };
}
