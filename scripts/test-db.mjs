/**
 * Tests de la capa de datos (orden de ejercicios por día, catálogo y
 * validaciones) usando node:sqlite, sin emulador ni Expo.
 *
 * Correr con: npm run test:db
 */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from '../src/db/schema.js';
import {
  createBackup,
  parseBackup,
  restoreBackup,
  serializeBackup,
  summarizeBackup,
} from '../src/db/backup.js';
import { WEIGHT_STEP } from '../src/constants/training.js';
import { addMissingColumns } from '../src/db/migrations.js';
import {
  DEFAULT_REST_SETTINGS,
  getNotificationPrompted,
  getRestSettings,
  markNotificationPrompted,
  normalizeRestSeconds,
  saveRestSettings,
} from '../src/db/settings.js';
import {
  PROGRESS_MODES,
  buildProgressMessage,
  getProgressComparison,
  getProgressPeriods,
} from '../src/db/progress.js';
import {
  applyDraftPayload,
  buildDraftPayload,
  clearWorkoutDraft,
  deleteExpiredDrafts,
  deleteStaleDrafts,
  getOldestValidDraftDate,
  getPendingPastDrafts,
  getWorkoutDraft,
  saveWorkoutDraft,
} from '../src/db/drafts.js';
import {
  appendExerciseToDay,
  createExercise,
  deactivateExercise,
  getAssignedMap,
  getDayExercises,
  getExercisesOutsideDay,
  getRoutineExerciseNames,
  reorderExercisesInDay,
  normalizeAllDayOrders,
  normalizeExerciseInput,
  removeExerciseFromDay,
  updateExercise,
} from '../src/db/day-exercises.js';
import {
  countSessions,
  getExerciseFilterOptions,
  getHistoryTotals,
  getRecentSessions,
  summarizeSessions,
} from '../src/db/history.js';
import {
  getProgressionSuggestions,
  getSessionForDate,
  getWorkoutData,
  saveWorkout,
} from '../src/db/workout.js';
import {
  ensureWeekRoutines,
  getActiveRoutines,
  getRoutines,
  getTodayRoutine,
} from '../src/db/routines.js';
import {
  adjustWeight,
  buildInitialCollapsed,
  buildInitialDrafts,
  fitSetsToCount,
  buildWorkoutEntries,
  countCompleted,
  describeLastSets,
  isWorkoutComplete,
  sanitizeRepsInput,
  sanitizeWeightInput,
} from '../src/utils/workout-draft.js';
import {
  formatDateShort,
  formatClock,
  formatInitialWeight,
  formatRestDuration,
  formatNumber,
  formatRelativeDate,
  formatWeight,
  getDateBadgeParts,
} from '../src/utils/format.js';

/**
 * Adaptador mínimo con la misma API async que usa expo-sqlite
 * (execAsync / runAsync / getAllAsync / getFirstAsync / withTransactionAsync).
 */
function createAdapter() {
  const raw = new DatabaseSync(':memory:');
  const bind = (params) => {
    if (Array.isArray(params)) return params;
    if (params == null) return [];
    return [params];
  };

  return {
    raw,
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params) {
      const result = raw.prepare(sql).run(...bind(params));
      return {
        changes: Number(result.changes),
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    async getAllAsync(sql, params) {
      return raw.prepare(sql).all(...bind(params));
    },
    async getFirstAsync(sql, params) {
      const row = raw.prepare(sql).get(...bind(params));
      return row === undefined ? null : row;
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

async function freshDb() {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await db.runAsync(
    "INSERT INTO routines (name, day_code, sort_order) VALUES ('Lunes', 'LUN', 1);"
  );
  await db.runAsync(
    "INSERT INTO routines (name, day_code, sort_order) VALUES ('Miércoles', 'MIE', 2);"
  );
  return db;
}

async function addExercise(db, name, overrides = {}) {
  const { id } = await createExercise(db, {
    name,
    defaultSets: 2,
    minReps: 6,
    maxReps: 10,
    initialWeight: 0,
    ...overrides,
  });
  return id;
}

async function orderOf(db, routineId) {
  const rows = await db.getAllAsync(
    `SELECT exercise_id
     FROM routine_exercises
     WHERE routine_id = ?
     ORDER BY sort_order ASC, id ASC;`,
    [routineId]
  );
  return rows.map((row) => Number(row.exercise_id));
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('agregar ejercicios los pone al final, sin duplicados', async () => {
  const db = await freshDb();
  const bench = await addExercise(db, 'Press banca');
  const row = await addExercise(db, 'Remo con barra');
  const squat = await addExercise(db, 'Sentadilla');

  assert.equal(await appendExerciseToDay(db, 1, bench), 1);
  assert.equal(await appendExerciseToDay(db, 1, row), 2);
  assert.equal(await appendExerciseToDay(db, 1, squat), 3);
  assert.equal(await appendExerciseToDay(db, 1, row), null);

  assert.deepEqual(await orderOf(db, 1), [bench, row, squat]);
});

test('reordenar (arrastrar) guarda el nuevo orden y valida los ids', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'A');
  const b = await addExercise(db, 'B');
  const c = await addExercise(db, 'C');
  const d = await addExercise(db, 'D');
  for (const id of [a, b, c, d]) await appendExerciseToDay(db, 1, id);

  // Arrastrar el último al principio
  assert.equal(await reorderExercisesInDay(db, 1, [d, a, b, c]), true);
  assert.deepEqual(await orderOf(db, 1), [d, a, b, c]);

  // Arrastrar el primero al medio
  assert.equal(await reorderExercisesInDay(db, 1, [a, b, d, c]), true);
  assert.deepEqual(await orderOf(db, 1), [a, b, d, c]);

  // Mismo orden: no cambia nada
  assert.equal(await reorderExercisesInDay(db, 1, [a, b, d, c]), false);

  // Ids que no coinciden con el día: error y el orden queda igual
  await assert.rejects(() => reorderExercisesInDay(db, 1, [a, b, d]), /orden/);
  await assert.rejects(() => reorderExercisesInDay(db, 1, [a, a, b, c]), /orden/);
  await assert.rejects(() => reorderExercisesInDay(db, 1, [a, b, d, 999]), /orden/);
  assert.deepEqual(await orderOf(db, 1), [a, b, d, c]);

  // Queda numerado 1..n y el orden sobrevive a normalizar
  await normalizeAllDayOrders(db);
  assert.deepEqual(await orderOf(db, 1), [a, b, d, c]);
  const nums = await db.getAllAsync('SELECT sort_order FROM routine_exercises WHERE routine_id = 1 ORDER BY sort_order;');
  assert.deepEqual(nums.map((r) => Number(r.sort_order)), [1, 2, 3, 4]);
});

test('reordenar no mueve ejercicios dados de baja del catálogo', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'A');
  const b = await addExercise(db, 'B');
  const c = await addExercise(db, 'C');
  for (const id of [a, b, c]) await appendExerciseToDay(db, 1, id);
  await db.runAsync('UPDATE exercises SET is_active = 0 WHERE id = ?;', [b]); // oculto en el medio

  assert.equal(await reorderExercisesInDay(db, 1, [c, a]), true);
  assert.deepEqual((await getDayExercises(db, 1)).map((row) => Number(row.id)), [c, a]);
  const all = await db.getAllAsync('SELECT exercise_id FROM routine_exercises WHERE routine_id = 1 ORDER BY sort_order;');
  assert.deepEqual(all.map((r) => Number(r.exercise_id)), [c, b, a]);
});

test('el orden visible se mantiene al normalizar sort_order viejos', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'A');
  const b = await addExercise(db, 'B');
  const c = await addExercise(db, 'C');

  // Órdenes heredados, con huecos y sin relación con el id del ejercicio
  for (const [id, sortOrder] of [
    [a, 50],
    [b, 10],
    [c, 30],
  ]) {
    await db.runAsync(
      'INSERT INTO routine_exercises (routine_id, exercise_id, sort_order) VALUES (1, ?, ?);',
      [id, sortOrder]
    );
  }

  await normalizeAllDayOrders(db);

  const rows = await db.getAllAsync(
    `SELECT exercise_id, sort_order
     FROM routine_exercises
     WHERE routine_id = 1
     ORDER BY sort_order ASC;`
  );
  assert.deepEqual(
    rows.map((row) => Number(row.exercise_id)),
    [b, c, a]
  );
  assert.deepEqual(
    rows.map((row) => Number(row.sort_order)),
    [1, 2, 3]
  );
});

