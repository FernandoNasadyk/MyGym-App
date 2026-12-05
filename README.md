# My Gym

App personal para seguir una rutina de gimnasio. Corre con **Expo + React Native** y guarda todo en **SQLite local** (sin internet ni cuenta).

## Qué hace

- **Pantalla de inicio = entrenar**: muestra solo la rutina del día de hoy (si hoy es miércoles, aparece el día Miércoles). Cargás kg y repeticiones de cada serie y, cuando completás todos los ejercicios, aparece **Finalizar entrenamiento de hoy**, que guarda toda la sesión de una vez.
- **Día de descanso**: si hoy no tenés rutina, la pantalla lo dice y te deja elegir otro día para entrenar igual.
- **Rutinas** (Ajustes → Rutinas): la semana es fija, de lunes a domingo. Elegís un día y le cargás sus ejercicios (con calentamiento editable y orden). Un día es rutina activa en la pantalla de inicio solo si tiene al menos un ejercicio; sin ejercicios queda como descanso.
- **Catálogo de ejercicios** con series por defecto, rango de repeticiones y peso inicial (se precarga al entrenar); baja lógica que no borra el historial.
- **Historial completo** con filtro por ejercicio, totales (sesiones, series, volumen, mejor peso) y carga de a 10 sesiones.
- **Sugerencia de progresión**: si cumplís el máximo de reps con el mismo peso y pasó el período de 1 o 2 semanas (configurable en Ajustes), te propone subir el peso en saltos fijos de 2,5 kg.
- La próxima sesión precarga los últimos pesos y muestra qué hiciste la última vez.

## Navegación

- **Inicio**: rutina de hoy y acceso a Ajustes (☰). No se edita nada acá.
- **Ajustes** (panel lateral): Rutinas, historial, catálogo y ventana de progresión.
- **Rutinas** → tocar un día: calentamiento, ejercicios y orden (mantené presionado un ejercicio y arrastralo para reordenarlo).
- **Historial**: sesiones expandibles con el detalle de cada serie y filtro por ejercicio.

## Cómo correrla

```bash
npm install
npm start          # luego escaneá el QR con Expo Go
npm run android    # emulador/dispositivo Android
npm run ios        # simulador iOS (macOS)
npm run web        # navegador
```

La base se crea sola la primera vez (`my_gym.db`) y se migra automáticamente en cada arranque.

## Estructura

```
src/app/                 rutas de Expo Router (una pantalla por archivo)
  _layout.jsx            Stack raíz + barra de estado
  index.jsx              inicio: entrenamiento del día y botón Finalizar
  routines.jsx           los 7 días de la semana (tocar uno para cargar ejercicios)
  routine.jsx            editor de un día: calentamiento y ejercicios
  exercises.jsx          catálogo de ejercicios
  history.jsx            historial completo con filtro por ejercicio
src/components/          drawer, header, barra de progreso, modales
src/constants/
  app-theme.js           colores, espacios y sombras
  weekdays.js            códigos y etiquetas de los días de la semana
  theme.ts               theme del template de Expo (sin uso en la app)
src/db/
  schema.js              esquema SQL (compartido con los tests)
  database.js            apertura, migraciones y datos iniciales
  routines.js            semana fija (lunes a domingo) y rutinas activas
  day-exercises.js       catálogo y orden de ejercicios por día
  workout.js             datos del entrenamiento, guardado y progresión
  history.js             historial paginado, filtro y totales
src/utils/
  format.js              fechas, pesos y volúmenes en formato local
  warmup.js              pasos del calentamiento
  workout-draft.js       lógica pura de los borradores de series
scripts/test-db.mjs      tests con node:sqlite
```

## Base de datos

| Tabla | Para qué |
| --- | --- |
| `routines` | días y su calentamiento |
| `exercises` | catálogo (nombre, series, reps, peso inicial) |
| `routine_exercises` | qué ejercicio va en qué día y en qué orden |
| `workout_sessions` | una sesión por día y fecha |
| `set_logs` | cada serie registrada (kg y reps) |
| `app_settings` | preferencias (semanas de progresión) |

