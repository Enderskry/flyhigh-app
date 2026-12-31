// src/components/team/LevelBadge.tsx
// Blason du rang, de Bronze à Élite. L'emblème change aussi, pour ne pas dépendre de la couleur.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { levelLabel, levelRank } from '@/utils/levels';
import { SkillLevel } from '@/types';
import { theme } from '@/styles/theme';

const chevron = (y: number) => `M14 ${y} L24 ${y - 7} L34 ${y} V${y + 5} L24 ${y - 2} L14 ${y + 5} Z`;
const STAR = 'M24 12 L27.1 19.7 L35.4 20.3 L29 25.6 L31.1 33.7 L24 29.2 L16.9 33.7 L19 25.6 L12.6 20.3 L20.9 19.7 Z';
const GEM = 'M17 14 H31 L36 21 L24 35 L12 21 Z';
const CROWN = 'M12 16 L18.5 21.5 L24 12 L29.5 21.5 L36 16 L33.5 29 H14.5 Z M14.5 31 H33.5 V34 H14.5 Z';

const EMBLEMS: Record<SkillLevel, { light: string; dark: string; mark: string; emblem: string }> = {
  beginner: { light: '#cd8a55', dark: '#a5622f', mark: '#ffffff', emblem: chevron(25) },
  casual: { light: '#aab4bf', dark: '#7d8996', mark: '#ffffff', emblem: chevron(21) + chevron(30) },
  intermediate: { light: '#efb92f', dark: '#c98c0c', mark: '#ffffff', emblem: chevron(18) + chevron(26) + chevron(34) },
  confirmed: { light: '#45b8a9', dark: '#23877a', mark: '#ffffff', emblem: STAR },
  advanced: { light: '#58a6f0', dark: '#2a6fce', mark: '#ffffff', emblem: GEM },
  expert: { light: '#ad6be8', dark: '#7430b8', mark: '#ffffff', emblem: CROWN },
  elite: { light: '#3d3757', dark: '#1b1730', mark: '#f7c948', emblem: CROWN },
};

export function LevelEmblem({ level, size = 20 }: { level: SkillLevel; size?: number }) {
  const { light, dark, mark, emblem } = EMBLEMS[level];
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path d="M24 2 L6 8 V25 C6 35 13 42 24 46 Z" fill={light} />
      <Path d="M24 2 L42 8 V25 C42 35 35 42 24 46 Z" fill={dark} />
      {level === 'elite' && (
        <Path d="M24 2 L42 8 V25 C42 35 35 42 24 46 C13 42 6 35 6 25 V8 Z" fill="none" stroke={mark} strokeWidth={2.5} />
      )}
      <Path d={emblem} fill={mark} />
    </Svg>
  );
}

export default function LevelBadge({ level }: { level?: string | null }) {
  if (!levelRank(level)) return null;
  return (
    <View style={styles.badge}>
      <LevelEmblem level={level as SkillLevel} />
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
    paddingLeft: 4,
    paddingRight: theme.spacing.sm,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.gray[100],
  },
  label: { fontSize: theme.fontSize.xs, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
});