test('reordenar con sort_order repetidos deja el día numerado 1..n', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'A');
  const b = await addExercise(db, 'B');
  const c = await addExercise(db, 'C');
  for (const id of [a, b, c]) {
    await db.runAsync(
      'INSERT INTO routine_exercises (routine_id, exercise_id, sort_order) VALUES (1, ?, 1);',
      [id]
    );
  }

  await reorderExercisesInDay(db, 1, [a, c, b]);

  const rows = await db.getAllAsync(
    'SELECT exercise_id, sort_order FROM routine_exercises WHERE routine_id = 1 ORDER BY sort_order ASC, id ASC;'
  );
  assert.deepEqual(
    rows.map((row) => Number(row.sort_order)),
    [1, 2, 3]
  );
});

test('quitar del día renumera y deja el historial intacto', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'A');
  const b = await addExercise(db, 'B');
  const c = await addExercise(db, 'C');
  for (const id of [a, b, c]) await appendExerciseToDay(db, 1, id);

  // Un registro de serie para comprobar que no se toca
  await db.runAsync(
    "INSERT INTO workout_sessions (routine_id, session_date) VALUES (1, '2026-01-05');"
  );
  await db.runAsync(
    `INSERT INTO set_logs (session_id, exercise_id, set_number, weight, reps, completed_at)
     VALUES (1, ?, 1, 40, 10, '2026-01-05T10:00:00.000Z');`,
    [b]
  );

  assert.equal(await removeExerciseFromDay(db, 1, b), true);
  assert.equal(await removeExerciseFromDay(db, 1, b), false);

  assert.deepEqual(await orderOf(db, 1), [a, c]);
  assert.equal(
    (await db.getFirstAsync('SELECT COUNT(*) AS total FROM set_logs;')).total,
    1
  );
  assert.equal(
    (await db.getFirstAsync('SELECT COUNT(*) AS total FROM exercises;')).total,
    3
  );
});

test('la lista del día solo trae activos y en orden', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'A');
  const b = await addExercise(db, 'B');
  const c = await addExercise(db, 'C');
  for (const id of [a, b, c]) await appendExerciseToDay(db, 1, id);

  const day = await getDayExercises(db, 1);
  assert.deepEqual(
    day.map((row) => row.name),
    ['A', 'B', 'C']
  );
  assert.deepEqual(
    day.map((row) => Number(row.sort_order)),
    [1, 2, 3]
  );

  const outside = await getExercisesOutsideDay(db, 1);
  assert.deepEqual(outside, []);

  await deactivateExercise(db, c);
  const after = await getDayExercises(db, 1);
  assert.deepEqual(
    after.map((row) => row.name),
    ['A', 'B']
  );

  const outsideAfter = await getExercisesOutsideDay(db, 1);
  assert.deepEqual(outsideAfter, []);
});

test('mapa de días asignados por ejercicio', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'A');
  await appendExerciseToDay(db, 1, a);
  await appendExerciseToDay(db, 2, a);

  const map = await getAssignedMap(db);
  assert.ok(map instanceof Map);
  assert.deepEqual([...map.get(a)].sort(), [1, 2]);
});

test('validación de datos de ejercicio', () => {
  assert.throws(
    () =>
      normalizeExerciseInput({
        name: '   ',
        defaultSets: 2,
        minReps: 6,
        maxReps: 10,
        initialWeight: 0,
      }),
    /nombre/
  );
  assert.throws(
    () =>
      normalizeExerciseInput({
        name: 'Press',
        defaultSets: 0,
        minReps: 6,
        maxReps: 10,
        initialWeight: 0,
      }),
    /series/
  );
  assert.throws(
    () =>
      normalizeExerciseInput({
        name: 'Press',
        defaultSets: 2,
        minReps: 12,
        maxReps: 10,
        initialWeight: 0,
      }),
    /mínimo/
  );
  assert.throws(
    () =>
      normalizeExerciseInput({
        name: 'Press',
        defaultSets: 2,
        minReps: 6,
        maxReps: 10,
        initialWeight: -1,
      }),
    /peso inicial/
  );
  assert.throws(
    () =>
      normalizeExerciseInput({
        name: 'Press',
        defaultSets: 2,
        minReps: 6,
        maxReps: 10,
        initialWeight: 'abc',
      }),
    /peso inicial/
  );

  const normalized = normalizeExerciseInput({
    name: '  Press   banca ',
    defaultSets: '3',
    minReps: '5',
    maxReps: '8',
    initialWeight: '42,5',
  });
  assert.deepEqual(normalized, {
    name: 'Press banca',
    defaultSets: 3,
    minReps: 5,
    maxReps: 8,
    initialWeight: 42.5,
  });

  // El peso inicial es opcional: vacío o ausente = 0 (sin peso inicial)
  assert.equal(
    normalizeExerciseInput({
      name: 'Press',
      defaultSets: 2,
      minReps: 6,
      maxReps: 10,
      initialWeight: '',
    }).initialWeight,
    0
  );
  assert.equal(
    normalizeExerciseInput({
      name: 'Press',
      defaultSets: 2,
      minReps: 6,
      maxReps: 10,
    }).initialWeight,
    0
  );
});

test('no se puede repetir nombre y se puede editar', async () => {
  const db = await freshDb();
  const a = await addExercise(db, 'Press banca');
  const b = await addExercise(db, 'Remo');

  await assert.rejects(
    () =>
      createExercise(db, {
        name: 'press BANCA',
        defaultSets: 2,
        minReps: 6,
        maxReps: 10,
        initialWeight: 0,
      }),
    /ya está en el catálogo/
  );

  await updateExercise(db, b, {
    name: 'Remo con barra',
    defaultSets: 4,
    minReps: 8,
    maxReps: 12,
    initialWeight: 45,
  });

  const updated = await db.getFirstAsync(
    'SELECT * FROM exercises WHERE id = ?',
    [b]
  );
  assert.equal(updated.name, 'Remo con barra');
  assert.equal(Number(updated.default_sets), 4);
  assert.equal(Number(updated.initial_weight), 45);

  await assert.rejects(
    () =>
      updateExercise(db, a, {
        name: 'Remo con barra',
        defaultSets: 2,
        minReps: 6,
        maxReps: 10,
        initialWeight: 0,
      }),
    /Ya existe/
  );
});

test('dar de baja mantiene el ejercicio oculto y se puede reactivar', async () => {
  const db = await freshDb();
  const id = await addExercise(db, 'Press banca');
  await appendExerciseToDay(db, 1, id);

  await deactivateExercise(db, id);

  assert.equal(
    (await db.getFirstAsync('SELECT is_active FROM exercises WHERE id = ?', [
      id,
    ])).is_active,
    0
  );
  assert.deepEqual(await orderOf(db, 1), []);

  const revived = await createExercise(db, {
    name: 'press banca',
    defaultSets: 3,
    minReps: 8,
    maxReps: 12,
    initialWeight: 0,
  });
  assert.equal(revived.reactivated, true);
  assert.equal(revived.id, id);

  const revivedRow = await db.getFirstAsync(
    'SELECT * FROM exercises WHERE id = ?',
    [id]
  );
  assert.equal(Number(revivedRow.is_active), 1);
  assert.equal(Number(revivedRow.default_sets), 3);
  assert.deepEqual(await orderOf(db, 1), []);
});

