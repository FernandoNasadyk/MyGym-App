/**
 * Ajustes del cronómetro de descanso (tabla app_settings, fila id = 1).
 * Sin imports de expo-sqlite para poder probarlo con node.
 */
import {
  REST_DEFAULT_SECONDS,
  REST_MAX_SECONDS,
  REST_MIN_SECONDS,
} from '../constants/training.js';

export const DEFAULT_REST_SETTINGS = {
  enabled: true,
  seconds: REST_DEFAULT_SECONDS,
  sound: false,
};

/** Duración válida: entero entre REST_MIN_SECONDS y REST_MAX_SECONDS. */
export function normalizeRestSeconds(value) {
  const seconds = Math.round(Number(value));
  if (!Number.isFinite(seconds)) return REST_DEFAULT_SECONDS;
  return Math.min(REST_MAX_SECONDS, Math.max(REST_MIN_SECONDS, seconds));
}

export async function getRestSettings(db) {
  const row = await db.getFirstAsync(
    `SELECT rest_timer_enabled, rest_seconds, rest_sound_enabled
     FROM app_settings WHERE id = 1;`
  );
  if (!row) return { ...DEFAULT_REST_SETTINGS };

  return {
    enabled: Number(row.rest_timer_enabled) === 1,
    seconds: normalizeRestSeconds(row.rest_seconds),
    sound: Number(row.rest_sound_enabled) === 1,
  };
}

/**
 * Guarda los cambios (cualquier combinación de enabled, seconds y sound) y
 * devuelve los ajustes resultantes.
 */
export async function saveRestSettings(db, patch = {}) {
  const current = await getRestSettings(db);
  const next = {
    enabled: patch.enabled === undefined ? current.enabled : Boolean(patch.enabled),
    seconds:
      patch.seconds === undefined
        ? current.seconds
        : normalizeRestSeconds(patch.seconds),
    sound: patch.sound === undefined ? current.sound : Boolean(patch.sound),
  };

  await db.runAsync(
    `UPDATE app_settings
     SET rest_timer_enabled = ?, rest_seconds = ?, rest_sound_enabled = ?
     WHERE id = 1;`,
    [next.enabled ? 1 : 0, next.seconds, next.sound ? 1 : 0]
  );
  return next;
}

/** ¿Ya se mostró alguna vez el diálogo del sistema de notificaciones? */
export async function getNotificationPrompted(db) {
  const row = await db.getFirstAsync(
    'SELECT notification_prompted FROM app_settings WHERE id = 1;'
  );
  return Number(row?.notification_prompted) === 1;
}

export async function markNotificationPrompted(db) {
  await db.runAsync(
    'UPDATE app_settings SET notification_prompted = 1 WHERE id = 1;'
  );
}
