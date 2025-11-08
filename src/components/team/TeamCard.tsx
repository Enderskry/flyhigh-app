// src/components/team/TeamCard.tsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Users, Trophy, Award } from 'lucide-react-native';
import { Team } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

interface TeamCardProps {
  team: Team;
  onPress: () => void;
}

export default function TeamCard({ team, onPress }: TeamCardProps) {
  const getLevelColor = (level?: string) => {
    switch (level) {
      case 'beginner': return theme.colors.success;
      case 'intermediate': return theme.colors.warning;
      case 'advanced': return theme.colors.error;
      default: return theme.colors.gray[400];
    }
  };

  const getLevelLabel = (level?: string) => {
    switch (level) {
      case 'beginner': return 'Débutant';
      case 'intermediate': return 'Intermédiaire';
      case 'advanced': return 'Avancé';
      default: return 'Non défini';
    }
  };

  return (
    <TouchableOpacity 
      style={[styles.card, commonStyles.shadowMd]} 
      onPress={onPress}
      activeOpacity={0.7}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>
            {team.team_name.charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.headerInfo}>
          <Text style={styles.teamName}>{team.team_name}</Text>
          <View style={[styles.levelBadge, { backgroundColor: getLevelColor(team.team_level) }]}>
            <Text style={styles.levelText}>{getLevelLabel(team.team_level)}</Text>
          </View>
        </View>
      </View>

      {/* Stats */}
      <View style={styles.stats}>
        <View style={styles.statItem}>
          <Users size={16} color={theme.colors.gray[600]} />
          <Text style={styles.statText}>
            {team.team_members?.length || 1} joueurs
          </Text>
        </View>
        <View style={styles.statItem}>
          <Trophy size={16} color={theme.colors.gray[600]} />
          <Text style={styles.statText}>
            {team.tournaments_played} tournois
          </Text>
        </View>
        <View style={styles.statItem}>
          <Award size={16} color={theme.colors.gray[600]} />
          <Text style={styles.statText}>
            {team.tournaments_won} victoires
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  avatarContainer: {
    width: 56,
    height: 56,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: theme.spacing.md,
  },
  avatarText: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
  headerInfo: {
    flex: 1,
  },
  teamName: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.xs,
  },
  levelBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs / 2,
    borderRadius: theme.borderRadius.sm,
  },
  levelText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.white,
  },
  stats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  statText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },
});