async function addSession(db, routineId, sessionDate) {
  const result = await db.runAsync(
    'INSERT INTO workout_sessions (routine_id, session_date) VALUES (?, ?);',
    [routineId, sessionDate]
  );
  return Number(result.lastInsertRowId);
}

async function addLog(
  db,
  sessionId,
  exerciseId,
  setNumber,
  weight,
  reps,
  completedAt = '2026-11-14T10:00:00.000Z'
) {
  await db.runAsync(
    `INSERT INTO set_logs
     (session_id, exercise_id, set_number, weight, reps, completed_at)
     VALUES (?, ?, ?, ?, ?, ?);`,
    [sessionId, exerciseId, setNumber, weight, reps, completedAt]
  );
}

test('el historial agrupa las últimas 6 sesiones con series y volumen', async () => {
  const db = await freshDb();
  const bench = await addExercise(db, 'Press banca');
  const row = await addExercise(db, 'Remo con barra');
  const squat = await addExercise(db, 'Sentadilla');
  for (const id of [bench, row, squat]) await appendExerciseToDay(db, 1, id);

  const dates = [
    '2026-11-01',
    '2026-11-03',
    '2026-11-05',
    '2026-11-07',
    '2026-11-10',
    '2026-11-12',
    '2026-11-14',
  ];

  for (const date of dates) {
    const sessionId = await addSession(db, 1, date);
    await addLog(db, sessionId, bench, 1, 40, 10, `${date}T10:00:00.000Z`);
    await addLog(db, sessionId, bench, 2, 42.5, 8, `${date}T10:05:00.000Z`);
    await addLog(db, sessionId, row, 1, 30, 12, `${date}T10:10:00.000Z`);
    await addLog(db, sessionId, row, 2, 30, 10, `${date}T10:15:00.000Z`);
  }

  // Sesión sin series: no se muestra en el historial
  await addSession(db, 2, '2026-11-16');

  const recent = await getRecentSessions(db, 6);
  assert.equal(recent.length, 6);
  assert.deepEqual(
    recent.map((session) => session.date),
    [
      '2026-11-14',
      '2026-11-12',
      '2026-11-10',
      '2026-11-07',
      '2026-11-05',
      '2026-11-03',
    ]
  );

  const latest = recent[0];
  assert.equal(latest.routineName, 'Lunes');
  assert.equal(latest.setCount, 4);
  assert.equal(latest.volume, 1400);
  assert.deepEqual(
    latest.exercises.map((exercise) => exercise.name),
    ['Press banca', 'Remo con barra']
  );
  assert.deepEqual(latest.exercises[0].sets, [
    { setNumber: 1, weight: 40, reps: 10, rir: null },
    { setNumber: 2, weight: 42.5, reps: 8, rir: null },
  ]);
  assert.equal(latest.exercises[0].volume, 740);
  assert.equal(latest.exercises[1].volume, 660);

  assert.deepEqual(summarizeSessions(recent), {
    sessions: 6,
    sets: 24,
    volume: 8400,
  });

  // El límite se acota a un mínimo de 1
  assert.equal((await getRecentSessions(db, 0)).length, 1);
});

test('nombres de ejercicios por día en orden', async () => {
  const db = await freshDb();
  const bench = await addExercise(db, 'Press banca');
  const row = await addExercise(db, 'Remo con barra');

  await appendExerciseToDay(db, 1, row);
  await appendExerciseToDay(db, 1, bench);

  const map = await getRoutineExerciseNames(db);
  assert.deepEqual(map.get(1), ['Remo con barra', 'Press banca']);
  assert.equal(map.get(2), undefined);
});

test('formato de fechas y números', () => {
  assert.equal(formatDateShort('2026-11-17'), 'mar 17/11');
  assert.equal(formatRelativeDate('2026-11-19', '2026-11-19'), 'Hoy');
  assert.equal(formatRelativeDate('2026-11-18', '2026-11-19'), 'Ayer');
  assert.equal(formatRelativeDate('2026-11-17', '2026-11-19'), 'mar 17 nov');
  assert.deepEqual(getDateBadgeParts('2026-11-17'), {
    day: '17',
    month: 'nov',
  });
  assert.equal(formatWeight(42.5), '42,5');
  assert.equal(formatWeight(40), '40');
  assert.equal(formatNumber(1240), '1.240');
  assert.equal(formatDateShort('no-es-fecha'), '');
});

/** Crea una base con 2 días, 3 ejercicios y varias sesiones para probar. */
async function seedTrainingData(db) {
  await db.runAsync(
    "INSERT INTO routines (name, day_code, sort_order) VALUES ('Lunes', 'LUN', 1);"
  );
  await db.runAsync(
    "INSERT INTO routines (name, day_code, sort_order) VALUES ('Miércoles', 'MIE', 2);"
  );
  for (const name of ['Press banca', 'Sentadilla', 'Remo']) {
    await db.runAsync(
      'INSERT INTO exercises (name, default_sets, min_reps, max_reps) VALUES (?, 2, 6, 10);',
      [name]
    );
  }
  await db.runAsync(
    'INSERT INTO routine_exercises (routine_id, exercise_id, sort_order) VALUES (1, 1, 1), (1, 2, 2), (2, 3, 1);'
  );
}

test('la semana es fija: 7 días de lunes a domingo, sin día extra', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);

  // Base vacía + un día extra de una versión anterior (sin historial)
  await db.runAsync("INSERT INTO routines (name, day_code, sort_order) VALUES ('Día Extra', 'EXTRA', 9);");
  await ensureWeekRoutines(db);
  await ensureWeekRoutines(db); // idempotente

  const week = await getRoutines(db);
  assert.deepEqual(
    week.map((routine) => routine.day_code),
    ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM']
  );
  assert.deepEqual(week.map((routine) => Number(routine.sort_order)), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(week[0].name, 'Lunes');
  assert.ok(week[0].warmup.length > 0);
  assert.equal(
    (await db.getAllAsync("SELECT id FROM routines WHERE day_code = 'EXTRA';")).length,
    0
  );
  assert.ok(!(await db.getAllAsync('PRAGMA table_info(routines);')).some((c) => c.name === 'is_extra'));

  // Un día extra con historial no se pierde, pero queda fuera de la semana
  await db.runAsync("INSERT INTO routines (name, day_code, sort_order) VALUES ('Día Extra', 'EXTRA', 9);");
  const extraId = (await db.getFirstAsync("SELECT id FROM routines WHERE day_code = 'EXTRA';")).id;
  await db.runAsync("INSERT INTO workout_sessions (routine_id, session_date) VALUES (?, '2026-11-01');", [extraId]);
  await ensureWeekRoutines(db);
  assert.equal((await getRoutines(db)).length, 7);
  assert.equal((await db.getAllAsync("SELECT id FROM routines WHERE day_code = 'EXTRA';")).length, 1);
});

test('un día es rutina activa solo si tiene ejercicios cargados', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await ensureWeekRoutines(db);
  const monday = new Date(2026, 10, 16); // lunes
  const tuesday = new Date(2026, 10, 17); // martes

  // Sin ejercicios no hay rutinas activas ni rutina de hoy
  assert.equal((await getActiveRoutines(db)).length, 0);
  assert.equal(await getTodayRoutine(db, monday), null);

  // Se carga un ejercicio directamente en el lunes
  const press = await addExercise(db, 'Press banca');
  const lunes = await db.getFirstAsync("SELECT id FROM routines WHERE day_code = 'LUN';");
  await appendExerciseToDay(db, lunes.id, press);

  assert.deepEqual((await getActiveRoutines(db)).map((r) => r.day_code), ['LUN']);
  assert.equal((await getTodayRoutine(db, monday)).day_code, 'LUN');
  assert.equal(await getTodayRoutine(db, tuesday), null); // el martes sigue vacío

  // Si quedan 0 ejercicios, el día deja de ser rutina
  await db.runAsync('DELETE FROM routine_exercises WHERE routine_id = ?;', [lunes.id]);
  assert.equal((await getActiveRoutines(db)).length, 0);
  assert.equal(await getTodayRoutine(db, monday), null);

  // Un ejercicio dado de baja del catálogo tampoco cuenta
  await appendExerciseToDay(db, lunes.id, press);
  await db.runAsync('UPDATE exercises SET is_active = 0 WHERE id = ?;', [press]);
  assert.equal((await getActiveRoutines(db)).length, 0);
});

