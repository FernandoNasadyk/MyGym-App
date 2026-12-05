/**
 * Notificación local del descanso (expo-notifications).
 *
 * Se programa al iniciar o reanudar el cronómetro para la hora exacta de
 * fin, así avisa aunque la app esté en segundo plano, cerrada o con la
 * pantalla bloqueada. Si la app está abierta cuando llega, el handler la
 * oculta: en ese caso el aviso lo da la propia app (sin duplicar).
 *
 * En Android el sonido y la vibración los define el canal, y un canal no se
 * puede modificar una vez creado; por eso hay dos: uno con sonido y otro solo
 * con vibración, y se elige según la preferencia al programar.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { REST_VIBRATION_PATTERN } from './rest-alert';

export const CHANNEL_SOUND = 'rest-timer-sound';
export const CHANNEL_VIBRATE = 'rest-timer-vibrate';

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
      const base = {
        importance: Notifications.AndroidImportance.HIGH,
        enableVibrate: true,
        vibrationPattern: REST_VIBRATION_PATTERN,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        enableLights: false,
        showBadge: false,
      };
      await Notifications.setNotificationChannelAsync(CHANNEL_SOUND, {
        ...base,
        name: 'Descanso (con sonido)',
        sound: 'default',
      });
      await Notifications.setNotificationChannelAsync(CHANNEL_VIBRATE, {
        ...base,
        name: 'Descanso (solo vibración)',
        sound: null,
      });
    }
  } catch (err) {
    configured = false;
    console.warn('No se pudieron configurar las notificaciones:', err);
  }
}

/** 'granted' | 'denied' | 'undetermined' (y si se puede volver a preguntar). */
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

/**
 * Pide el permiso solo cuando hace falta (la primera vez que se usa el
 * cronómetro). Devuelve true si se pueden mostrar notificaciones.
 */
export async function ensureNotificationPermission() {
  const current = await getNotificationStatus();
  if (current.status === 'granted') return true;
  if (!current.canAskAgain) return false;

  try {
    const result = await Notifications.requestPermissionsAsync();
    return Boolean(result.granted);
  } catch (err) {
    console.warn('No se pudo pedir el permiso de notificaciones:', err);
    return false;
  }
}

/**
 * Programa la notificación para dentro de `seconds` segundos. Devuelve el id
 * o null si no hay permiso o falla (el cronómetro sigue funcionando igual).
 */
export async function scheduleRestNotification({ seconds, sound }) {
  try {
    await configureRestNotifications();
    if (!(await ensureNotificationPermission())) return null;

    // La app solo programa avisos de descanso: se limpia cualquier aviso viejo
    // (por ejemplo de una sesión anterior de la app) para que no se acumulen.
    await Notifications.cancelAllScheduledNotificationsAsync();

    return await Notifications.scheduleNotificationAsync({
      content: {
        title: '¡Descanso terminado!',
        body: 'Volvé a tu siguiente serie.',
        sound: sound ? 'default' : false,
        vibrate: REST_VIBRATION_PATTERN,
        priority: Notifications.AndroidNotificationPriority?.HIGH,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes?.TIME_INTERVAL ?? 'timeInterval',
        seconds: Math.max(1, Math.ceil(seconds)),
        channelId: sound ? CHANNEL_SOUND : CHANNEL_VIBRATE,
      },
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
