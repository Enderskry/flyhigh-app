// src/components/team/LevelBadge.tsx
// Niveau en six barres montantes, avec son nom.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LEVELS, levelLabel, levelRank } from '@/utils/levels';
import { theme } from '@/styles/theme';

export function LevelBars({ level }: { level?: string | null }) {
  const rank = levelRank(level);
  return (
    <View style={styles.bars}>
      {LEVELS.map(({ value }, i) => (
        <View key={value} style={[styles.bar, { height: 5 + i * 2 }, i < rank && styles.barOn]} />
      ))}
    </View>
  );
}

export default function LevelBadge({ level, prefix }: { level?: string | null; prefix?: string }) {
  if (!levelRank(level)) return null;
  return (
    <View style={styles.badge}>
      {!!prefix && <Text style={styles.prefix}>{prefix}</Text>}
      <LevelBars level={level} />
      <Text style={styles.label}>{levelLabel(level)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.primary + '15',
  },
  prefix: { fontSize: theme.fontSize.xs, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  label: { fontSize: theme.fontSize.xs, fontWeight: theme.fontWeight.semibold, color: theme.colors.primaryDark },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { width: 3, borderRadius: 1, backgroundColor: theme.colors.gray[300] },
  barOn: { backgroundColor: theme.colors.primaryDark },
});