test('finalizar el entrenamiento guarda todo y volver a finalizar actualiza', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  const summary = await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-16',
    entries: [
      { exerciseId: 1, sets: [{ weight: '50', reps: '8' }, { weight: '52,5', reps: '6' }] },
      { exerciseId: 2, sets: [{ weight: '80', reps: '10' }] },
    ],
  });
  assert.equal(summary.exerciseCount, 2);
  assert.equal(summary.setCount, 3);
  assert.equal(summary.volume, 1515); // 50×8 + 52,5×6 + 80×10

  const session = await getSessionForDate(db, 1, '2026-11-16');
  assert.equal(session.setCount, 3);

  // Corrige una serie y vuelve a finalizar: no duplica la sesión
  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-16',
    entries: [
      { exerciseId: 1, sets: [{ weight: '55', reps: '8' }, { weight: '52,5', reps: '6' }] },
      { exerciseId: 2, sets: [{ weight: '80', reps: '10' }] },
    ],
  });
  const sessions = await db.getAllAsync('SELECT id FROM workout_sessions;');
  assert.equal(sessions.length, 1);
  const data = await getWorkoutData(db, 1, '2026-11-16');
  assert.equal(data.savedLogs.get(1)[0].weight, 55);

  // Series sin repeticiones se ignoran y sin ninguna serie no guarda nada
  await assert.rejects(
    () =>
      saveWorkout(db, {
        routineId: 1,
        date: '2026-11-17',
        entries: [{ exerciseId: 1, sets: [{ weight: '50', reps: '' }] }],
      }),
    /al menos una serie/
  );
});

/** Guarda una sesión del ejercicio 1 (Press banca) con todas las series iguales. */
async function logSession(db, date, weight, reps, { sets = 2, exerciseId = 1 } = {}) {
  await saveWorkout(db, {
    routineId: 1,
    date,
    entries: [
      {
        exerciseId,
        sets: Array.from({ length: sets }, () => ({
          weight: String(weight),
          reps: String(reps),
        })),
      },
    ],
  });
}

async function suggestionFor(db, weeks, now, exerciseId = 1) {
  const exercises = (await getDayExercises(db, 1)).filter(
    (exercise) => Number(exercise.id) === exerciseId
  );
  const suggestions = await getProgressionSuggestions(db, exercises, weeks, now);
  return suggestions.get(exerciseId);
}

test('progresión: terminar la primera sesión en el máximo no avisa todavía (1 y 2 semanas)', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  await logSession(db, '2026-11-16', 60, 10);

  // Mismo día en que se guardó la sesión y los días siguientes de esa semana
  for (const weeks of [1, 2]) {
    assert.equal(await suggestionFor(db, weeks, new Date(2026, 10, 16)), undefined);
    assert.equal(await suggestionFor(db, weeks, new Date(2026, 10, 18)), undefined);
    assert.equal(await suggestionFor(db, weeks, new Date(2026, 10, 22)), undefined);
  }
});

test('progresión de 1 semana: avisa recién cuando se cumplió la semana', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  await logSession(db, '2026-11-09', 60, 10);
  await logSession(db, '2026-11-11', 60, 10);

  // Pasaron 6 días desde que empezó con 60 kg: todavía no
  assert.equal(await suggestionFor(db, 1, new Date(2026, 10, 15)), undefined);
  // Pasaron 7 días: ahora sí, un salto fijo de 2,5 kg
  assert.equal(await suggestionFor(db, 1, new Date(2026, 10, 16)), 62.5);

  // Con la configuración de 2 semanas todavía no corresponde
  assert.equal(await suggestionFor(db, 2, new Date(2026, 10, 16)), undefined);
});

test('progresión de 2 semanas: avisa a los 14 días con el máximo en todo el período', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  await logSession(db, '2026-11-09', 60, 10);
  await logSession(db, '2026-11-16', 60, 10);

  assert.equal(await suggestionFor(db, 2, new Date(2026, 10, 16)), undefined);
  assert.equal(await suggestionFor(db, 2, new Date(2026, 10, 22)), undefined);
  assert.equal(await suggestionFor(db, 2, new Date(2026, 10, 23)), 62.5);

  // Si el período ya pasó pero una sesión de la ventana no llegó al máximo, no avisa
  await logSession(db, '2026-11-23', 60, 8);
  assert.equal(await suggestionFor(db, 2, new Date(2026, 10, 23)), undefined);
  assert.equal(await suggestionFor(db, 1, new Date(2026, 10, 23)), undefined);
});

test('progresión: cambiar el peso reinicia el período y el salto es fijo', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);
  // El salto es fijo (no hay columna por ejercicio)
  assert.equal(WEIGHT_STEP, 2.5);

  await logSession(db, '2026-11-02', 60, 10);
  await logSession(db, '2026-11-09', 62.5, 10);

  // Con 62,5 kg solo pasaron 3 días: la semana vuelve a empezar
  assert.equal(await suggestionFor(db, 1, new Date(2026, 10, 12)), undefined);
  assert.equal(await suggestionFor(db, 1, new Date(2026, 10, 16)), 65);

  // Un ejercicio que no llegó al máximo nunca sugiere
  await logSession(db, '2026-11-02', 80, 8, { exerciseId: 2 });
  await logSession(db, '2026-11-09', 80, 8, { exerciseId: 2 });
  assert.equal(await suggestionFor(db, 1, new Date(2026, 10, 16), 2), undefined);

  // Series con pesos distintos dentro de la última sesión no cuentan como tramo
  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-16',
    entries: [
      { exerciseId: 1, sets: [{ weight: '65', reps: '10' }, { weight: '60', reps: '10' }] },
    ],
  });
  assert.equal(await suggestionFor(db, 1, new Date(2026, 10, 30)), undefined);
});

test('historial completo: paginado, filtro por ejercicio y totales', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  for (let day = 1; day <= 14; day += 1) {
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    const entries = [
      { exerciseId: 1, sets: [{ weight: String(40 + day), reps: '8' }] },
    ];
    if (day % 2 === 0) {
      entries.push({ exerciseId: 2, sets: [{ weight: '80', reps: '5' }] });
    }
    await saveWorkout(db, { routineId: 1, date, entries });
  }

  assert.equal(await countSessions(db), 14);
  assert.equal(await countSessions(db, 2), 7);

  const page1 = await getRecentSessions(db, { limit: 10, offset: 0 });
  const page2 = await getRecentSessions(db, { limit: 10, offset: 10 });
  assert.equal(page1.length, 10);
  assert.equal(page2.length, 4);
  assert.equal(page1[0].date, '2026-11-14');
  assert.equal(page2[3].date, '2026-11-01');

  const squats = await getRecentSessions(db, { exerciseId: 2, limit: 50 });
  assert.equal(squats.length, 7);
  assert.ok(squats.every((session) => session.exercises.length === 1));
  assert.ok(squats.every((session) => session.exercises[0].id === 2));

  const options = await getExerciseFilterOptions(db);
  assert.deepEqual(
    options.map((option) => option.name),
    ['Press banca', 'Sentadilla']
  );

  const allTotals = await getHistoryTotals(db);
  assert.equal(allTotals.sessions, 14);
  assert.equal(allTotals.sets, 21);

  const squatTotals = await getHistoryTotals(db, 2);
  assert.equal(squatTotals.sessions, 7);
  assert.equal(squatTotals.sets, 7);
  assert.equal(squatTotals.volume, 7 * 80 * 5);
  assert.equal(squatTotals.bestWeight, 80);
});

