// src/screens/club/ClubMatchManagementScreen.tsx
import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, TextInput, Dimensions,
} from 'react-native';

const SCREEN_WIDTH = Dimensions.get('window').width;
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeft, Play, Plus, Trophy } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { supabase } from '@/services/supabase';
import { matchesService } from '@/services/matches';
import { PoolWithDetails, MatchWithTeams } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import ScoreEntryModal from '@/components/match/ScoreEntryModal';

export default function ClubMatchManagementScreen({ route, navigation }: any) {
  const { tournamentId } = route.params;

  const [activePhase, setActivePhase] = useState<1 | 2>(1);
  const [phase1Pools, setPhase1Pools] = useState<PoolWithDetails[]>([]);
  const [phase2Pools, setPhase2Pools] = useState<PoolWithDetails[]>([]);
  const [registeredTeamIds, setRegisteredTeamIds] = useState<string[]>([]);
  const [numPools, setNumPools] = useState('3');
  const [loading, setLoading] = useState(true);
  const [phase1Done, setPhase1Done] = useState(false);
  const [phase2Done, setPhase2Done] = useState(false);
  const [phase2Exists, setPhase2Exists] = useState(false);
  const [isFinalized, setIsFinalized] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<MatchWithTeams | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: regs } = await supabase
        .from('registrations')
        .select('team_id')
        .eq('tournament_id', tournamentId)
        .eq('is_confirmed', true);

      setRegisteredTeamIds(regs?.map((r: any) => r.team_id) ?? []);

      const [p1, p2] = await Promise.all([
        matchesService.getPoolsWithDetails(tournamentId, 1),
        matchesService.getPoolsWithDetails(tournamentId, 2),
      ]);

      setPhase1Pools(p1);
      setPhase2Pools(p2);
      setPhase2Exists(p2.length > 0);

      if (p1.length > 0) {
        const done = await matchesService.allMatchesFinished(tournamentId, 1);
        setPhase1Done(done);
      }
      if (p2.length > 0) {
        const done2 = await matchesService.allMatchesFinished(tournamentId, 2);
        setPhase2Done(done2);
      }

      const { data: tournament } = await supabase
        .from('tournaments')
        .select('status')
        .eq('id', tournamentId)
        .single();
      setIsFinalized(tournament?.status === 'finished');
    } catch (err) {
      console.error('[loadData] error:', err);
      Toast.show({ type: 'error', text1: 'Erreur de chargement', position: 'bottom' });
    } finally {
      setLoading(false);
    }
  };

  const isValidPoolCount = (n: number): boolean => {
    const maxPools = Math.floor(registeredTeamIds.length / 2);
    if (n >= 1 && n <= maxPools) return true;
    Toast.show({
      type: 'error',
      text1: 'Nombre de poules invalide',
      text2: maxPools < 1
        ? 'Il faut au moins 2 équipes inscrites'
        : `Entre 1 et ${maxPools} (2 équipes minimum par poule)`,
      position: 'bottom',
    });
    return false;
  };

  const handleGeneratePhase1 = async () => {
    const n = parseInt(numPools, 10);
    if (!isValidPoolCount(n)) return;
    setLoading(true);
    try {
      const pools = await matchesService.generatePools(tournamentId, 1, registeredTeamIds, n);
      for (const pool of pools) {
        await matchesService.generateMatches(pool.id, pool.score_format, pool.tournament_id);
      }
      Toast.show({ type: 'success', text1: 'Poules Phase 1 générées', position: 'bottom' });
    } catch (err) {
      console.error('[handleGeneratePhase1] error:', err);
      Toast.show({ type: 'error', text1: 'Erreur lors de la génération', position: 'bottom' });
    } finally {
      await loadData();
    }
  };

  const handleGeneratePhase2 = async () => {
    const n = parseInt(numPools, 10);
    if (!isValidPoolCount(n)) return;
    Alert.alert(
      'Générer Phase 2',
      `Créer ${n} poules de reclassement ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Générer',
          onPress: async () => {
            try {
              await matchesService.generatePhase2(tournamentId, n);
              setActivePhase(2);
              await silentRefreshPools();
              Toast.show({ type: 'success', text1: 'Phase 2 générée !', position: 'bottom' });
            } catch (err) {
              console.error('[handleGeneratePhase2] error:', err);
              Toast.show({ type: 'error', text1: 'Erreur génération Phase 2', position: 'bottom' });
            }
          },
        },
      ]
    );
  };

  const handleMatchPress = (match: MatchWithTeams) => {
    if (isFinalized) {
      Toast.show({
        type: 'info',
        text1: 'Tournoi finalisé',
        text2: 'Les scores ne sont plus modifiables',
        position: 'bottom',
      });
      return;
    }
    setSelectedMatch(match);
    setModalVisible(true);
  };

  const silentRefreshPools = async () => {
    try {
      const [p1, p2] = await Promise.all([
        matchesService.getPoolsWithDetails(tournamentId, 1),
        matchesService.getPoolsWithDetails(tournamentId, 2),
      ]);
      setPhase1Pools(p1);
      setPhase2Pools(p2);
      setPhase2Exists(p2.length > 0);
      if (p1.length > 0) {
        const done = await matchesService.allMatchesFinished(tournamentId, 1);
        setPhase1Done(done);
      }
      if (p2.length > 0) {
        const done2 = await matchesService.allMatchesFinished(tournamentId, 2);
        setPhase2Done(done2);
      }
    } catch {}
  };

  const handleFinalizeTournament = async () => {
    Alert.alert(
      'Finaliser le tournoi',
      'Cette action est irréversible. Les classements finaux seront calculés et les statistiques des équipes mises à jour.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Finaliser',
          style: 'destructive',
          onPress: async () => {
            setFinalizing(true);
            try {
              await matchesService.finalizeTournament(tournamentId);
              setIsFinalized(true);
              Toast.show({ type: 'success', text1: 'Tournoi finalisé !', text2: 'Les classements ont été enregistrés.', position: 'bottom' });
            } catch (err: any) {
              Toast.show({ type: 'error', text1: 'Erreur', text2: err.message, position: 'bottom' });
            } finally {
              setFinalizing(false);
            }
          },
        },
      ]
    );
  };

  const handleSaveScore = async (
    matchId: string, teamAId: string, scoreA: number,
    teamBId: string, scoreB: number
  ) => {
    try {
      await matchesService.saveScore(matchId, teamAId, scoreA, teamBId, scoreB);
      await silentRefreshPools();
      Toast.show({ type: 'success', text1: 'Score enregistré', position: 'bottom' });
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur enregistrement', position: 'bottom' });
    }
  };

    const pagerRef = useRef<ScrollView>(null);

  const goToPhase = (phase: 1 | 2) => {
    setActivePhase(phase);
    pagerRef.current?.scrollTo({ x: (phase - 1) * SCREEN_WIDTH, animated: true });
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
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Gestion des matchs</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Onglets Phase 1 / Phase 2 */}
      <View style={styles.tabs}>
        {([1, 2] as const).map((phase) => (
          <TouchableOpacity
            key={phase}
            style={[styles.tab, activePhase === phase && styles.tabActive]}
            onPress={() => goToPhase(phase)}
          >
            <Text style={[styles.tabText, activePhase === phase && styles.tabTextActive]}>
              Phase {phase}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Pager horizontal */}
      <ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => {
          const page = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
          setActivePhase(page === 0 ? 1 : 2);
        }}
        style={{ flex: 1 }}
      >
        {/* Page Phase 1 */}
        <ScrollView style={{ width: SCREEN_WIDTH }} showsVerticalScrollIndicator={false}>
          {phase1Pools.length === 0 && (
            <View style={styles.generateSection}>
              <Trophy size={40} color={theme.colors.primary} />
              <Text style={styles.generateTitle}>{registeredTeamIds.length} équipes inscrites</Text>
              <View style={styles.numPoolsRow}>
                <Text style={styles.numPoolsLabel}>Nombre de poules :</Text>
                <TextInput
                  style={styles.numPoolsInput}
                  value={numPools}
                  onChangeText={setNumPools}
                  keyboardType="number-pad"
                  maxLength={2}
                />
              </View>
              <TouchableOpacity style={styles.generateBtn} onPress={handleGeneratePhase1}>
                <Plus size={20} color={theme.colors.white} />
                <Text style={styles.generateBtnText}>Générer les poules</Text>
              </TouchableOpacity>
            </View>
          )}
          {phase1Done && !phase2Exists && phase1Pools.length > 0 && (
            <TouchableOpacity style={styles.phase2Banner} onPress={() => goToPhase(2)}>
              <Play size={20} color={theme.colors.white} />
              <Text style={styles.phase2BannerText}>Phase 1 terminée — Générer Phase 2 →</Text>
            </TouchableOpacity>
          )}
          {phase1Pools.map((pool) => (
            <PoolSection key={pool.id} pool={pool} onMatchPress={handleMatchPress} />
          ))}
          <View style={{ height: 100 }} />
        </ScrollView>

        {/* Page Phase 2 */}
        <ScrollView style={{ width: SCREEN_WIDTH }} showsVerticalScrollIndicator={false}>
          {phase2Pools.length === 0 && (
            <View style={styles.generateSection}>
              <Trophy size={40} color={theme.colors.primary} />
              <Text style={styles.generateTitle}>Générer le reclassement</Text>
              <View style={styles.numPoolsRow}>
                <Text style={styles.numPoolsLabel}>Nombre de poules :</Text>
                <TextInput
                  style={styles.numPoolsInput}
                  value={numPools}
                  onChangeText={setNumPools}
                  keyboardType="number-pad"
                  maxLength={2}
                />
              </View>
              <TouchableOpacity
                style={[styles.generateBtn, !phase1Done && styles.generateBtnDisabled]}
                onPress={handleGeneratePhase2}
                disabled={!phase1Done}
              >
                <Plus size={20} color={theme.colors.white} />
                <Text style={styles.generateBtnText}>Générer Phase 2</Text>
              </TouchableOpacity>
              {!phase1Done && (
                <Text style={styles.warningText}>
                  Tous les matchs Phase 1 doivent être terminés
                </Text>
              )}
            </View>
          )}
          {phase2Pools.map((pool) => (
            <PoolSection key={pool.id} pool={pool} onMatchPress={handleMatchPress} />
          ))}
          <View style={{ height: 100 }} />
        </ScrollView>
      </ScrollView>

      {/* Bouton Finaliser le tournoi */}
      {!isFinalized && (phase2Done || (phase1Done && !phase2Exists && phase1Pools.length > 0)) && (
        <View style={styles.finalizeBar}>
          <TouchableOpacity
            style={[styles.finalizeBtn, finalizing && styles.finalizeBtnDisabled]}
            onPress={handleFinalizeTournament}
            disabled={finalizing}
          >
            {finalizing
              ? <ActivityIndicator size="small" color={theme.colors.white} />
              : <Text style={styles.finalizeBtnText}>🏆 Finaliser le tournoi</Text>
            }
          </TouchableOpacity>
        </View>
      )}
      {isFinalized && (
        <View style={styles.finalizeBar}>
          <Text style={styles.finalizedText}>✅ Tournoi finalisé</Text>
        </View>
      )}

      <ScoreEntryModal
        visible={modalVisible}
        match={selectedMatch}
        onClose={() => setModalVisible(false)}
        onSave={handleSaveScore}
      />
    </SafeAreaView>
  );
}

function PoolSection({
  pool, onMatchPress,
}: {
  pool: PoolWithDetails;
  onMatchPress: (m: MatchWithTeams) => void;
}) {
  return (
    <View style={styles.poolSection}>
      <Text style={styles.poolTitle}>Poule {pool.pool_name}</Text>

      <Text style={styles.subTitle}>Matchs</Text>
      {pool.matches.map((match) => {
        const teamA = match.match_teams?.find((mt) => mt.side === 'team_a');
        const teamB = match.match_teams?.find((mt) => mt.side === 'team_b');
        const finished = match.status === 'finished';
        return (
          <TouchableOpacity
            key={match.id}
            style={[styles.matchRow, finished && styles.matchRowFinished]}
            onPress={() => onMatchPress(match)}
          >
            <Text style={styles.matchTeam} numberOfLines={1}>
              {(teamA as any)?.teams?.team_name ?? '—'}
            </Text>
            <Text style={styles.matchScore}>
              {finished
                ? `${teamA?.score_set1 ?? 0} – ${teamB?.score_set1 ?? 0}`
                : 'vs'}
            </Text>
            <Text style={[styles.matchTeam, { textAlign: 'right' }]} numberOfLines={1}>
              {(teamB as any)?.teams?.team_name ?? '—'}
            </Text>
          </TouchableOpacity>
        );
      })}

      <Text style={[styles.subTitle, { marginTop: theme.spacing.md }]}>Classement</Text>
      {pool.standings.map((s) => (
        <View key={s.team_id} style={styles.standingRow}>
          <Text style={styles.standingRank}>{s.rank}.</Text>
          <Text style={styles.standingName} numberOfLines={1}>{s.team_name}</Text>
          <Text style={styles.standingStats}>{s.wins}V • {s.points_for} pts</Text>
        </View>
      ))}
    </View>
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
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  tab: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  tabActive: {
    borderBottomWidth: 2,
    borderBottomColor: theme.colors.primary,
  },
  tabText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[500],
    fontWeight: theme.fontWeight.medium,
  },
  tabTextActive: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  generateSection: {
    margin: theme.spacing.lg,
    padding: theme.spacing.xl,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    alignItems: 'center',
    gap: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  generateTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    textAlign: 'center',
  },
  numPoolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  numPoolsLabel: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[700],
  },
  numPoolsInput: {
    width: 56,
    height: 44,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
    textAlign: 'center',
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  generateBtnDisabled: { backgroundColor: theme.colors.gray[300] },
  generateBtnText: {
    color: theme.colors.white,
    fontWeight: theme.fontWeight.bold,
    fontSize: theme.fontSize.md,
  },
  warningText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.warning,
    textAlign: 'center',
  },
  phase2Banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.success,
    margin: theme.spacing.lg,
    marginBottom: 0,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
  },
  phase2BannerText: {
    color: theme.colors.white,
    fontWeight: theme.fontWeight.bold,
    fontSize: theme.fontSize.sm,
  },
  poolSection: {
    margin: theme.spacing.lg,
    marginBottom: 0,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  poolTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    marginBottom: theme.spacing.md,
  },
  subTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[600],
    marginBottom: theme.spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    marginBottom: theme.spacing.xs,
  },
  matchRowFinished: { backgroundColor: theme.colors.gray[100] },
  matchTeam: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.gray[800],
  },
  matchScore: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginHorizontal: theme.spacing.sm,
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.xs,
    gap: theme.spacing.sm,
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
  finalizeBar: {
    padding: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  finalizeBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  finalizeBtnDisabled: {
    backgroundColor: theme.colors.gray[300],
  },
  finalizeBtnText: {
    color: theme.colors.white,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
  },
  finalizedText: {
    textAlign: 'center',
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.success,
    paddingVertical: theme.spacing.sm,
  },
});
