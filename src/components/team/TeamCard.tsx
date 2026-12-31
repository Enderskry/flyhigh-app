// src/components/team/TeamCard.tsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Users, Trophy, Award } from 'lucide-react-native';
import LevelBadge from './LevelBadge';
import { Team } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

interface TeamCardProps {
  team: Team;
  onPress: () => void;
}

export default function TeamCard({ team, onPress }: TeamCardProps) {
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
          <LevelBadge level={team.team_level} />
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