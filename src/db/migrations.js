/**
 * Migraciones de columnas para bases ya creadas (las bases nuevas salen
 * completas de SCHEMA_SQL). Es idempotente: se corre en cada arranque y solo
 * agrega lo que falta, sin tocar los datos existentes.
 *
 * Sin imports de React Native ni expo-sqlite para poder probarla con node.
 */

const APP_SETTINGS_COLUMNS = [
  {
    name: 'rest_timer_enabled',
    sql: 'rest_timer_enabled INTEGER NOT NULL DEFAULT 1 CHECK (rest_timer_enabled IN (0, 1))',
  },
  {
    name: 'rest_seconds',
    sql: 'rest_seconds INTEGER NOT NULL DEFAULT 90 CHECK (rest_seconds BETWEEN 15 AND 600)',
  },
  {
    name: 'rest_sound_enabled',
    sql: 'rest_sound_enabled INTEGER NOT NULL DEFAULT 0 CHECK (rest_sound_enabled IN (0, 1))',
  },
  {
    name: 'notification_prompted',
    sql: 'notification_prompted INTEGER NOT NULL DEFAULT 0 CHECK (notification_prompted IN (0, 1))',
  },
];

export async function addMissingColumns(db) {
  const info = await db.getAllAsync('PRAGMA table_info(app_settings);');
  const existing = new Set(info.map((column) => column.name));

  for (const column of APP_SETTINGS_COLUMNS) {
    if (!existing.has(column.name)) {
      await db.runAsync(`ALTER TABLE app_settings ADD COLUMN ${column.sql};`);
    }
  }
}