test('borradores del entrenamiento: completar, finalizar y ajustar pesos', () => {
  const exercises = [
    { id: 1, default_sets: 2 },
    { id: 2, default_sets: 3 },
  ];
  const lastLogs = new Map([
    [1, [{ setNumber: 1, weight: 60, reps: 8 }, { setNumber: 2, weight: 57.5, reps: 7 }]],
  ]);

  const drafts = buildInitialDrafts(exercises, lastLogs, new Map());
  assert.deepEqual(drafts[1], [
    { weight: '60', reps: '', rir: null, done: false },
    { weight: '57.5', reps: '', rir: null, done: false },
  ]);
  assert.equal(drafts[2].length, 3);
  assert.equal(isWorkoutComplete(exercises, drafts), false);

  drafts[1] = drafts[1].map((set) => ({ ...set, reps: '8' }));
  assert.equal(countCompleted(exercises, drafts), 1);
  assert.equal(isWorkoutComplete(exercises, drafts), false);

  drafts[2] = drafts[2].map((set) => ({ ...set, reps: '10' }));
  assert.equal(isWorkoutComplete(exercises, drafts), true);

  // Una serie sin repeticiones deja el ejercicio incompleto
  const partial = { ...drafts, 2: [...drafts[2].slice(0, 2), { weight: '', reps: '', rir: null, done: false }] };
  assert.equal(isWorkoutComplete(exercises, partial), false);

  // La cantidad de series se acomoda a la del ejercicio (se edita en la rutina)
  const fresh3 = buildInitialDrafts([{ id: 1, default_sets: 3 }], new Map(), new Map())[1];
  assert.equal(fitSetsToCount(drafts[1], fresh3).length, 3);
  assert.equal(fitSetsToCount(drafts[1], fresh3)[0].reps, '8'); // conserva lo cargado
  assert.equal(fitSetsToCount(drafts[2], drafts[1]).length, 2);

  const entries = buildWorkoutEntries(exercises, drafts);
  assert.equal(entries[0].exerciseId, 1);
  assert.equal(entries[1].sets.length, 3);

  // Si ya hay una sesión guardada hoy, se muestran esas series
  const saved = new Map([[1, [{ setNumber: 1, weight: 65, reps: 9, rir: 2 }, { setNumber: 2, weight: 65, reps: 8, rir: null }]]]);
  assert.deepEqual(buildInitialDrafts(exercises, lastLogs, saved)[1], [
    { weight: '65', reps: '9', rir: 2, done: true },
    { weight: '65', reps: '8', rir: null, done: true },
  ]);

  assert.equal(adjustWeight('60', 2.5, 'up'), '62.5');
  assert.equal(adjustWeight('60', undefined, 'up'), '62.5'); // salto fijo por defecto
  assert.equal(adjustWeight('', 2.5, 'up'), '2.5');
  assert.equal(adjustWeight('1', 2.5, 'down'), '0');
  assert.equal(adjustWeight('0,1', 0.1, 'up'), '0.2');
  assert.equal(sanitizeWeightInput('42,55abc'), '42.55');
  assert.equal(sanitizeWeightInput('1.2.3'), '1.23');
  assert.equal(sanitizeRepsInput('1a2b'), '12');
  assert.equal(
    describeLastSets(
      [{ weight: 40, reps: 8 }, { weight: 40, reps: 7 }],
      (value) => String(value).replace('.', ',')
    ),
    '40 kg × 8 · 7'
  );
});

test('peso inicial: se guarda en el catálogo y se precarga al entrenar', async () => {
  const db = await freshDb();
  const press = await addExercise(db, 'Press banca', { initialWeight: '42,5' });
  const remo = await addExercise(db, 'Remo');
  await appendExerciseToDay(db, 1, press);
  await appendExerciseToDay(db, 1, remo);

  const stored = await db.getFirstAsync('SELECT * FROM exercises WHERE id = ?', [press]);
  assert.equal(Number(stored.initial_weight), 42.5);
  assert.equal(
    Number((await db.getFirstAsync('SELECT * FROM exercises WHERE id = ?', [remo])).initial_weight),
    0
  );

  // Sin historial: el peso inicial es el peso por defecto de todas las series
  const exercises = await getDayExercises(db, 1);
  let drafts = buildInitialDrafts(exercises, new Map(), new Map());
  assert.deepEqual(drafts[press], [
    { weight: '42.5', reps: '', rir: null, done: false },
    { weight: '42.5', reps: '', rir: null, done: false },
  ]);
  // Sin peso inicial queda vacío, como antes
  assert.deepEqual(drafts[remo], [
    { weight: '', reps: '', rir: null, done: false },
    { weight: '', reps: '', rir: null, done: false },
  ]);

  // Es editable libremente en la rutina del día
  drafts = {
    ...drafts,
    [press]: drafts[press].map((set) => ({ ...set, weight: adjustWeight(set.weight, WEIGHT_STEP, 'up') })),
  };
  assert.equal(drafts[press][0].weight, '45');

  // Con historial manda el último peso usado
  const lastLogs = new Map([[press, [{ setNumber: 1, weight: 50, reps: 8 }]]]);
  assert.equal(buildInitialDrafts(exercises, lastLogs, new Map())[press][0].weight, '50');

  // Se puede editar el peso inicial y también quitarlo
  await updateExercise(db, press, {
    name: 'Press banca',
    defaultSets: 2,
    minReps: 6,
    maxReps: 10,
    initialWeight: '',
  });
  assert.equal(
    Number((await db.getFirstAsync('SELECT * FROM exercises WHERE id = ?', [press])).initial_weight),
    0
  );

  assert.equal(formatInitialWeight(42.5), ' · inicial 42,5 kg');
  assert.equal(formatInitialWeight(0), '');
  assert.equal(formatInitialWeight(undefined), '');
});

test('pantalla principal: solo el primer ejercicio arranca abierto', () => {
  const exercises = [{ id: 7 }, { id: 3 }, { id: 9 }];
  assert.deepEqual([...buildInitialCollapsed(exercises)], [3, 9]);
  assert.equal(buildInitialCollapsed([{ id: 1 }]).size, 0);
  assert.equal(buildInitialCollapsed([]).size, 0);
});

