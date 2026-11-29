/**
 * Constantes de entrenamiento compartidas por la lógica de progresión y por
 * los botones − / + de la pantalla principal.
 *
 * Sin imports para poder usarse tanto desde la app como desde los tests con
 * node.
 */

/** Salto de peso fijo (kg) para todos los ejercicios. */
export const WEIGHT_STEP = 2.5;

/** Valores de RIR (repeticiones en reserva) que se pueden registrar. */
export const RIR_OPTIONS = [1, 2, 3];

/** Cronómetro de descanso: límites, salto y atajos de duración (en segundos). */
export const REST_MIN_SECONDS = 15;
export const REST_MAX_SECONDS = 600;
export const REST_STEP_SECONDS = 15;
export const REST_DEFAULT_SECONDS = 90;
export const REST_PRESETS = [30, 60, 90, 120, 180];
