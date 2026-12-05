/**
 * Actualizaciones OTA (expo-updates).
 *
 * Al abrir la app, expo-updates ya busca y descarga en segundo plano sin
 * bloquear el arranque (ver "updates" en app.json): la actualización se
 * aplica en el siguiente inicio. Acá se suma una búsqueda extra cuando la
 * app vuelve a primer plano (como máximo cada 30 minutos) y la opción de
 * aplicar la actualización ya descargada cuando la persona quiera.
 *
 * En desarrollo (Expo Go o dev client) expo-updates está deshabilitado y
 * todo esto no hace nada.
 */
import * as Updates from 'expo-updates';

const MIN_CHECK_INTERVAL_MS = 30 * 60 * 1000;

let lastCheckAt = Date.now();
let checking = false;

export function isOtaEnabled() {
  return Boolean(Updates.isEnabled);
}

/** Busca y descarga una actualización. Devuelve true si quedó una lista. */
export async function checkAndFetchUpdate() {
  if (!isOtaEnabled() || checking) return false;
  if (Date.now() - lastCheckAt < MIN_CHECK_INTERVAL_MS) return false;

  checking = true;
  lastCheckAt = Date.now();
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const result = await Updates.fetchUpdateAsync();
    return Boolean(result.isNew);
  } catch (err) {
    // Sin internet o servidor no disponible: no es un error para la persona.
    console.warn('No se pudo buscar actualizaciones:', err);
    return false;
  } finally {
    checking = false;
  }
}

/** Reinicia la app con la actualización ya descargada. */
export async function applyUpdate() {
  try {
    await Updates.reloadAsync();
  } catch (err) {
    console.warn('No se pudo aplicar la actualización:', err);
  }
}
