import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { radius, spacing } from '../constants/app-theme';
import { formatDateLong } from '../utils/format';
import { useStyles } from './theme-provider';

/**
 * Aviso obligatorio de un entrenamiento que quedó sin terminar en un día
 * anterior. No se puede cerrar tocando afuera ni con el botón atrás: hay que
 * elegir "Cargar ahora" o "Descartar".
 */
export default function PendingDraftModal({ draft, busy = false, onLoad, onDiscard }) {
  const { styles } = useStyles(createStyles);

  return (
    <Modal
      visible={Boolean(draft)}
      transparent
      animationType="fade"
      onRequestClose={() => {}}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <Text style={styles.badgeGlyph}>↺</Text>
          </View>

          <Text style={styles.title}>Quedó un entrenamiento pendiente</Text>

          {draft ? (
            <>
              <Text style={styles.message}>
                Dejaste sin terminar la carga de {draft.routineName} del{' '}
                {formatDateLong(draft.sessionDate)}.
              </Text>
              <Text style={styles.detail}>
                {draft.filledSets}{' '}
                {draft.filledSets === 1 ? 'serie cargada' : 'series cargadas'}.
                Elegí qué hacer para seguir con el día de hoy.
              </Text>
            </>
          ) : null}

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.button, styles.discardButton, busy && styles.busy]}
              onPress={onDiscard}
              disabled={busy}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Descartar el entrenamiento pendiente"
            >
              <Text style={styles.discardText}>Descartar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.loadButton, busy && styles.busy]}
              onPress={onLoad}
              disabled={busy}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Cargar ahora el entrenamiento pendiente"
            >
              <Text style={styles.loadText}>Cargar ahora</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
      backgroundColor: colors.overlay,
    },
    card: {
      width: '100%',
      maxWidth: 400,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: 20,
      gap: spacing.md,
      alignItems: 'center',
      ...colors.cardShadow,
    },
    badge: {
      width: 48,
      height: 48,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primaryBorder,
    },
    badgeGlyph: {
      color: colors.primaryText,
      fontSize: 22,
      fontWeight: '800',
    },
    title: {
      color: colors.text,
      fontSize: 19,
      fontWeight: '800',
      textAlign: 'center',
    },
    message: {
      color: colors.textSecondary,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
    detail: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 17,
      textAlign: 'center',
    },
    actions: {
      flexDirection: 'row',
      gap: 10,
      alignSelf: 'stretch',
      marginTop: spacing.xs,
    },
    button: {
      flex: 1,
      paddingVertical: 13,
      borderRadius: radius.md,
      alignItems: 'center',
    },
    discardButton: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
    },
    loadButton: {
      backgroundColor: colors.primaryStrong,
    },
    busy: {
      opacity: 0.55,
    },
    discardText: {
      color: colors.danger,
      fontWeight: '800',
      fontSize: 14,
    },
    loadText: {
      color: colors.onPrimary,
      fontWeight: '800',
      fontSize: 14,
    },
  });
