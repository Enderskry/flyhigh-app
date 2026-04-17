// src/screens/tournament/TournamentMatchesScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeft, Trophy } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { matchesService } from '@/services/matches';
import { PoolWithDetails, Standing } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function TournamentMatchesScreen({ route, navigation }: any) {
  const { tournamentId, teamId } = route.params;

  const [phase1Pool, setPhase1Pool] = useState<PoolWithDetails | null>(null);
  const [phase2Pool, setPhase2Pool] = useState<PoolWithDetails | null>(null);
  const [generalStandings, setGeneralStandings] = useState<Standing[]>([]);
  const [phase1Done, setPhase1Done] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  const loadData = async () => {
    try {
      const [p1Pool, done] = await Promise.all([
        matchesService.getTeamPool(tournamentId, teamId, 1),
        matchesService.allMatchesFinished(tournamentId, 1),
      ]);
      setPhase1Pool(p1Pool);
      setPhase1Done(done);

      if (done) {
        const [standings, p2Pool] = await Promise.all([
          matchesService.getGeneralStandings(tournamentId),
          matchesService.getTeamPool(tournamentId, teamId, 2),
        ]);
        setGeneralStandings(standings);
        setPhase2Pool(p2Pool);
      }
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur de chargement', position: 'bottom' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={commonStyles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mes matchs</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
      >
        {/* Phase 1 */}
        {phase1Pool && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Phase 1 — Poule {phase1Pool.pool_name}</Text>

            {phase1Pool.matches
              .filter((m) => m.match_teams?.some((mt) => mt.team_id === teamId))
              .map((match) => {
                const mine = match.match_teams?.find((mt) => mt.team_id === teamId);
                const opponent = match.match_teams?.find((mt) => mt.team_id !== teamId);
                const finished = match.status === 'finished';
                return (
                  <View
                    key={match.id}
                    style={[
                      styles.matchCard,
                      finished && mine?.is_winner && styles.matchWin,
                      finished && mine && !mine.is_winner && styles.matchLoss,
                    ]}
                  >
                    <View style={styles.matchTeamsRow}>
                      <Text style={styles.matchTeamName} numberOfLines={1}>
                        {(mine as any)?.teams?.team_name ?? '—'}
                      </Text>
                      <Text style={styles.matchVs}>vs</Text>
                      <Text style={[styles.matchTeamName, { textAlign: 'right' }]} numberOfLines={1}>
                        {(opponent as any)?.teams?.team_name ?? '—'}
                      </Text>
                    </View>
                    {finished ? (
                      <View style={styles.matchScoreRow}>
                        <Text style={[styles.matchScoreNum, { color: mine?.is_winner ? theme.colors.success : theme.colors.error }]}>
                          {mine?.score_set1 ?? 0}
                        </Text>
                        <Text style={styles.matchScoreSep}>–</Text>
                        <Text style={[styles.matchScoreNum, { color: mine?.is_winner ? theme.colors.error : theme.colors.success }]}>
                          {opponent?.score_set1 ?? 0}
                        </Text>
                        <Text style={[styles.matchOutcome, { color: mine?.is_winner ? theme.colors.success : theme.colors.error }]}>
                          {mine?.is_winner ? '✓ Victoire' : '✗ Défaite'}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.matchPending}>À jouer</Text>
                    )}
                  </View>
                );
              })}

            <Text style={styles.subTitle}>Classement poule</Text>
            <StandingsList standings={phase1Pool.standings} myTeamId={teamId} />
          </View>
        )}

        {/* Classement général (Phase 1 terminée) */}
        {phase1Done && generalStandings.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Trophy size={18} color={theme.colors.warning} />
              <Text style={styles.sectionTitle}>Classement général</Text>
            </View>
            <StandingsList standings={generalStandings} myTeamId={teamId} />
          </View>
        )}

        {/* Phase 2 */}
        {phase2Pool && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Phase 2 — Poule {phase2Pool.pool_name}</Text>

            {phase2Pool.matches
              .filter((m) => m.match_teams?.some((mt) => mt.team_id === teamId))
              .map((match) => {
                const mine = match.match_teams?.find((mt) => mt.team_id === teamId);
                const opponent = match.match_teams?.find((mt) => mt.team_id !== teamId);
                const finished = match.status === 'finished';
                return (
                  <View
                    key={match.id}
                    style={[
                      styles.matchCard,
                      finished && mine?.is_winner && styles.matchWin,
                      finished && mine && !mine.is_winner && styles.matchLoss,
                    ]}
                  >
                    <View style={styles.matchTeamsRow}>
                      <Text style={styles.matchTeamName} numberOfLines={1}>
                        {(mine as any)?.teams?.team_name ?? '—'}
                      </Text>
                      <Text style={styles.matchVs}>vs</Text>
                      <Text style={[styles.matchTeamName, { textAlign: 'right' }]} numberOfLines={1}>
                        {(opponent as any)?.teams?.team_name ?? '—'}
                      </Text>
                    </View>
                    {finished ? (
                      <View style={styles.matchScoreRow}>
                        <Text style={[styles.matchScoreNum, { color: mine?.is_winner ? theme.colors.success : theme.colors.error }]}>
                          {mine?.score_set1 ?? 0}
                        </Text>
                        <Text style={styles.matchScoreSep}>–</Text>
                        <Text style={[styles.matchScoreNum, { color: mine?.is_winner ? theme.colors.error : theme.colors.success }]}>
                          {opponent?.score_set1 ?? 0}
                        </Text>
                        <Text style={[styles.matchOutcome, { color: mine?.is_winner ? theme.colors.success : theme.colors.error }]}>
                          {mine?.is_winner ? '✓ Victoire' : '✗ Défaite'}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.matchPending}>À jouer</Text>
                    )}
                  </View>
                );
              })}

            <Text style={styles.subTitle}>Classement poule</Text>
            <StandingsList standings={phase2Pool.standings} myTeamId={teamId} />
          </View>
        )}

        {!phase1Pool && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Les poules n'ont pas encore été générées</Text>
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function StandingsList({ standings, myTeamId }: { standings: Standing[]; myTeamId: string }) {
  const myRank = standings.find((s) => s.team_id === myTeamId);
  return (
    <>
      {myRank && (
        <View style={styles.myRankBadge}>
          <Text style={styles.myRankText}>
            📍 Tu es <Text style={styles.myRankBold}>{myRank.rank}e sur {standings.length}</Text>
          </Text>
        </View>
      )}
      {standings.map((s) => (
        <View
          key={s.team_id}
          style={[styles.standingRow, s.team_id === myTeamId && styles.standingRowHighlight]}
        >
          <Text style={styles.standingRank}>{s.rank}.</Text>
          <Text style={[styles.standingName, s.team_id === myTeamId && styles.standingNameHighlight]} numberOfLines={1}>{s.team_name}</Text>
          <Text style={styles.standingStats}>{s.wins}V • {s.points_for} pts</Text>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  backBtn: { padding: 4, width: 40 },
  headerTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  section: {
    margin: theme.spacing.lg,
    marginBottom: 0,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  subTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[600],
    marginBottom: theme.spacing.sm,
    marginTop: theme.spacing.md,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  matchCard: {
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    marginBottom: theme.spacing.xs,
  },
  matchWin: { borderColor: theme.colors.success, backgroundColor: '#f0fdf4' },
  matchLoss: { borderColor: theme.colors.error, backgroundColor: '#fef2f2' },
  matchTeamsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  matchTeamName: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  matchVs: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.gray[400],
    fontWeight: theme.fontWeight.medium,
  },
  matchScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.xs,
    gap: theme.spacing.sm,
  },
  matchScoreNum: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
  },
  matchScoreSep: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[400],
  },
  matchOutcome: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    marginLeft: theme.spacing.xs,
  },
  matchPending: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginTop: theme.spacing.xs,
    textAlign: 'center',
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.xs,
    gap: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
  },
  standingRowHighlight: { backgroundColor: '#ede9fe' },
  standingNameHighlight: { fontWeight: theme.fontWeight.bold, color: theme.colors.primary },
  myRankBadge: {
    backgroundColor: theme.colors.primary + '15',
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    alignSelf: 'flex-start',
  },
  myRankText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
  },
  myRankBold: {
    fontWeight: theme.fontWeight.bold,
  },
  standingRank: {
    width: 24,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  standingName: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[800],
  },
  standingStats: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },
  empty: {
    margin: theme.spacing.lg,
    padding: theme.spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[500],
    textAlign: 'center',
  },
});