test('RIR por serie: cada serie guarda el suyo, es opcional y se restaura', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  const exercises = [{ id: 1 }, { id: 2 }];
  const drafts = {
    1: [
      { weight: '60', reps: '8', rir: 3, done: true },
      { weight: '60', reps: '7', rir: 1, done: true },
      { weight: '60', reps: '6', rir: null, done: true },
    ],
    2: [{ weight: '80', reps: '10', rir: null, done: false }],
  };

  // Cada serie lleva su RIR; sin RIR queda null (no es obligatorio)
  let entries = buildWorkoutEntries(exercises, drafts);
  assert.deepEqual(entries[0].sets.map((set) => set.rir), [3, 1, null]);
  await saveWorkout(db, { routineId: 1, date: '2026-11-16', entries });
  const rows = await db.getAllAsync('SELECT exercise_id, set_number, rir FROM set_logs ORDER BY exercise_id, set_number;');
  assert.deepEqual(
    rows.map((row) => [Number(row.exercise_id), Number(row.set_number), row.rir === null ? null : Number(row.rir)]),
    [[1, 1, 3], [1, 2, 1], [1, 3, null], [2, 1, null]]
  );

  // Al volver, las series guardadas vuelven con su RIR y confirmadas
  const data = await getWorkoutData(db, 1, '2026-11-16');
  const restored = buildInitialDrafts(
    [{ id: 1, default_sets: 3 }, { id: 2, default_sets: 1 }],
    data.lastLogs,
    data.savedLogs
  );
  assert.deepEqual(restored[1].map((set) => [set.rir, set.done]), [[3, true], [1, true], [null, true]]);

  // Corregir y finalizar de nuevo actualiza cada RIR (también se puede quitar)
  const edited = { ...drafts, 1: drafts[1].map((set, index) => ({ ...set, rir: index === 0 ? null : 2 })) };
  await saveWorkout(db, { routineId: 1, date: '2026-11-16', entries: buildWorkoutEntries(exercises, edited) });
  const updated = await getWorkoutData(db, 1, '2026-11-16');
  assert.deepEqual(updated.savedLogs.get(1).map((set) => set.rir), [null, 2, 2]);

  // Formato anterior: un RIR general del ejercicio se aplica a las series sin RIR propio
  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-17',
    entries: [{ exerciseId: 1, rir: 2, sets: [{ weight: '60', reps: '8' }] }],
  });
  assert.equal((await db.getFirstAsync("SELECT rir FROM set_logs sl JOIN workout_sessions ws ON ws.id = sl.session_id WHERE ws.session_date = '2026-11-17';")).rir, 2);

  // Solo se admiten 1, 2 o 3
  for (const invalid of [0, 4, 1.5, 'x']) {
    await assert.rejects(
      () =>
        saveWorkout(db, {
          routineId: 1,
          date: '2026-11-18',
          entries: [{ exerciseId: 1, sets: [{ weight: '60', reps: '8', rir: invalid }] }],
        }),
      /RIR/
    );
  }
  assert.throws(() => db.raw.prepare('UPDATE set_logs SET rir = 5;').run(), /CHECK/);

  // La referencia de la última sesión muestra el RIR de cada serie
  assert.equal(
    describeLastSets([{ weight: 60, reps: 8, rir: 3 }, { weight: 60, reps: 7, rir: 1 }]),
    '60 kg × 8 (RIR 3) · 7 (RIR 1)'
  );
  assert.equal(
    describeLastSets([{ weight: 60, reps: 8, rir: 2 }, { weight: 60, reps: 7, rir: 2 }]),
    '60 kg × 8 · 7 · RIR 2'
  );
});

test('esquema limpio: sin columna de salto de peso y con peso inicial y RIR', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await db.execAsync(SCHEMA_SQL); // idempotente

  const columns = async (table) =>
    (await db.getAllAsync(`PRAGMA table_info(${table});`)).map((c) => c.name);

  assert.deepEqual(await columns('exercises'), [
    'id', 'name', 'default_sets', 'min_reps', 'max_reps', 'initial_weight', 'is_active',
  ]);
  assert.ok((await columns('set_logs')).includes('rir'));
  assert.ok((await columns('routines')).includes('warmup'));
});

test('última sesión previa: excluye la de hoy e incluye fecha y RIR', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  // Sin historial: no rompe y no hay referencia
  let data = await getWorkoutData(db, 1, '2026-11-09');
  assert.equal(data.lastLogs.get(1), undefined);
  assert.equal(describeLastSets(data.lastLogs.get(1)), '');

  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-02',
    entries: [{ exerciseId: 1, sets: [{ weight: '60', reps: '8', rir: 2 }, { weight: '60', reps: '7', rir: 2 }] }],
  });
  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-09',
    entries: [{ exerciseId: 1, sets: [{ weight: '62.5', reps: '6' }] }],
  });

  // El día 09 la referencia es la sesión del 02 (no la de ese mismo día)
  data = await getWorkoutData(db, 1, '2026-11-09');
  const last = data.lastLogs.get(1);
  assert.equal(last[0].date, '2026-11-02');
  assert.equal(describeLastSets(last), '60 kg × 8 · 7 · RIR 2');

  // Un día posterior toma la del 09 (sin RIR)
  data = await getWorkoutData(db, 1, '2026-11-16');
  assert.equal(data.lastLogs.get(1)[0].date, '2026-11-09');
  assert.equal(describeLastSets(data.lastLogs.get(1)), '62.5 kg × 6');
  assert.equal(data.lastLogs.get(2), undefined);
});

test('respaldo: exporta, restaura y deja la base intacta si la copia falla', async () => {
  const src = createAdapter();
  await src.execAsync(SCHEMA_SQL);
  await seedTrainingData(src);
  await ensureWeekRoutines(src); // la semana completa (la restauración también la completa)
  await saveWorkout(src, {
    routineId: 1,
    date: '2026-11-02',
    entries: [{ exerciseId: 1, rir: 3, sets: [{ weight: '60', reps: '8' }] }],
  });
  await src.runAsync("INSERT OR REPLACE INTO app_settings (id, theme, progression_weeks) VALUES (1, 'light', 1);");

  const text = serializeBackup(await createBackup(src, new Date('2026-11-24T12:00:00Z')));
  const backup = parseBackup(`  ${text}\n`);
  assert.deepEqual(
    { ...summarizeBackup(backup), createdAt: undefined },
    { createdAt: undefined, routines: backup.tables.routines.rows.length, exercises: backup.tables.exercises.rows.length, sessions: 1, sets: 1 }
  );

  // Restaurar sobre otra base con datos distintos la reemplaza por completo
  const dst = createAdapter();
  await dst.execAsync(SCHEMA_SQL);
  await dst.runAsync("INSERT INTO exercises (name) VALUES ('Otro ejercicio');");
  await restoreBackup(dst, backup);

  for (const table of ['routines', 'exercises', 'routine_exercises', 'workout_sessions', 'set_logs', 'app_settings']) {
    assert.deepEqual(
      await dst.getAllAsync(`SELECT * FROM ${table} ORDER BY id;`),
      await src.getAllAsync(`SELECT * FROM ${table} ORDER BY id;`),
      table
    );
  }
  assert.equal((await dst.getFirstAsync('SELECT theme FROM app_settings WHERE id = 1;')).theme, 'light');
  assert.equal(Number((await dst.getFirstAsync('SELECT rir FROM set_logs;')).rir), 3);

  // Entradas inválidas
  for (const bad of ['', 'hola', '{}', '{"format":"otro"}', JSON.stringify({ ...backup, version: 99 }),
    JSON.stringify({ ...backup, tables: { ...backup.tables, set_logs: { columns: ['id'], rows: [] } } })]) {
    assert.throws(() => parseBackup(bad), /copia|versión/i);
  }

  // Una copia con referencias rotas falla y no toca los datos actuales
  const broken = JSON.parse(text);
  const sl = broken.tables.set_logs;
  sl.rows[0][sl.columns.indexOf('exercise_id')] = 999;
  const before = await dst.getAllAsync('SELECT * FROM set_logs;');
  await assert.rejects(() => restoreBackup(dst, parseBackup(JSON.stringify(broken))));
  assert.deepEqual(await dst.getAllAsync('SELECT * FROM set_logs;'), before);
  assert.equal((await dst.getAllAsync('SELECT * FROM exercises;')).length, backup.tables.exercises.rows.length);

  // Una copia de una versión anterior (sin rir ni peso inicial) también restaura
  const old = JSON.parse(text);
  old.tables.set_logs = { columns: old.tables.set_logs.columns.filter((c) => c !== 'rir'), rows: old.tables.set_logs.rows.map((r) => r.filter((_, i) => old.tables.set_logs.columns[i] !== 'rir')) };
  old.tables.exercises = { columns: old.tables.exercises.columns.filter((c) => c !== 'initial_weight'), rows: old.tables.exercises.rows.map((r) => r.filter((_, i) => old.tables.exercises.columns[i] !== 'initial_weight')) };
  await restoreBackup(dst, parseBackup(JSON.stringify(old)));
  assert.equal((await dst.getFirstAsync('SELECT rir FROM set_logs;')).rir, null);
  assert.equal(Number((await dst.getFirstAsync('SELECT initial_weight FROM exercises WHERE id = 1;')).initial_weight), 0);
});

