// src/components/team/LevelSelector.tsx
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { TeamLevel } from '@/types';
import { theme } from '@/styles/theme';

interface LevelSelectorProps {
  selectedLevel: TeamLevel;
  onSelect: (level: TeamLevel) => void;
}

const LEVELS = [
  { value: 'beginner' as TeamLevel, label: 'Débutant', emoji: '🟢' },
  { value: 'intermediate' as TeamLevel, label: 'Intermédiaire', emoji: '🟡' },
  { value: 'advanced' as TeamLevel, label: 'Avancé', emoji: '🔴' },
];

export default function LevelSelector({ selectedLevel, onSelect }: LevelSelectorProps) {
  return (
    <View style={styles.container}>
      {LEVELS.map((level) => (
        <TouchableOpacity
          key={level.value}
          style={[
            styles.levelButton,
            selectedLevel === level.value && styles.levelButtonActive,
          ]}
          onPress={() => onSelect(level.value)}
          activeOpacity={0.7}
        >
          <Text style={styles.emoji}>{level.emoji}</Text>
          <Text
            style={[
              styles.levelText,
              selectedLevel === level.value && styles.levelTextActive,
            ]}
          >
            {level.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: theme.spacing.sm,
  },
  levelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 2,
    borderColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  levelButtonActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary + '10', // 10% opacity
  },
  emoji: {
    fontSize: 24,
    marginRight: theme.spacing.md,
  },
  levelText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.gray[700],
  },
  levelTextActive: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
});