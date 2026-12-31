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
import { supabase } from '@/services/supabase';
import { matchesService } from '@/services/matches';
import { getMatchLabel } from '@/services/bracket';
import { getSets } from '@/services/scoring';
import { compareSchedule, describeSlot } from '@/services/schedule';
import { describeLive } from '@/services/referee';
import { refereeStorage } from '@/utils/refereeStorage';
import { useAuthStore } from '@/stores/authStore';
import { applyLive, useMatchesRealtime } from '@/hooks/useMatchesRealtime';
import BracketView from '@/components/match/BracketView';
import { MatchWithTeams, PoolWithDetails, SetScore, Standing } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function TournamentMatchesScreen({ route, navigation }: any) {
  const { tournamentId, teamId } = route.params;
  const userId = useAuthStore((state) => state.user?.id);

  const [phase1Pools, setPhase1Pools] = useState<PoolWithDetails[]>([]);
  const [phase2Pools, setPhase2Pools] = useState<PoolWithDetails[]>([]);
  const [bracketMatches, setBracketMatches] = useState<MatchWithTeams[]>([]);
  const [refereeScoring, setRefereeScoring] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [p1, p2, bracket, { data: tournament }] = await Promise.all([
        matchesService.getPoolsWithDetails(tournamentId, 1),
        matchesService.getPoolsWithDetails(tournamentId, 2),
        matchesService.getBracketMatches(tournamentId),
        supabase.from('tournaments').select('*').eq('id', tournamentId).single(),
      ]);
      setPhase1Pools(p1);
      setPhase2Pools(p2);
      setBracketMatches(bracket);
      setRefereeScoring(!!tournament?.schedule_settings?.referee_scoring);
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur de chargement', position: 'bottom' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tournamentId]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));
  useMatchesRealtime(tournamentId, loadData, (live) => {
    const update = (pools: PoolWithDetails[]) => pools.map((p) => ({ ...p, matches: applyLive(p.matches, live) }));
    setPhase1Pools(update);
    setPhase2Pools(update);
    setBracketMatches((current) => applyLive(current, live));
  });

  const handOver = async (matchId: string) => {
    try {
      const unsent = await refereeStorage.get(matchId);
      if (unsent) await matchesService.sendLiveScore(matchId, unsent);
      await matchesService.releaseRefereeing(matchId);
      await refereeStorage.clear(matchId);
      Toast.show({ type: 'success', text1: 'Un coéquipier peut prendre la suite', position: 'bottom' });
      loadData();
    } catch (err: any) {
      Toast.show({ type: 'error', text1: "L'arbitrage n'a pas pu être laissé", text2: err?.message, position: 'bottom' });
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  const takenByOther = (match: MatchWithTeams) => !!match.referee_user_id && match.referee_user_id !== userId;
  const isMine = (match: MatchWithTeams) => match.match_teams.some((mt) => mt.team_id === teamId);
  const findMyPool = (pools: PoolWithDetails[]) => pools.find((p) => p.teams.some((t) => t.id === teamId));
  const myPhase1Pool = findMyPool(phase1Pools);
  const myPhase2Pool = findMyPool(phase2Pools);
  const phase1Done = phase1Pools.length > 0
    && phase1Pools.every((p) => p.matches.length > 0 && p.matches.every((m) => m.status === 'finished'));
  const allPools = [...phase1Pools, ...phase2Pools];
  const toPlay = [...allPools.flatMap((p) => p.matches), ...bracketMatches]
    .filter((m) => m.status !== 'finished')
    .sort(compareSchedule);
  // Sans planning, seul l'ordre du tableau est sûr
  const nextMatch = toPlay.find((m) => isMine(m) && (m.scheduled_time || m.bracket));
  const refereeing = toPlay.filter((m) => m.referee_team_id === teamId);
  const teamNames = Object.fromEntries(allPools.flatMap((p) => p.teams.map((t) => [t.id, t.team_name])));

  return (
    <SafeAreaView style={commonStyles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel="Retour">
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mes matchs</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
      >
        {nextMatch && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Prochain match</Text>
            <Text style={styles.nextLabel}>{getMatchLabel(nextMatch)}</Text>
            <MatchCard match={nextMatch} teamId={teamId} />
          </View>
        )}

        {refereeing.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Ton équipe arbitre</Text>
            {refereeing.map((match) => {
              const names = (['team_a', 'team_b'] as const).map((side) =>
                teamNames[match.match_teams.find((mt) => mt.side === side)?.team_id ?? ''] ?? 'À déterminer');
              return (
                <View key={match.id} style={styles.matchCard}>
                  <Text style={styles.slot}>{describeSlot(match)}</Text>
                  <Text style={styles.refereeTeams}>{names.join(' – ')}</Text>
                  {match.status === 'ongoing' && (
                    <Text style={styles.live}>En direct : {describeLive(match.live_sets)}</Text>
                  )}
                  {takenByOther(match) && (
                    <Text style={styles.refereeTaken}>Un coéquipier arbitre déjà ce match</Text>
                  )}
                  {refereeScoring && match.match_teams.length === 2 && !takenByOther(match) && (
                    <TouchableOpacity
                      style={styles.refereeBtn}
                      onPress={() => navigation.navigate('Referee', { matchId: match.id })}
                    >
                      <Text style={styles.refereeBtnText}>
                        {match.status === 'ongoing' ? "Reprendre l'arbitrage" : 'Commencer à arbitrer'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {!!userId && match.referee_user_id === userId && (
                    <TouchableOpacity style={styles.handOverBtn} onPress={() => handOver(match.id)}>
                      <Text style={styles.handOverText}>Laisser la main à un coéquipier</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* Tableau final */}
        <BracketView matches={bracketMatches} bracket="main" teamId={teamId} />
        <BracketView matches={bracketMatches} bracket="consolation" teamId={teamId} />

        {/* Poules de reclassement */}
        {myPhase2Pool && (
          <PoolBlock title={`Reclassement, poule ${myPhase2Pool.pool_name}`} pool={myPhase2Pool} teamId={teamId} />
        )}

        {myPhase1Pool && (
          <PoolBlock title={`Poule ${myPhase1Pool.pool_name}`} pool={myPhase1Pool} teamId={teamId} />
        )}

        {phase1Done && (
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Trophy size={18} color={theme.colors.warning} />
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Classement après les poules</Text>
            </View>
            <StandingsList standings={matchesService.rankAcrossPools(phase1Pools)} myTeamId={teamId} />
          </View>
        )}

        {phase1Pools.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Les poules n'ont pas encore été créées</Text>
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function PoolBlock({ title, pool, teamId }: { title: string; pool: PoolWithDetails; teamId: string }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {pool.matches
        .filter((m) => m.match_teams.some((mt) => mt.team_id === teamId))
        .sort(compareSchedule)
        .map((match) => <MatchCard key={match.id} match={match} teamId={teamId} />)}
      <Text style={styles.subTitle}>Classement de la poule</Text>
      <StandingsList standings={pool.standings} myTeamId={teamId} />
    </View>
  );
}

function MatchCard({ match, teamId }: { match: MatchWithTeams; teamId: string }) {
  const mine = match.match_teams.find((mt) => mt.team_id === teamId);
  const opponent = match.match_teams.find((mt) => mt.team_id !== teamId);
  const finished = match.status === 'finished';
  const won = !!mine?.is_winner;
  const slot = describeSlot(match);
  const outcomeColor = won ? '#2e7d32' : '#c62828';

  return (
    <View style={[styles.matchCard, finished && (won ? styles.matchWin : styles.matchLoss)]}>
      <View style={styles.matchTeamsRow}>
        <Text style={styles.matchTeamName} numberOfLines={1}>{mine?.teams?.team_name ?? '—'}</Text>
        <Text style={styles.matchVs}>vs</Text>
        <Text style={[styles.matchTeamName, { textAlign: 'right' }]} numberOfLines={1}>
          {opponent?.teams?.team_name ?? 'À déterminer'}
        </Text>
      </View>
      {finished ? (
        <View style={styles.matchScoreRow}>
          {getSets(mine, opponent).map(([own, other], i) => (
            <Text key={i} style={styles.matchScoreNum}>{own}–{other}</Text>
          ))}
          <Text style={[styles.matchOutcome, { color: outcomeColor }]}>{won ? 'Victoire' : 'Défaite'}</Text>
        </View>
      ) : match.status === 'ongoing' ? (
        <Text style={[styles.live, styles.slotCentered]}>
          En direct : {describeLive(mine?.side === 'team_b'
            ? match.live_sets?.map(([a, b]): SetScore => [b, a])
            : match.live_sets)}
        </Text>
      ) : (
        <Text style={slot ? [styles.slot, styles.slotCentered] : styles.matchPending}>{slot ?? 'À jouer'}</Text>
      )}
    </View>
  );
}

function StandingsList({ standings, myTeamId }: { standings: Standing[]; myTeamId: string }) {
  const myRank = standings.find((s) => s.team_id === myTeamId);
  return (
    <>
      {myRank && (
        <View style={styles.myRankBadge}>
          <Text style={styles.myRankText}>
            📍 Tu es <Text style={styles.myRankBold}>{myRank.rank === 1 ? '1er' : `${myRank.rank}e`} sur {standings.length}</Text>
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
  matchOutcome: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    marginLeft: theme.spacing.xs,
  },
  nextLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    marginBottom: theme.spacing.sm,
  },
  slot: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.primaryDark },
  slotCentered: { textAlign: 'center', marginTop: theme.spacing.xs },
  live: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: '#c62828' },
  refereeBtn: {
    minHeight: 48,
    marginTop: theme.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primaryDark,
  },
  refereeTaken: { marginTop: theme.spacing.sm, fontSize: theme.fontSize.sm, color: theme.colors.gray[700] },
  handOverBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  handOverText: { color: theme.colors.primaryDark, fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold },
  refereeBtnText: { color: theme.colors.white, fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold },
  refereeTeams: { fontSize: theme.fontSize.sm, color: theme.colors.gray[800] },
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
