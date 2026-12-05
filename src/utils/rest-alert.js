/**
 * Aviso al terminar el descanso cuando la app está abierta.
 *
 * - La vibración usa la API de React Native y SIEMPRE se dispara.
 * - El sonido (assets/sounds/rest-end.wav) usa expo-audio y es opcional.
 *
 * Con la app cerrada o la pantalla bloqueada el aviso lo da la notificación
 * local (ver rest-notifications.js).
 */
import { Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const REST_SOUND = require('../../assets/sounds/rest-end.wav');

export const REST_VIBRATION_PATTERN = [0, 350, 150, 350, 150, 600];

let player = null;

export function vibrateRestEnd() {
  try {
    Vibration.vibrate(REST_VIBRATION_PATTERN);
  } catch (err) {
    console.warn('No se pudo vibrar:', err);
  }
}

export async function playRestSound() {
  try {
    if (!player) {
      await setAudioModeAsync({ playsInSilentMode: true });
      player = createAudioPlayer(REST_SOUND);
    }
    await player.seekTo(0);
    player.play();
  } catch (err) {
    console.warn('No se pudo reproducir el sonido:', err);
    // Si el reproductor quedó en mal estado, se vuelve a crear en el próximo aviso.
    player = null;
  }
}

/** Vibra siempre y, si se pidió, suena. */
export function notifyRestFinished({ sound = false } = {}) {
  vibrateRestEnd();
  if (sound) playRestSound();
}
