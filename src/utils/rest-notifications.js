/**
 * Notificación local del descanso (expo-notifications).
 *
 * Se programa al iniciar o reanudar el cronómetro para la hora exacta de
 * fin, así avisa aunque la app esté en segundo plano, cerrada o con la
 * pantalla bloqueada. Si la app está abierta cuando llega, el handler la
 * oculta: en ese caso el aviso lo da la propia app (sin duplicar).
 *
 * En Android el sonido y la vibración los define el canal, y un canal no se
 * puede modificar una vez creado; por eso hay dos: uno con sonido y otro "solo
 * vibración" (con un sonido silencioso), y se elige según la preferencia.
 * Ninguna propiedad del canal ni de la notificación se manda en null o
 * undefined.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getDatabase } from '../db/database';
import {
  getNotificationPrompted,
  markNotificationPrompted,
} from '../db/settings';
import { REST_VIBRATION_PATTERN } from './rest-alert';

// Los canales no se pueden editar: si cambia su definición, se cambia el id.
export const CHANNEL_SOUND = 'rest-timer-v2-sound';
export const CHANNEL_VIBRATE = 'rest-timer-v2-vibrate';
const LEGACY_CHANNELS = ['rest-timer-sound', 'rest-timer-vibrate'];

// Sonido silencioso (assets/sounds/silence.wav, copiado por el plugin de
// expo-notifications en app.json) para el canal "solo vibración".
const SILENT_SOUND = 'silence.wav';

export const REST_NOTIFICATION_TITLE = '¡Descanso terminado!';
export const REST_NOTIFICATION_BODY =
  'Tu descanso ya terminó. ¡Volvé a tu siguiente serie!';

/** Saca las propiedades null/undefined (Android no las tolera bien). */
function compact(values) {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value != null)
  );
}

function validPattern(pattern) {
  const ok =
    Array.isArray(pattern) &&
    pattern.length > 0 &&
    pattern.every((ms) => Number.isFinite(ms) && ms >= 0);
  return ok ? pattern : [0, 400, 200, 400];
}

/** Configuración de un canal de Android, sin valores nulos. */
export function buildChannelConfig({ name, withSound }) {
  return compact({
    name,
    importance: Notifications.AndroidImportance?.HIGH ?? 4,
    enableVibrate: true,
    vibrationPattern: validPattern(REST_VIBRATION_PATTERN),
    lockscreenVisibility:
      Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
    enableLights: false,
    showBadge: false,
    sound: withSound ? 'default' : SILENT_SOUND,
  });
}

let configured = false;

/** Una sola vez: la app no muestra notificaciones mientras está abierta. */
export async function configureRestNotifications() {
  if (configured) return;
  configured = true;

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });

    if (Platform.OS === 'android') {
      for (const legacyId of LEGACY_CHANNELS) {
        await Notifications.deleteNotificationChannelAsync(legacyId).catch(
          () => {}
        );
      }
      await Notifications.setNotificationChannelAsync(
        CHANNEL_SOUND,
        buildChannelConfig({ name: 'Descanso (con sonido)', withSound: true })
      );
      await Notifications.setNotificationChannelAsync(
        CHANNEL_VIBRATE,
        buildChannelConfig({
          name: 'Descanso (solo vibración)',
          withSound: false,
        })
      );
    }
  } catch (err) {
    configured = false;
    console.warn('No se pudieron configurar las notificaciones:', err);
  }
}

/** { status: 'granted' | 'denied' | 'undetermined', canAskAgain } */
export async function getNotificationStatus() {
  try {
    const permission = await Notifications.getPermissionsAsync();
    return {
      status: permission.granted ? 'granted' : permission.status,
      canAskAgain: permission.canAskAgain !== false,
    };
  } catch (err) {
    console.warn('No se pudo leer el permiso de notificaciones:', err);
    return { status: 'denied', canAskAgain: false };
  }
}

let startupPromptStarted = false;

/**
 * Pide el permiso de notificaciones al iniciar la app (aparece el diálogo del
 * sistema). Se pide una sola vez: si ya se respondió, o ya se mostró el
 * diálogo en otra ejecución, no se vuelve a pedir. Si la persona elige "No
 * permitir" la app sigue igual, solo que sin avisos con la app cerrada.
 */
export async function askNotificationPermissionOnce() {
  if (startupPromptStarted) return;
  startupPromptStarted = true;

  try {
    const current = await getNotificationStatus();
    if (current.status !== 'undetermined' || !current.canAskAgain) return;

    const db = await getDatabase();
    if (await getNotificationPrompted(db)) return;

    // Se marca antes de pedir: aunque la app se cierre con el diálogo abierto,
    // no se insiste en el próximo arranque.
    await markNotificationPrompted(db);
    await Notifications.requestPermissionsAsync();
  } catch (err) {
    console.warn('No se pudo pedir el permiso de notificaciones:', err);
  }
}

/**
 * Programa la notificación para dentro de `seconds` segundos. Devuelve el id
 * o null si no hay permiso o falla (el cronómetro sigue funcionando igual).
 * No pide permisos: eso se hace una sola vez al iniciar la app.
 */
export async function scheduleRestNotification({ seconds, sound }) {
  try {
    const delay = Math.max(1, Math.ceil(Number(seconds)));
    if (!Number.isFinite(delay)) return null;

    await configureRestNotifications();
    if ((await getNotificationStatus()).status !== 'granted') return null;

    // La app solo programa avisos de descanso: se limpia cualquier aviso viejo
    // (por ejemplo de una sesión anterior de la app) para que no se acumulen.
    await Notifications.cancelAllScheduledNotificationsAsync();

    const content = compact({
      title: REST_NOTIFICATION_TITLE,
      body: REST_NOTIFICATION_BODY,
      sound: sound ? 'default' : false,
      vibrate: validPattern(REST_VIBRATION_PATTERN),
      priority: Notifications.AndroidNotificationPriority?.HIGH,
    });

    return await Notifications.scheduleNotificationAsync({
      content,
      trigger: compact({
        type:
          Notifications.SchedulableTriggerInputTypes?.TIME_INTERVAL ??
          'timeInterval',
        seconds: delay,
        channelId: sound ? CHANNEL_SOUND : CHANNEL_VIBRATE,
      }),
    });
  } catch (err) {
    console.warn('No se pudo programar la notificación de descanso:', err);
    return null;
  }
}

export async function cancelRestNotification(id) {
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch (err) {
    console.warn('No se pudo cancelar la notificación de descanso:', err);
  }
}

/** Quita de la bandeja la notificación ya entregada (al volver a la app). */
export async function dismissRestNotifications() {
  try {
    await Notifications.dismissAllNotificationsAsync();
  } catch (err) {
    console.warn('No se pudieron limpiar las notificaciones:', err);
  }
}
