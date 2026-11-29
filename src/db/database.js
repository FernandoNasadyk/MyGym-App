import * as SQLite from 'expo-sqlite';
import { SCHEMA_SQL } from './schema';
import { normalizeAllDayOrders } from './day-exercises';
import { ensureWeekRoutines } from './routines';
import { addMissingColumns } from './migrations';

let dbInstance = null;
let dbPromise = null;

async function seedDefaults(db) {
  // Semana fija de lunes a domingo
  await ensureWeekRoutines(db);

  const settings = await db.getFirstAsync(
    'SELECT id FROM app_settings WHERE id = 1;'
  );
  if (!settings) {
    await db.runAsync(
      `INSERT INTO app_settings (id, theme, progression_weeks)
       VALUES (1, 'dark', 2);`
    );
  }
}

export async function getDatabase() {
  if (dbInstance) {
    return dbInstance;
  }

  // Una sola inicialización aunque varias pantallas pidan la base a la vez.
  if (!dbPromise) {
    dbPromise = initializeDatabase().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }

  return dbPromise;
}

async function initializeDatabase() {
  const db = await SQLite.openDatabaseAsync('my_gym.db');

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);

  await db.execAsync(SCHEMA_SQL);

  // Columnas nuevas en bases que ya existían
  await addMissingColumns(db);

  await seedDefaults(db);

  // Deja el orden de cada día en 1..n. Es idempotente y arregla los
  // sort_order viejos que se guardaban con el id del ejercicio.
  await normalizeAllDayOrders(db);

  dbInstance = db;
  return dbInstance;
}