test('progreso: compara carga máxima, sesiones y arma el mensaje', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);
  const now = new Date(2026, 10, 24); // 24/11/2026

  // Sin datos
  let result = await getProgressComparison(db, PROGRESS_MODES.WEEK, now);
  assert.equal(result.sessions.current, 0);
  assert.equal(buildProgressMessage(result).tone, 'empty');

  // Solo la última semana: faltan datos de referencia
  await logSession(db, '2026-11-20', 60, 8);
  result = await getProgressComparison(db, PROGRESS_MODES.WEEK, now);
  assert.equal(result.hasReference, false);
  assert.equal(result.counts.new, 1);
  assert.equal(buildProgressMessage(result).tone, 'start');

  // Semana anterior (17/11 y 14/11 caen en la semana previa: 11/11..17/11)
  await logSession(db, '2026-11-14', 60, 8);
  await logSession(db, '2026-11-12', 60, 10, { exerciseId: 2 });
  await logSession(db, '2026-11-23', 80, 10, { exerciseId: 2 }); // sube 60 -> 80
  result = await getProgressComparison(db, PROGRESS_MODES.WEEK, now);
  const press = result.exercises.find((e) => e.id === 1);
  const squat = result.exercises.find((e) => e.id === 2);
  assert.equal(press.status, 'same');
  assert.equal(squat.status, 'up');
  assert.equal(squat.deltaKg, 20);
  assert.equal(squat.deltaPct, 33.3);
  assert.equal(result.counts.up, 1);
  assert.equal(result.sessions.current, 2);
  assert.equal(result.sessions.reference, 2);
  assert.equal(result.exercises[0].id, 2); // lo que subió va primero
  const message = buildProgressMessage(result);
  assert.equal(message.tone, 'great');
  assert.match(message.title, /Subiste carga en 1 ejercicio/);
  assert.match(message.text, /60 → 80 kg \(\+33,3%\)/);

  // Más repeticiones con el mismo peso: mejora, pero no cuenta como subida de carga
  await logSession(db, '2026-11-24', 60, 10); // press: 60x10 vs 60x8
  result = await getProgressComparison(db, PROGRESS_MODES.WEEK, now);
  assert.equal(result.exercises.find((e) => e.id === 1).status, 'better');
  assert.equal(result.counts.up, 1);

  // Mes anterior: 4 semanas previas, sesiones como promedio semanal
  const month = await getProgressComparison(db, PROGRESS_MODES.MONTH, now);
  assert.equal(month.periods.reference.days, 28);
  assert.equal(month.sessions.reference, 2);
  assert.equal(month.sessions.referencePerWeek, 0.5);

  // Períodos: no se pisan entre sí
  const periods = getProgressPeriods(PROGRESS_MODES.WEEK, now);
  assert.deepEqual(periods.current, { start: '2026-11-18', end: '2026-11-24', days: 7 });
  assert.deepEqual(periods.reference, { start: '2026-11-11', end: '2026-11-17', days: 7 });
});

test('progreso: mensajes sin subida de carga', () => {
  const base = {
    sessions: { current: 3, reference: 2, referencePerWeek: 2 },
    counts: { up: 0, better: 0, same: 2, down: 0, new: 0, comparable: 2 },
    exercises: [],
    hasReference: true,
  };
  assert.match(buildProgressMessage(base).title, /Constancia/);
  const maintain = buildProgressMessage({ ...base, sessions: { current: 1, reference: 3, referencePerWeek: 3 } });
  assert.equal(maintain.tone, 'maintain');
  const better = buildProgressMessage({
    ...base,
    sessions: { current: 1, reference: 3, referencePerWeek: 3 },
    counts: { ...base.counts, better: 1 },
  });
  assert.match(better.title, /mismo peso/);
});

test('historial: incluye el RIR de cada serie', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);
  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-20',
    entries: [
      { exerciseId: 1, sets: [{ weight: '60', reps: '8', rir: 3 }, { weight: '60', reps: '7', rir: 1 }, { weight: '60', reps: '6' }] },
      { exerciseId: 2, sets: [{ weight: '80', reps: '8' }] },
    ],
  });
  const [session] = await getRecentSessions(db, { limit: 5 });
  const byId = Object.fromEntries(session.exercises.map((e) => [e.id, e.sets.map((set) => set.rir)]));
  assert.deepEqual(byId[1], [3, 1, null]);
  assert.deepEqual(byId[2], [null]);
});

test('formato del cronómetro de descanso', () => {
  assert.equal(formatClock(90), '1:30');
  assert.equal(formatClock(5), '0:05');
  assert.equal(formatClock(0.2), '0:01'); // redondea hacia arriba mientras queda algo
  assert.equal(formatClock(-3), '0:00');
  assert.equal(formatRestDuration(30), '30 s');
  assert.equal(formatRestDuration(90), '1:30');
  assert.equal(formatRestDuration(120), '2 min');
});

test('borrador: se guarda, se recupera tras reabrir y se limpia al finalizar', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);

  const exercises = [{ id: 1 }, { id: 2 }];
  const initial = buildInitialDrafts(
    [{ id: 1, default_sets: 3 }, { id: 2, default_sets: 2 }],
    new Map(),
    new Map()
  );

  // Sin borrador
  assert.equal(await getWorkoutDraft(db, 1, '2026-11-24'), null);

  // La persona carga datos: se guardan
  const edited = {
    ...initial,
    1: [
      { weight: '60', reps: '8', rir: 2, done: true },
      { weight: '60', reps: '7', rir: null, done: true },
      { weight: '55', reps: '', rir: 1, done: false },
    ],
  };
  const payload = buildDraftPayload(exercises, edited);
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-24', payload });
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-24', payload }); // actualiza, no duplica
  assert.equal((await db.getAllAsync('SELECT * FROM workout_drafts;')).length, 1);

  // "Reabrir la app": se lee de la base y se aplica sobre lo inicial
  const draft = await getWorkoutDraft(db, 1, '2026-11-24');
  const applied = applyDraftPayload(exercises, initial, draft);
  assert.equal(applied.restored, true);
  assert.deepEqual(applied.drafts[1], edited[1]); // pesos, reps, RIR y series confirmadas
  assert.deepEqual(applied.drafts[2], initial[2]);

  // Si ahora el ejercicio tiene menos series, se acomoda a la cantidad actual
  assert.equal(
    applyDraftPayload(exercises, { ...initial, 1: initial[1].slice(0, 2) }, draft).drafts[1].length,
    2
  );
  // Borrador del formato anterior (RIR general del ejercicio)
  const legacy = { exercises: { 1: { rir: 2, sets: [{ weight: '60', reps: '8' }] } } };
  assert.equal(applyDraftPayload([{ id: 1 }], { 1: [{ weight: '', reps: '', rir: null, done: false }] }, legacy).drafts[1][0].rir, 2);

  // Un ejercicio que ya no está en la rutina se ignora
  assert.deepEqual(
    applyDraftPayload([{ id: 2 }], initial, draft).drafts[2],
    initial[2]
  );
  // Borrador dañado o de otro día: no rompe
  await db.runAsync("UPDATE workout_drafts SET payload = 'no es json';");
  assert.equal(await getWorkoutDraft(db, 1, '2026-11-24'), null);
  assert.equal(await getWorkoutDraft(db, 1, '2026-11-25'), null);
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-24', payload });

  // Finalizar y guardar la sesión borra el borrador en la misma operación
  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-24',
    entries: buildWorkoutEntries(exercises, edited),
  });
  assert.equal(await getWorkoutDraft(db, 1, '2026-11-24'), null);
  assert.equal((await db.getAllAsync('SELECT * FROM workout_drafts;')).length, 0);

  // Limpieza manual y de borradores viejos
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-20', payload });
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-24', payload });
  await deleteStaleDrafts(db, '2026-11-22');
  assert.deepEqual(
    (await db.getAllAsync('SELECT session_date FROM workout_drafts;')).map((r) => r.session_date),
    ['2026-11-24']
  );
  await clearWorkoutDraft(db, 1, '2026-11-24');
  assert.equal((await db.getAllAsync('SELECT * FROM workout_drafts;')).length, 0);

  // Si se borra la rutina, el borrador se va con ella
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-24', payload });
  await db.runAsync('DELETE FROM routines WHERE id = 1;');
  assert.equal((await db.getAllAsync('SELECT * FROM workout_drafts;')).length, 0);
});

