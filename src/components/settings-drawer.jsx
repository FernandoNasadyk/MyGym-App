import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
  Switch,
} from 'react-native';
import Constants from 'expo-constants';
import { SafeAreaView } from 'react-native-safe-area-context';
import { radius, spacing } from '../constants/app-theme';
import {
  REST_MAX_SECONDS,
  REST_MIN_SECONDS,
  REST_PRESETS,
  REST_STEP_SECONDS,
} from '../constants/training';
import { formatRestDuration } from '../utils/format';
import { useAppTheme, useStyles } from './theme-provider';

function NavRow({ glyph, title, subtitle, onPress, active = false }) {
  const { styles } = useStyles(createStyles);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.navRow,
        active && styles.navRowActive,
        pressed && !active && styles.navRowPressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={title}
    >
      {active ? <View style={styles.navAccent} /> : null}

      <View style={[styles.navIcon, active && styles.navIconActive]}>
        <Text style={[styles.navIconText, active && styles.navIconTextActive]}>
          {glyph}
        </Text>
      </View>

      <View style={styles.navText}>
        <Text style={[styles.navTitle, active && styles.navTitleActive]}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.navSubtitle}>{subtitle}</Text> : null}
      </View>

      <Text style={[styles.navChevron, active && styles.navChevronActive]}>
        ›
      </Text>
    </Pressable>
  );
}

/**
 * Panel lateral (disponible en todas las pantallas): navegación entre
 * secciones con la actual resaltada, aviso de actualización lista, preferencia
 * de progresión, cronómetro de descanso, tema (claro/oscuro) y respaldo de datos.
 */
