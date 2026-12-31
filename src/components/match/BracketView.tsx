// src/components/match/BracketView.tsx
import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { BracketName, MatchWithTeams } from '@/types';
import { getBracketRounds, MATCH_TYPE_LABELS } from '@/services/bracket';
import { getSets } from '@/services/scoring';
import { theme } from '@/styles/theme';

interface Props {
  matches: MatchWithTeams[];
  bracket: BracketName;
  /** Équipe à mettre en avant */
  teamId?: string;
  onMatchPress?: (match: MatchWithTeams) => void;
}

/** Tableau à faire défiler de gauche à droite, du premier tour à la finale. */
export default function BracketView({ matches, bracket, teamId, onMatchPress }: Props) {
  const { rounds, thirdPlace } = getBracketRounds(matches, bracket);
  if (rounds.length === 0) return null;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{bracket === 'main' ? 'Tableau final' : 'Consolante'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {rounds.map(({ type, slots }) => (
          <View key={type} style={styles.round}>
            <Text style={styles.roundTitle}>{MATCH_TYPE_LABELS[type]}</Text>
            <View style={styles.slots}>
              {slots.map((match, position) => match
                ? <BracketMatch key={match.id} match={match} teamId={teamId} onPress={onMatchPress} />
                : (
                  <View key={`exempt-${position}`} style={[styles.match, styles.exempt]}>
                    <Text style={styles.pending}>Équipe exemptée</Text>
                  </View>
                ))}
            </View>
          </View>
        ))}
      </ScrollView>
      {thirdPlace && (
        <View style={styles.thirdPlace}>
          <Text style={styles.roundTitle}>{MATCH_TYPE_LABELS.third_place}</Text>
          <BracketMatch match={thirdPlace} teamId={teamId} onPress={onMatchPress} />
        </View>
      )}
    </View>
  );
}

function BracketMatch({ match, teamId, onPress }: {
  match: MatchWithTeams;
  teamId?: string;
  onPress?: (match: MatchWithTeams) => void;
}) {
  const teamA = match.match_teams.find((mt) => mt.side === 'team_a');
  const teamB = match.match_teams.find((mt) => mt.side === 'team_b');
  const sets = getSets(teamA, teamB);
  const playable = !!teamA && !!teamB;

  return (
    <TouchableOpacity
      style={[styles.match, match.match_teams.some((mt) => mt.team_id === teamId) && styles.matchMine]}
      onPress={() => onPress?.(match)}
      disabled={!onPress || !playable}
    >
      {[teamA, teamB].map((team, side) => (
        <View key={side} style={styles.teamRow}>
          <Text
            style={[
              styles.teamName,
              !team && styles.pending,
              team?.is_winner && styles.winner,
              !!team && team.team_id === teamId && styles.mine,
            ]}
            numberOfLines={1}
          >
            {team?.teams?.team_name ?? 'À déterminer'}
          </Text>
          {sets.map((set, i) => (
            <Text key={i} style={[styles.score, set[side] > set[1 - side] && styles.winner]}>{set[side]}</Text>
          ))}
        </View>
      ))}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: theme.spacing.lg },
  title: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.sm,
  },
  round: { width: 208, marginLeft: theme.spacing.lg },
  roundTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[600],
    marginBottom: theme.spacing.sm,
  },
  // Chaque match se place entre les deux matchs qui y mènent
  slots: { flex: 1, justifyContent: 'space-around', gap: theme.spacing.sm },
  match: {
    minHeight: 72,
    justifyContent: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  matchMine: { borderColor: theme.colors.primary, borderWidth: 2 },
  exempt: { borderStyle: 'dashed', alignItems: 'center' },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  teamName: { flex: 1, fontSize: theme.fontSize.sm, color: theme.colors.gray[700] },
  pending: { fontSize: theme.fontSize.sm, color: theme.colors.gray[500] },
  mine: { color: theme.colors.primaryDark },
  winner: { fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  score: {
    minWidth: 20,
    textAlign: 'right',
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    fontVariant: ['tabular-nums'],
  },
  thirdPlace: { width: 208, marginLeft: theme.spacing.lg, marginTop: theme.spacing.lg },
});