test('borradores pendientes: caducan a los 7 días y avisan si son de un día anterior', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await seedTrainingData(db);
  const withReps = buildDraftPayload([{ id: 1 }], { 1: [{ weight: '60', reps: '8', rir: null, done: true }] });
  const withoutReps = buildDraftPayload([{ id: 1 }], { 1: [{ weight: '60', reps: '', rir: null, done: false }] });
  const today = new Date(2026, 10, 25); // miércoles 25/11

  // Vigencia: 7 días o más caducan (lunes 16 caduca recién el lunes 23 en adelante)
  assert.equal(getOldestValidDraftDate(today), '2026-11-19');

  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-18', payload: withReps }); // 7 días
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-19', payload: withReps }); // 6 días: vale
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-23', payload: withReps }); // lunes: vale
  await saveWorkoutDraft(db, { routineId: 2, date: '2026-11-24', payload: withoutReps }); // sin series cargadas
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-25', payload: withReps }); // hoy: no es pendiente

  const pending = await getPendingPastDrafts(db, today);
  assert.deepEqual(
    pending.map((draft) => draft.sessionDate),
    ['2026-11-23', '2026-11-19']
  );
  assert.equal(pending[0].routineName, 'Lunes');
  assert.equal(pending[0].filledSets, 1);

  // El caducado y el vacío se borraron; el de hoy se conserva
  assert.deepEqual(
    (await db.getAllAsync('SELECT session_date FROM workout_drafts ORDER BY session_date;')).map((r) => r.session_date),
    ['2026-11-19', '2026-11-23', '2026-11-25']
  );

  // Mientras no se resuelva, el aviso vuelve (el borrador queda intacto)
  assert.equal((await getPendingPastDrafts(db, today)).length, 2);

  // Descartar el más reciente deja el siguiente pendiente
  await clearWorkoutDraft(db, 1, '2026-11-23');
  assert.deepEqual((await getPendingPastDrafts(db, today)).map((d) => d.sessionDate), ['2026-11-19']);

  // "Cargar ahora": el borrador se aplica y al finalizar la sesión se limpia
  const draft = await getWorkoutDraft(db, 1, '2026-11-19');
  const applied = applyDraftPayload([{ id: 1 }], { 1: [{ weight: '', reps: '', rir: null, done: false }] }, draft);
  assert.deepEqual(applied.drafts[1], [{ weight: '60', reps: '8', rir: null, done: true }]);
  await saveWorkout(db, {
    routineId: 1,
    date: '2026-11-19',
    entries: buildWorkoutEntries([{ id: 1 }], applied.drafts),
  });
  assert.equal((await getPendingPastDrafts(db, today)).length, 0);
  assert.equal(await getWorkoutDraft(db, 1, '2026-11-19'), null);

  // Una semana después ya caducó cualquier borrador viejo
  await saveWorkoutDraft(db, { routineId: 1, date: '2026-11-25', payload: withReps });
  await deleteExpiredDrafts(db, new Date(2026, 11, 2)); // 7 días después
  assert.equal(await getWorkoutDraft(db, 1, '2026-11-25'), null);

  // Un borrador de una rutina que ya no tiene ejercicios se descarta solo
  await saveWorkoutDraft(db, { routineId: 2, date: '2026-11-24', payload: withReps });
  await db.runAsync('DELETE FROM routine_exercises WHERE routine_id = 2;');
  assert.equal((await getPendingPastDrafts(db, today)).length, 0);
});

test('cronómetro de descanso: ajustes por defecto, límites y persistencia', async () => {
  const db = createAdapter();
  await db.execAsync(SCHEMA_SQL);
  await db.runAsync("INSERT INTO app_settings (id, theme, progression_weeks) VALUES (1, 'dark', 2);");

  // Valores por defecto: activado, 90 s y solo vibración
  assert.deepEqual(await getRestSettings(db), DEFAULT_REST_SETTINGS);
  assert.deepEqual(DEFAULT_REST_SETTINGS, { enabled: true, seconds: 90, sound: false });

  // Cada cambio se guarda sin pisar lo demás
  assert.deepEqual(await saveRestSettings(db, { seconds: 120 }), { enabled: true, seconds: 120, sound: false });
  assert.deepEqual(await saveRestSettings(db, { enabled: false }), { enabled: false, seconds: 120, sound: false });
  assert.deepEqual(await saveRestSettings(db, { sound: true, enabled: true }), { enabled: true, seconds: 120, sound: true });
  assert.deepEqual(await getRestSettings(db), { enabled: true, seconds: 120, sound: true });

  // La duración queda entre 15 s y 10 min
  assert.equal(normalizeRestSeconds(5), 15);
  assert.equal(normalizeRestSeconds(9999), 600);
  assert.equal(normalizeRestSeconds('75'), 75);
  assert.equal(normalizeRestSeconds('abc'), 90);
  assert.equal((await saveRestSettings(db, { seconds: 1000 })).seconds, 600);
  assert.throws(() => db.raw.prepare('UPDATE app_settings SET rest_seconds = 5;').run(), /CHECK/);

  // El diálogo de notificaciones se registra una sola vez
  assert.equal(await getNotificationPrompted(db), false);
  await markNotificationPrompted(db);
  await markNotificationPrompted(db);
  assert.equal(await getNotificationPrompted(db), true);
  assert.throws(() => db.raw.prepare('UPDATE app_settings SET notification_prompted = 2;').run(), /CHECK/);
});

test('migración: una base anterior suma los ajustes del cronómetro sin perder datos', async () => {
  const db = createAdapter();
  await db.execAsync(`
    CREATE TABLE app_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      theme TEXT NOT NULL DEFAULT 'dark',
      progression_weeks INTEGER NOT NULL DEFAULT 2 CHECK (progression_weeks IN (1, 2))
    );
    INSERT INTO app_settings (id, theme, progression_weeks) VALUES (1, 'light', 1);
  `);

  await addMissingColumns(db);
  await addMissingColumns(db); // idempotente

  const row = await db.getFirstAsync('SELECT * FROM app_settings WHERE id = 1;');
  assert.equal(row.theme, 'light');
  assert.equal(Number(row.progression_weeks), 1);
  assert.deepEqual(await getRestSettings(db), DEFAULT_REST_SETTINGS);
  assert.equal(await getNotificationPrompted(db), false);
  assert.deepEqual(
    (await db.getAllAsync('PRAGMA table_info(app_settings);')).map((c) => c.name),
    ['id', 'theme', 'progression_weeks', 'rest_timer_enabled', 'rest_seconds', 'rest_sound_enabled', 'notification_prompted']
  );
});

async function main() {
  for (const { name, fn } of tests) {
    await fn();
    console.log(`✓ ${name}`);
  }
  console.log(`\n${tests.length} tests OK`);
}

main().catch((error) => {
  console.error('\n✗ Test falló');
  console.error(error);
  process.exitCode = 1;
});
