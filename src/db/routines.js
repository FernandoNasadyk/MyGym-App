/**
 * Días de la semana (tabla routines).
 *
 * La semana es fija: siempre hay 7 filas, una por día (LUN a DOM), creadas
 * al iniciar la app. No se crean ni se borran días: la persona elige un día y
 * le carga ejercicios. Un día cuenta como rutina activa solo si tiene al menos
 * un ejercicio cargado; sin ejercicios es un día de descanso.
 */
import {
  WEEKDAY_OPTIONS,
  getDayLabel,
  getTodayCode,
} from '../constants/weekdays.js';

const WEEK_CODES = WEEKDAY_OPTIONS.map((option) => option.code);

// Calentamiento inicial de algunos días (se puede editar en cada día).
const DEFAULT_WARMUPS = {
  LUN: 'Movilidad rápida de hombros → 8 a 10 flexiones suaves → Serie liviana de press banca (10-12 repeticiones) → Serie intermedia de press banca (1-6 repeticiones)',
  MIE: 'Movilidad articular general → Calentamiento específico del bloque principal',
  VIE: 'Movilidad dinámica → Aproximaciones progresivas antes de las series efectivas',
};

/**
 * Deja la semana completa: crea los días que falten (de lunes a domingo, en
 * ese orden) y limpia días extra de versiones anteriores. Es idempotente.
 */
export async function ensureWeekRoutines(db) {
  for (let index = 0; index < WEEKDAY_OPTIONS.length; index += 1) {
    const { code, label } = WEEKDAY_OPTIONS[index];
    const warmup = DEFAULT_WARMUPS[code] || '';

    const existing = await db.getFirstAsync(
      'SELECT id, warmup FROM routines WHERE day_code = ?;',
      [code]
    );

    if (!existing) {
      await db.runAsync(
        `INSERT INTO routines (name, day_code, sort_order, warmup)
         VALUES (?, ?, ?, ?);`,
        [label, code, index + 1, warmup]
      );
    } else {
      await db.runAsync('UPDATE routines SET sort_order = ? WHERE id = ?;', [
        index + 1,
        existing.id,
      ]);
      if (!existing.warmup && warmup) {
        await db.runAsync('UPDATE routines SET warmup = ? WHERE id = ?;', [
          warmup,
          existing.id,
        ]);
      }
    }
  }

  // Días extra de versiones anteriores: se borran si no tienen historial; si
  // lo tienen quedan ocultos (no forman parte de la semana) para no perderlo.
  const placeholders = WEEK_CODES.map(() => '?').join(', ');
  await db.runAsync(
    `DELETE FROM routines
     WHERE day_code NOT IN (${placeholders})
       AND NOT EXISTS (
         SELECT 1 FROM workout_sessions ws WHERE ws.routine_id = routines.id
       );`,
    WEEK_CODES
  );
  await db.runAsync(
    `UPDATE routines SET sort_order = 100 + id
     WHERE day_code NOT IN (${placeholders});`,
    WEEK_CODES
  );
}

/** Los 7 días de la semana (lunes a domingo) con cantidad de ejercicios y última sesión. */
export async function getRoutines(db) {
  const placeholders = WEEK_CODES.map(() => '?').join(', ');

  return db.getAllAsync(
    `SELECT
       r.*,
       COUNT(DISTINCT e.id) AS exercise_count,
       (
         SELECT COUNT(*)
         FROM workout_sessions ws
         WHERE ws.routine_id = r.id
       ) AS session_count,
       (
         SELECT MAX(ws.session_date)
         FROM workout_sessions ws
         WHERE ws.routine_id = r.id
           AND EXISTS (
             SELECT 1 FROM set_logs sl WHERE sl.session_id = ws.id
           )
       ) AS last_session_date
     FROM routines r
     LEFT JOIN routine_exercises re
       ON re.routine_id = r.id
     LEFT JOIN exercises e
       ON e.id = re.exercise_id AND e.is_active = 1
     WHERE r.day_code IN (${placeholders})
     GROUP BY r.id
     ORDER BY r.sort_order ASC, r.id ASC;`,
    WEEK_CODES
  );
}

/** Solo los días con ejercicios cargados: son las rutinas activas. */
export async function getActiveRoutines(db) {
  const routines = await getRoutines(db);
  return routines.filter((routine) => Number(routine.exercise_count) > 0);
}

export async function getRoutineById(db, routineId) {
  return db.getFirstAsync('SELECT * FROM routines WHERE id = ?;', [routineId]);
}

/**
 * La rutina que corresponde a hoy, o null si hoy es descanso: el día no
 * existe o no tiene ejercicios cargados.
 */
export async function getTodayRoutine(db, date = new Date()) {
  const code = getTodayCode(date);
  const routines = await getActiveRoutines(db);
  return routines.find((routine) => routine.day_code === code) || null;
}

/** Etiqueta del día ("Miércoles") para usar en la UI. */
export function describeRoutine(routine) {
  return getDayLabel(routine?.day_code);
}

export { getTodayCode };