export default function SettingsDrawer({
  visible,
  onClose,
  pathname = '/',
  progressionWeeks,
  saving,
  onChangeWeeks,
  catalogCount,
  routinesCount = 0,
  onNavigate,
  restSettings,
  onChangeRestSettings,
  updatePending = false,
  onApplyUpdate,
  onExportBackup,
  onRestoreBackup,
}) {
  const { styles, colors } = useStyles(createStyles);
  const { mode, setMode } = useAppTheme();
  const rest = restSettings || { enabled: true, seconds: 90, sound: false };
  const version = Constants.expoConfig?.version;
  // Sección actual (el editor de un día cuenta como parte de Rutinas).
  const isActive = (path) =>
    path === '/' ? pathname === '/' : pathname.startsWith(path);

  const navigateTo = (path) => {
    onClose();
    onNavigate(path);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Cerrar ajustes"
        />

        <SafeAreaView
          style={styles.sheet}
          edges={['top', 'bottom', 'right']}
        >
          <ScrollView
            contentContainerStyle={styles.sheetContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              <View style={styles.brand}>
                <View style={styles.brandBadge}>
                  <Text style={styles.brandBadgeText}>MG</Text>
                </View>
                <View>
                  <Text style={styles.title}>My Gym</Text>
                  <Text style={styles.eyebrow}>MENÚ Y AJUSTES</Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.closeButton}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Cerrar el menú"
              >
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            {updatePending ? (
              <View style={styles.updateCard}>
                <View style={styles.updateText}>
                  <Text style={styles.updateTitle}>Actualización lista</Text>
                  <Text style={styles.updateHint}>
                    Reiniciá la app cuando quieras para usar la versión nueva.
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.updateButton}
                  onPress={() => {
                    onClose();
                    onApplyUpdate?.();
                  }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Reiniciar la app para aplicar la actualización"
                >
                  <Text style={styles.updateButtonText}>Reiniciar</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <Text style={styles.sectionLabel}>Entrenamiento</Text>

            <View style={styles.navGroup}>
              <NavRow
                glyph="●"
                title="Entrenamiento de hoy"
                subtitle="Tu rutina del día"
                active={isActive('/')}
                onPress={() => navigateTo('/')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="▤"
                title="Rutinas"
                active={isActive('/routine')}
                subtitle={`Cargá ejercicios en cada día · ${routinesCount} ${
                  routinesCount === 1 ? 'día activo' : 'días activos'
                }`}
                onPress={() => navigateTo('/routines')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="↺"
                title="Historial de sesiones"
                subtitle="Revisá tus sesiones · filtrá por ejercicio"
                active={isActive('/history')}
                onPress={() => navigateTo('/history')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="▲"
                title="Progreso y comparativas"
                subtitle="Tu carga real: semana vs. semana o mes anterior"
                active={isActive('/progress')}
                onPress={() => navigateTo('/progress')}
              />
              <View style={styles.divider} />
              <NavRow
                glyph="▦"
                title="Catálogo de ejercicios"
                subtitle={`${catalogCount} ${
                  catalogCount === 1 ? 'ejercicio cargado' : 'ejercicios cargados'
                }`}
                active={isActive('/exercises')}
                onPress={() => navigateTo('/exercises')}
              />
            </View>

            <Text style={styles.sectionLabel}>Progresión</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ventana para subir peso</Text>
              <Text style={styles.cardHint}>
                Cuántas semanas tienen que pasar con el mismo peso, llegando al
                máximo de repeticiones, para que la app te sugiera subir de peso.
              </Text>

              <View style={styles.options}>
                {[1, 2].map((weeks) => {
                  const active = progressionWeeks === weeks;
                  return (
                    <TouchableOpacity
                      key={weeks}
                      style={[styles.option, active && styles.optionActive]}
                      onPress={() => onChangeWeeks(weeks)}
                      disabled={saving}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Progresión de ${weeks} ${
                        weeks === 1 ? 'semana' : 'semanas'
                      }`}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          active && styles.optionTextActive,
                        ]}
                      >
                        {weeks} {weeks === 1 ? 'semana' : 'semanas'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Text style={styles.sectionLabel}>Descanso</Text>

            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.cardTitle}>Cronómetro de descanso</Text>
                  <Text style={styles.cardHint}>
                    Se inicia solo al confirmar una serie con ✓.
                  </Text>
                </View>
                <Switch
                  value={rest.enabled}
                  onValueChange={(value) => onChangeRestSettings?.({ enabled: value })}
                  trackColor={{ false: colors.surfaceHigh, true: colors.primaryBorder }}
                  thumbColor={rest.enabled ? colors.primary : colors.textFaint}
                  accessibilityLabel="Activar el cronómetro de descanso"
                />
              </View>

              <View style={rest.enabled ? null : styles.dimmed}>
                <Text style={styles.cardTitle}>Duración</Text>

                <View style={styles.restStepper}>
                  <TouchableOpacity
                    style={[
                      styles.restStepButton,
                      rest.seconds <= REST_MIN_SECONDS && styles.restStepDisabled,
                    ]}
                    onPress={() =>
                      onChangeRestSettings?.({ seconds: rest.seconds - REST_STEP_SECONDS })
                    }
                    disabled={!rest.enabled || rest.seconds <= REST_MIN_SECONDS}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Restar 15 segundos al descanso"
                  >
                    <Text style={styles.restStepText}>−</Text>
                  </TouchableOpacity>

                  <Text style={styles.restDuration}>
                    {formatRestDuration(rest.seconds)}
                  </Text>

                  <TouchableOpacity
                    style={[
                      styles.restStepButton,
                      rest.seconds >= REST_MAX_SECONDS && styles.restStepDisabled,
                    ]}
                    onPress={() =>
                      onChangeRestSettings?.({ seconds: rest.seconds + REST_STEP_SECONDS })
                    }
                    disabled={!rest.enabled || rest.seconds >= REST_MAX_SECONDS}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Sumar 15 segundos al descanso"
                  >
                    <Text style={styles.restStepText}>+</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.restPresets}>
                  {REST_PRESETS.map((seconds) => {
                    const active = rest.seconds === seconds;
                    return (
                      <TouchableOpacity
                        key={seconds}
                        style={[styles.restPreset, active && styles.optionActive]}
                        onPress={() => onChangeRestSettings?.({ seconds })}
                        disabled={!rest.enabled}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Descanso de ${formatRestDuration(seconds)}`}
                      >
                        <Text
                          style={[
                            styles.optionText,
                            active && styles.optionTextActive,
                          ]}
                        >
                          {formatRestDuration(seconds)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.cardTitle}>Sonido al terminar</Text>
                  <Text style={styles.cardHint}>
                    Además de la vibración, suena un aviso al terminar.
                  </Text>
                </View>
                <Switch
                  value={rest.sound}
                  onValueChange={(value) => onChangeRestSettings?.({ sound: value })}
                  trackColor={{ false: colors.surfaceHigh, true: colors.primaryBorder }}
                  thumbColor={rest.sound ? colors.primary : colors.textFaint}
                  accessibilityLabel="Activar el sonido al terminar el descanso"
                />
              </View>

              <Text style={styles.cardHint}>
                La vibración siempre está activa cuando termina la cuenta.
              </Text>
            </View>

            <Text style={styles.sectionLabel}>Apariencia</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Tema</Text>
              <Text style={styles.cardHint}>
                Elegí entre modo claro u oscuro.
              </Text>

              <View style={styles.options}>
                {[
                  { value: 'light', label: '☀ Modo claro' },
                  { value: 'dark', label: '☾ Modo oscuro' },
                ].map((option) => {
                  const active = mode === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      style={[styles.option, active && styles.optionActive]}
                      onPress={() => setMode(option.value)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={option.label}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          active && styles.optionTextActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Text style={styles.sectionLabel}>Respaldo</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Copia de seguridad</Text>
              <Text style={styles.cardHint}>
                Exportá todos tus datos (rutinas, ejercicios, historial y
                ajustes) para guardarlos donde quieras, o restaurá una copia
                anterior. No necesita internet ni cuenta.
              </Text>

              <View style={styles.options}>
                <TouchableOpacity
                  style={styles.option}
                  onPress={() => {
                    onClose();
                    onExportBackup?.();
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Exportar copia de seguridad"
                >
                  <Text style={styles.optionText}>⇪ Exportar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.option}
                  onPress={() => {
                    onClose();
                    onRestoreBackup?.();
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Restaurar copia de seguridad"
                >
                  <Text style={styles.optionText}>⇩ Restaurar</Text>
                </TouchableOpacity>
              </View>
            </View>

            <Text style={styles.sectionLabel}>Datos</Text>

            <View style={styles.card}>
              <Text style={styles.cardHint}>
                Todo se guarda en tu teléfono. No hace
                falta internet ni cuenta.
              </Text>
            </View>

            <Text style={styles.footer}>
              My Gym{version ? ` · v${version}` : ''}
            </Text>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
    },
    sheet: {
      width: '86%',
      maxWidth: 360,
      backgroundColor: colors.bgSoft,
      borderTopLeftRadius: radius.xl,
      borderBottomLeftRadius: radius.xl,
      borderLeftWidth: 1,
      borderLeftColor: colors.borderStrong,
      overflow: 'hidden',
    },
    sheetContent: {
      padding: spacing.xl,
      paddingBottom: spacing.xxl,
      gap: spacing.md,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.xs,
    },
    brand: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    brandBadge: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primaryStrong,
      ...colors.cardShadow,
    },
    brandBadgeText: {
      color: colors.onPrimary,
      fontSize: 16,
      fontWeight: '900',
      letterSpacing: 0.5,
    },
    eyebrow: {
      color: colors.primaryText,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.6,
      marginTop: 1,
    },
    title: {
      color: colors.text,
      fontSize: 22,
      fontWeight: '800',
      letterSpacing: -0.4,
    },
    closeButton: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    closeText: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: '700',
    },
    updateCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: 14,
      borderRadius: radius.lg,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primaryBorder,
    },
    updateText: {
      flex: 1,
      gap: 2,
    },
    updateTitle: {
      color: colors.primaryText,
      fontSize: 14,
      fontWeight: '800',
    },
    updateHint: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    updateButton: {
      paddingVertical: 9,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.md,
      backgroundColor: colors.primaryStrong,
    },
    updateButtonText: {
      color: colors.onPrimary,
      fontSize: 13,
      fontWeight: '800',
    },
    sectionLabel: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      marginTop: spacing.md,
      paddingHorizontal: 2,
    },
    navGroup: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      ...colors.cardShadow,
    },
    navRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: 13,
      paddingHorizontal: 14,
    },
    navRowActive: {
      backgroundColor: colors.primarySoft,
    },
    navRowPressed: {
      backgroundColor: colors.surfaceAlt,
    },
    navAccent: {
      position: 'absolute',
      left: 0,
      top: 10,
      bottom: 10,
      width: 4,
      borderTopRightRadius: radius.sm,
      borderBottomRightRadius: radius.sm,
      backgroundColor: colors.primary,
    },
    navIcon: {
      width: 40,
      height: 40,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primaryBorder,
    },
    navIconActive: {
      backgroundColor: colors.primaryStrong,
      borderColor: colors.primaryStrong,
    },
    navIconText: {
      color: colors.primaryText,
      fontSize: 17,
      fontWeight: '800',
    },
    navIconTextActive: {
      color: colors.onPrimary,
    },
    navText: {
      flex: 1,
      gap: 2,
    },
    navTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '700',
    },
    navTitleActive: {
      color: colors.primaryText,
      fontWeight: '800',
    },
    navSubtitle: {
      color: colors.textMuted,
      fontSize: 11.5,
      lineHeight: 16,
    },
    navChevron: {
      color: colors.textFaint,
      fontSize: 22,
      fontWeight: '700',
    },
    navChevronActive: {
      color: colors.primary,
    },
    divider: {
      height: 1,
      backgroundColor: colors.border,
      marginLeft: 66,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      gap: spacing.md,
      ...colors.cardShadow,
    },
    cardTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '800',
    },
    cardHint: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 17,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    switchText: {
      flex: 1,
      gap: 2,
    },
    dimmed: {
      opacity: 0.45,
    },
    restStepper: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.lg,
      marginVertical: spacing.sm,
    },
    restStepButton: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primaryBorder,
    },
    restStepDisabled: {
      opacity: 0.4,
    },
    restStepText: {
      color: colors.primaryText,
      fontSize: 22,
      fontWeight: '800',
      marginTop: -2,
    },
    restDuration: {
      minWidth: 84,
      textAlign: 'center',
      color: colors.text,
      fontSize: 26,
      fontWeight: '800',
    },
    restPresets: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    restPreset: {
      flexGrow: 1,
      minWidth: 56,
      paddingVertical: 9,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      alignItems: 'center',
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    options: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    option: {
      flex: 1,
      paddingVertical: 11,
      borderRadius: radius.pill,
      alignItems: 'center',
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    optionActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    optionText: {
      color: colors.textSecondary,
      fontSize: 13,
      fontWeight: '700',
    },
    optionTextActive: {
      color: colors.primaryText,
    },
    footer: {
      color: colors.textFaint,
      fontSize: 11,
      textAlign: 'center',
      marginTop: spacing.md,
      letterSpacing: 0.6,
    },
  });
