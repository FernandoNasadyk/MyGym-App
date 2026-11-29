/**
 * Aviso al terminar el descanso.
 *
 * - La vibración usa la API de React Native y SIEMPRE se dispara.
 * - El sonido es opcional. Usa expo-audio si está instalado en el proyecto
 *   (se carga de forma opcional para no sumar peso ni romper la compilación
 *   si no está). Sin expo-audio, solo vibra.
 */
import { Vibration } from 'react-native';

let audioModule = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  audioModule = require('expo-audio');
} catch {
  audioModule = null;
}

// Pitido corto de 0,6 s (assets/sounds/rest-end.wav)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const REST_SOUND = require('../../assets/sounds/rest-end.wav');

const VIBRATION_PATTERN = [0, 350, 150, 350, 150, 600];

let player = null;

/** ¿Se puede reproducir sonido en esta compilación? */
export function isRestSoundAvailable() {
  return typeof audioModule?.createAudioPlayer === 'function';
}

export function vibrateRestEnd() {
  try {
    Vibration.vibrate(VIBRATION_PATTERN);
  } catch (err) {
    console.warn('No se pudo vibrar:', err);
  }
}

export async function playRestSound() {
  if (!isRestSoundAvailable()) return;

  try {
    if (!player) {
      await audioModule.setAudioModeAsync?.({ playsInSilentMode: true });
      player = audioModule.createAudioPlayer(REST_SOUND);
    }
    player.seekTo?.(0);
    player.play();
  } catch (err) {
    console.warn('No se pudo reproducir el sonido:', err);
  }
}

/** Vibra siempre y, si se pidió, suena. */
export function notifyRestFinished({ sound = false } = {}) {
  vibrateRestEnd();
  if (sound) playRestSound();
}
