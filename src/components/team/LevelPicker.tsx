// src/components/team/LevelPicker.tsx
// Choix d'un niveau : une ligne qui ouvre la liste, avec une phrase concrète par niveau.
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronDown } from 'lucide-react-native';
import { LevelBars } from './LevelBadge';
import { LEVELS, levelLabel } from '@/utils/levels';
import { SkillLevel } from '@/types';
import { theme } from '@/styles/theme';

interface Props {
  label: string;
  value: SkillLevel | null;
  onChange: (value: SkillLevel | null) => void;
  /** Propose aussi de ne pas choisir de niveau, sous ce nom. */
  noneLabel?: string;
  placeholder?: string;
}

export default function LevelPicker({ label, value, onChange, noneLabel, placeholder }: Props) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const choose = (level: SkillLevel | null) => { onChange(level); setOpen(false); };
  const shown = levelLabel(value) || placeholder || noneLabel || 'Choisir';

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={styles.field}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${shown}`}
      >
        {value && <LevelBars level={value} />}
        <Text style={[styles.value, !value && styles.placeholder]}>{shown}</Text>
        <ChevronDown size={20} color={theme.colors.gray[600]} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Fermer la liste" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + theme.spacing.md }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <TouchableOpacity style={styles.close} onPress={() => setOpen(false)} accessibilityRole="button">
                <Text style={styles.closeText}>Fermer</Text>
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.list}>
              {noneLabel && (
                <Option selected={!value} title={noneLabel} onPress={() => choose(null)} />
              )}
              {LEVELS.map((level) => (
                <Option
                  key={level.value}
                  selected={value === level.value}
                  title={level.label}
                  description={level.description}
                  bars={<LevelBars level={level.value} />}
                  onPress={() => choose(level.value)}
                />
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Option({ selected, title, description, bars, onPress }: {
  selected: boolean; title: string; description?: string; bars?: React.ReactNode; onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.option, selected && styles.optionSelected]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={title}
    >
      <View style={styles.optionTitleRow}>
        <Text style={styles.optionTitle}>{title}</Text>
        {bars}
      </View>
      {!!description && <Text style={styles.description}>{description}</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { alignSelf: 'stretch', gap: theme.spacing.sm },
  label: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[700] },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: 48,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[300],
    backgroundColor: theme.colors.white,
  },
  value: { flex: 1, fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[900] },
  placeholder: { fontWeight: theme.fontWeight.regular, color: theme.colors.gray[600] },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: theme.borderRadius.lg,
    borderTopRightRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.white,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
  },
  sheetTitle: { flex: 1, fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  close: { minHeight: 44, justifyContent: 'center' },
  closeText: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.semibold, color: theme.colors.primaryDark },
  list: { padding: theme.spacing.md, gap: theme.spacing.sm },
  option: {
    gap: 2,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  optionSelected: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '15' },
  optionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionTitle: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  description: { fontSize: theme.fontSize.sm, color: theme.colors.gray[700] },
});