## Chequeos

```bash
npm run test:db     # 37 tests de días, entrenamiento, progresión, RIR, borrador, progreso, respaldo, historial y formato
npx tsc --noEmit    # typecheck (también revisa la sintaxis de los .jsx)
```

`npx expo lint` todavía no está configurado (falta instalar ESLint + `eslint-config-expo`).

## Ajustes: tema y respaldo

- **Tema**: modo claro u oscuro (ambos en verde), guardado en `app_settings.theme`.
- **Respaldo**: Ajustes → Respaldo → *Exportar* comparte un texto JSON con todos los datos
  (sin internet ni cuenta); *Restaurar* pide pegar ese texto, muestra qué contiene y reemplaza
  los datos actuales en una transacción (si falla, no se modifica nada).

## Progreso y borrador

- **Progreso y comparativas** (Ajustes): últimos 7 días vs. semana anterior o mes anterior (4 semanas
  previas), con foco en la carga máxima real por ejercicio. Las barras están hechas con `View`, sin librerías
  de gráficos.
- **Borrador automático**: lo que cargás en la rutina del día se guarda en `workout_drafts` (SQLite) al
  editar y al pasar a segundo plano, y se recupera aunque cierres la app por completo. Se borra al finalizar
  la sesión.
- **Borradores pendientes**: si queda un borrador sin terminar de un día anterior (con menos de 7 días), al
  abrir la app aparece un aviso obligatorio: *Cargar ahora* (lo recupera y se guarda con la fecha original) o
  *Descartar*. Si cierras la app sin elegir, el aviso vuelve. A los 7 días el borrador caduca solo.

## Series, RIR y cronómetro de descanso

- Las series de cada ejercicio se definen al editarlo (rutina o catálogo); en el entrenamiento ya no se agregan ni
  se quitan. Cada serie tiene su propio **RIR** (Sin RIR / 1 / 2 / 3, opcional) y un botón **✓** para confirmarla.
- **Cronómetro de descanso** (Ajustes → Descanso): se activa o desactiva, se elige la duración (15 s a 10 min) y
  arranca al confirmar una serie. Al terminar **siempre vibra**; el **sonido** es opcional.
- El sonido usa `expo-audio` (reproduce `assets/sounds/rest-end.wav`). Con la app abierta, el aviso es inmediato
  (vibración siempre, sonido si está activado). Con la app cerrada o la pantalla bloqueada llega una **notificación
  local** (`expo-notifications`) programada para la hora exacta de fin; se cancela o reprograma al pausar, reanudar,
  reiniciar o cerrar el cronómetro. El permiso de notificaciones se pide al activar el cronómetro o el sonido (o la
  primera vez que se usa).

## Navegación

La barra lateral vive en el layout raíz (`src/components/app-shell.jsx`): el botón ☰ está en todas las pantallas y
la sección actual aparece resaltada, así que se puede ir de una pantalla a otra sin volver al inicio.

## Actualizaciones OTA (expo-updates)

- `app.json`: `updates.url` del proyecto EAS, `runtimeVersion` con política `fingerprint` (cambia sola cuando cambia
  código nativo, así una actualización nunca llega a un APK incompatible) y descarga en segundo plano sin bloquear
  el arranque (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`).
- `eas.json`: canales `development`, `preview` y `production` (cada build recibe solo las actualizaciones de su canal).
- En la app: al volver a primer plano se busca una actualización (máx. cada 30 min) y, cuando hay una descargada, el
  menú lateral muestra "Actualización lista → Reiniciar".
- Flujo: cambio nativo (dependencias, plugins, permisos) → `eas build -p android --profile preview`; cambio solo de
  JavaScript/estilos/assets → `eas update --channel preview --message "..."`.
