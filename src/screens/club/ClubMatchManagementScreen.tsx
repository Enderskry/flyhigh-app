// src/screens/club/ClubMatchManagementScreen.tsx
import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, TextInput, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeft, Play, Plus, Trophy } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { supabase } from '@/services/supabase';
import { matchesService, MatchRules, getPoolSizes, suggestPoolCount } from '@/services/matches';
import { getMatchLabel, getQualifierOptions, MAX_CONSOLATION_TEAMS } from '@/services/bracket';
import { BEST_OF_LABELS, SCORE_FORMAT_LABELS, getSets } from '@/services/scoring';
import { BestOf, PoolWithDetails, MatchWithTeams, ScheduleSettings, ScoreFormat, SetScore } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import ScoreEntryModal from '@/components/match/ScoreEntryModal';
import BracketView from '@/components/match/BracketView';
import SchedulePanel from '@/components/match/SchedulePanel';
import ChoiceChips from '@/components/ui/ChoiceChips';
import { applyLive, useMatchesRealtime } from '@/hooks/useMatchesRealtime';
import { describeLive } from '@/services/referee';

type Tab = 'pools' | 'final' | 'schedule';
type SecondPhase = 'bracket' | 'pools';

const allFinished = (matches: MatchWithTeams[]) =>
  matches.length > 0 && matches.every((m) => m.status === 'finished');

const showError = (text1: string, err?: any) =>
  Toast.show({ type: 'error', text1, text2: err?.message, position: 'bottom' });

export default function ClubMatchManagementScreen({ route, navigation }: any) {
  const { tournamentId } = route.params;

  const [activeTab, setActiveTab] = useState<Tab>('pools');
  const [phase1Pools, setPhase1Pools] = useState<PoolWithDetails[]>([]);
  const [phase2Pools, setPhase2Pools] = useState<PoolWithDetails[]>([]);
  const [bracketMatches, setBracketMatches] = useState<MatchWithTeams[]>([]);
  const [registeredTeamIds, setRegisteredTeamIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [isFinalized, setIsFinalized] = useState(false);
  const [schedule, setSchedule] = useState<{ settings: ScheduleSettings | null; date: string; start: string }>(
    { settings: null, date: '', start: '09:00' });
  const [selectedMatch, setSelectedMatch] = useState<MatchWithTeams | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  // Réglages des poules
  const [numPools, setNumPools] = useState('3');
  const [poolRules, setPoolRules] = useState<MatchRules>({ bestOf: 1, scoreFormat: '21_sec' });

  // Réglages de la seconde phase
  const [secondPhase, setSecondPhase] = useState<SecondPhase>('bracket');
  const [qualifiersChoice, setQualifiersChoice] = useState<number | null>(null);
  const [consolation, setConsolation] = useState(true);
  const [finalRules, setFinalRules] = useState<MatchRules>({ bestOf: 1, scoreFormat: '25_advantage' });

  useFocusEffect(
    useCallback(() => {
      setModalVisible(false);
      loadData();
      // Une notification touchée sur cet écran change seulement ses paramètres : il faut recharger
    }, [route.params])
  );

  const refreshMatches = async () => {
    const [p1, p2, bracket] = await Promise.all([
      matchesService.getPoolsWithDetails(tournamentId, 1),
      matchesService.getPoolsWithDetails(tournamentId, 2),
      matchesService.getBracketMatches(tournamentId),
    ]);
    setPhase1Pools(p1);
    setPhase2Pools(p2);
    setBracketMatches(bracket);
  };

  // Les scores envoyés par les équipes qui arbitrent arrivent en direct
  useMatchesRealtime(
    tournamentId,
    () => refreshMatches().catch((err) => console.error('[realtime] error:', err)),
    (live) => {
      const update = (pools: PoolWithDetails[]) => pools.map((p) => ({ ...p, matches: applyLive(p.matches, live) }));
      setPhase1Pools(update);
      setPhase2Pools(update);
      setBracketMatches((current) => applyLive(current, live));
    }
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const [{ data: regs, error: regsError }, { data: tournament, error: tournamentError }] = await Promise.all([
        supabase.from('registrations').select('team_id')
          .eq('tournament_id', tournamentId).eq('is_confirmed', true),
        supabase.from('tournaments').select('*').eq('id', tournamentId).single(),
        refreshMatches(),
      ]);
      if (regsError) throw regsError;
      if (tournamentError) throw tournamentError;

      const teamIds = regs?.map((r: any) => r.team_id) ?? [];
      setRegisteredTeamIds(teamIds);
      setNumPools(String(suggestPoolCount(teamIds.length)));
      setIsFinalized(tournament?.status === 'finished');
      setSchedule({
        settings: tournament?.schedule_settings ?? null,
        date: tournament?.tournament_date ?? '',
        start: tournament?.start_time ?? '09:00',
      });
    } catch (err) {
      console.error('[loadData] error:', err);
      showError('Erreur de chargement');
    } finally {
      setLoading(false);
    }
  };

  const hasBracket = bracketMatches.length > 0;
  const hasPhase2 = hasBracket || phase2Pools.length > 0;
  const phase1Done = phase1Pools.length > 0 && phase1Pools.every((p) => allFinished(p.matches));
  const phase2Done = hasBracket
    ? allFinished(bracketMatches)
    : phase2Pools.length > 0 && phase2Pools.every((p) => allFinished(p.matches));

  const poolCount = parseInt(numPools, 10);
  const maxPools = Math.floor(registeredTeamIds.length / 2);
  const isPoolCountValid = poolCount >= 1 && poolCount <= maxPools;

  // Aperçu du tableau, à partir du classement des poules
  const standings = useMemo(() => matchesService.rankAcrossPools(phase1Pools), [phase1Pools]);
  const { options: qualifierOptions, suggested } = getQualifierOptions(standings.length);
  const qualifiers = qualifiersChoice ?? suggested;
  const othersCount = standings.length - qualifiers;
  const canHaveConsolation = othersCount >= 2 && othersCount <= MAX_CONSOLATION_TEAMS;
  const previewPairs = useMemo(() => {
    if (!phase1Done || standings.length < 2) return [];
    return matchesService.prepareBracket(standings, qualifiers, consolation, finalRules)
      .filter((draft) => draft.team_a && draft.team_b);
  }, [phase1Done, standings, qualifiers, consolation, finalRules]);
  // Planning : tous les matchs du tournoi, toutes phases confondues
  const allPools = useMemo(() => [...phase1Pools, ...phase2Pools], [phase1Pools, phase2Pools]);
  const allMatches = useMemo(
    () => [...allPools.flatMap((p) => p.matches), ...bracketMatches], [allPools, bracketMatches]);
  const poolNames = Object.fromEntries(allPools.map((p) => [p.id, p.pool_name]));
  const teamNames = Object.fromEntries(allPools.flatMap((p) => p.teams.map((t) => [t.id, t.team_name])));

  const teamName = (teamId: string | null) =>
    standings.find((s) => s.team_id === teamId)?.team_name ?? '—';

  const runAction = async (action: () => Promise<unknown>, success: string, failure: string) => {
    setWorking(true);
    try {
      await action();
      Toast.show({ type: 'success', text1: success, position: 'bottom' });
    } catch (err) {
      console.error(`${failure} :`, err);
      showError(failure, err);
    }
    try {
      await refreshMatches();
    } catch {
      showError('Erreur de chargement');
    } finally {
      setWorking(false);
    }
  };

  const handleGeneratePhase1 = () => runAction(async () => {
    const pools = await matchesService.generatePools(tournamentId, 1, registeredTeamIds, poolCount, poolRules);
    for (const pool of pools) {
      await matchesService.generateMatches(pool.id, pool.score_format, tournamentId, pool.best_of);
    }
  }, 'Poules créées', 'Erreur lors de la création des poules');

  const handleLaunchSecondPhase = () => secondPhase === 'bracket'
    ? runAction(
      () => matchesService.launchBracket(tournamentId, qualifiers, consolation, finalRules),
      'Tableau final lancé', "Le tableau n'a pas pu être lancé")
    : runAction(
      () => matchesService.generatePhase2(tournamentId, poolCount, finalRules),
      'Poules de reclassement créées', 'Erreur lors de la création des poules');

  const handleCancelBracket = () => {
    Alert.alert('Annuler le tableau', 'Les poules et leurs scores sont conservés.', [
      { text: 'Retour', style: 'cancel' },
      {
        text: 'Annuler le tableau',
        style: 'destructive',
        onPress: () => runAction(
          () => matchesService.cancelBracket(tournamentId),
          'Tableau annulé', "Le tableau n'a pas pu être annulé"),
      },
    ]);
  };

  const handleSaveSchedule: React.ComponentProps<typeof SchedulePanel>['onSave'] = (settings, planned) =>
    runAction(async () => {
      await matchesService.saveSchedule(tournamentId, schedule.date, settings, planned);
      setSchedule((current) => ({ ...current, settings }));
    }, 'Planning enregistré', "Le planning n'a pas pu être enregistré");

  const handleShiftSchedule = (minutes: number) => runAction(
    () => matchesService.shiftSchedule(tournamentId, minutes),
    minutes > 0 ? `Matchs retardés de ${minutes} min` : `Matchs avancés de ${-minutes} min`,
    "Le planning n'a pas pu être décalé");

  const handleMatchPress = (match: MatchWithTeams) => {
    const locked = isFinalized
      ? 'Tournoi finalisé'
      : hasBracket && !match.bracket ? 'Tableau final déjà lancé' : null;
    if (locked) {
      Toast.show({
        type: 'info', text1: locked, text2: 'Ces scores ne sont plus modifiables', position: 'bottom',
      });
      return;
    }
    setSelectedMatch(match);
    setModalVisible(true);
  };

  // Une erreur remonte à la fenêtre de saisie, qui l'affiche
  const handleSaveScore = async (matchId: string, sets: SetScore[]) => {
    await matchesService.saveScore(matchId, sets);
    Toast.show({
      type: 'success', text1: sets.length > 0 ? 'Score enregistré' : 'Score effacé', position: 'bottom',
    });
    refreshMatches().catch(() => showError('Erreur de chargement'));
  };

  const handleFinalizeTournament = () => {
    Alert.alert(
      'Finaliser le tournoi',
      'Cette action est irréversible. Les classements finaux seront calculés et les statistiques des équipes mises à jour.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Finaliser',
          style: 'destructive',
          onPress: () => runAction(async () => {
            await matchesService.finalizeTournament(tournamentId);
            setIsFinalized(true);
          }, 'Tournoi finalisé', "Le tournoi n'a pas pu être finalisé"),
        },
      ]
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  const poolCountInput = (
    <>
      <View style={styles.numPoolsRow}>
        <Text style={styles.numPoolsLabel}>Nombre de poules :</Text>
        <TextInput
          style={styles.numPoolsInput}
          value={numPools}
          onChangeText={setNumPools}
          keyboardType="number-pad"
          maxLength={2}
          accessibilityLabel="Nombre de poules"
        />
      </View>
      <Text style={isPoolCountValid ? styles.hint : styles.warningText}>
        {isPoolCountValid
          ? describePools(registeredTeamIds.length, poolCount)
          : maxPools < 1 ? 'Il faut au moins 2 équipes inscrites' : `Choisis entre 1 et ${maxPools} poules`}
      </Text>
    </>
  );

  const canLaunch = secondPhase === 'bracket' ? previewPairs.length > 0 : isPoolCountValid;

  return (
    <SafeAreaView style={commonStyles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel="Retour">
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Gestion des matchs</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.tabs}>
        {([
          ['pools', 'Poules'],
          ['final', phase2Pools.length > 0 ? 'Reclassement' : 'Phase finale'],
          ['schedule', 'Planning'],
        ] as const).map(([tab, label]) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {activeTab === 'schedule' ? (
        <ScrollView key="schedule" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <SchedulePanel
            matches={allMatches}
            poolNames={poolNames}
            teamNames={teamNames}
            settings={schedule.settings}
            tournamentDate={schedule.date}
            tournamentStart={schedule.start}
            readOnly={isFinalized}
            working={working}
            onSave={handleSaveSchedule}
            onShift={handleShiftSchedule}
            onMatchPress={handleMatchPress}
          />
          <View style={{ height: 100 }} />
        </ScrollView>
      ) : activeTab === 'pools' ? (
        <ScrollView key="phase1" showsVerticalScrollIndicator={false}>
          {phase1Pools.length === 0 && (
            <View style={styles.generateSection}>
              <Trophy size={40} color={theme.colors.primary} />
              <Text style={styles.generateTitle}>{registeredTeamIds.length} équipes inscrites</Text>
              {poolCountInput}
              <RulesPicker rules={poolRules} onChange={setPoolRules} />
              <ActionButton
                label="Créer les poules"
                onPress={handleGeneratePhase1}
                disabled={!isPoolCountValid}
                working={working}
              />
            </View>
          )}
          {phase1Done && !hasPhase2 && !isFinalized && (
            <TouchableOpacity style={styles.phase2Banner} onPress={() => setActiveTab('final')}>
              <Play size={20} color={theme.colors.white} />
              <Text style={styles.phase2BannerText}>Poules terminées : préparer la suite</Text>
            </TouchableOpacity>
          )}
          {phase1Pools.map((pool) => (
            <PoolSection key={pool.id} pool={pool} onMatchPress={handleMatchPress} />
          ))}
          <View style={{ height: 100 }} />
        </ScrollView>
      ) : (
        <ScrollView key="phase2" showsVerticalScrollIndicator={false}>
          {!hasPhase2 && !phase1Done && (
            <View style={styles.generateSection}>
              <Trophy size={40} color={theme.colors.gray[400]} />
              <Text style={styles.generateTitle}>Termine d'abord les poules</Text>
              <Text style={styles.hint}>La phase finale se prépare quand tous les matchs de poule ont un score.</Text>
            </View>
          )}
          {!hasPhase2 && phase1Done && !isFinalized && (
            <View style={styles.generateSection}>
              <ChoiceChips<SecondPhase>
                label="Suite du tournoi"
                value={secondPhase}
                onChange={setSecondPhase}
                options={[
                  { value: 'bracket', label: 'Tableau final' },
                  { value: 'pools', label: 'Poules de reclassement' },
                ]}
              />
              {secondPhase === 'bracket' ? (
                <>
                  <ChoiceChips
                    label="Équipes qualifiées"
                    value={qualifiers}
                    onChange={setQualifiersChoice}
                    options={qualifierOptions.map((n) => ({ value: n, label: String(n) }))}
                  />
                  {canHaveConsolation && (
                    <View style={styles.switchRow}>
                      <Text style={styles.switchLabel}>Consolante pour les {othersCount} autres équipes</Text>
                      <Switch
                        value={consolation}
                        onValueChange={setConsolation}
                        accessibilityLabel="Consolante"
                      />
                    </View>
                  )}
                </>
              ) : poolCountInput}
              <RulesPicker rules={finalRules} onChange={setFinalRules} />
              {secondPhase === 'bracket' && (
                <View style={styles.preview}>
                  <Text style={styles.subTitle}>Premiers matchs</Text>
                  {previewPairs.map((draft) => (
                    <View key={`${draft.bracket}-${draft.match_number}`} style={styles.previewMatch}>
                      <Text style={styles.hint}>{getMatchLabel(draft)}</Text>
                      <Text style={styles.previewTeams}>
                        {teamName(draft.team_a)} – {teamName(draft.team_b)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              <ActionButton
                label={secondPhase === 'bracket' ? 'Lancer le tableau' : 'Créer les poules'}
                onPress={handleLaunchSecondPhase}
                disabled={!canLaunch}
                working={working}
              />
            </View>
          )}
          {hasBracket && (
            <>
              <BracketView matches={bracketMatches} bracket="main" onMatchPress={handleMatchPress} />
              <BracketView matches={bracketMatches} bracket="consolation" onMatchPress={handleMatchPress} />
              {bracketMatches.every((m) => m.status === 'scheduled') && (
                <TouchableOpacity style={styles.cancelBtn} onPress={handleCancelBracket} disabled={working}>
                  <Text style={styles.cancelBtnText}>Annuler le tableau</Text>
                </TouchableOpacity>
              )}
            </>
          )}
          {phase2Pools.map((pool) => (
            <PoolSection key={pool.id} pool={pool} onMatchPress={handleMatchPress} />
          ))}
          <View style={{ height: 100 }} />
        </ScrollView>
      )}

      {!isFinalized && (phase2Done || (phase1Done && !hasPhase2)) && (
        <View style={styles.finalizeBar}>
          <TouchableOpacity
            style={[styles.finalizeBtn, !phase2Done && styles.finalizeBtnSecondary, working && styles.finalizeBtnDisabled]}
            onPress={handleFinalizeTournament}
            disabled={working}
          >
            <Text style={[styles.finalizeBtnText, !phase2Done && styles.finalizeBtnTextSecondary]}>
              {phase2Done ? 'Finaliser le tournoi' : 'Finaliser sans phase finale'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
      {isFinalized && (
        <View style={styles.finalizeBar}>
          <Text style={styles.finalizedText}>Tournoi finalisé</Text>
        </View>
      )}

      <ScoreEntryModal
        visible={modalVisible}
        match={selectedMatch}
        onClose={() => setModalVisible(false)}
        onSave={handleSaveScore}
        onReleaseReferee={async (matchId) => {
          await matchesService.releaseRefereeing(matchId);
          await refreshMatches();
        }}
      />
    </SafeAreaView>
  );
}

/** Ex. : « 6 - 5 - 5 équipes · 35 matchs » */
function describePools(teamCount: number, numPools: number): string {
  const sizes = getPoolSizes(teamCount, numPools);
  const matchCount = sizes.reduce((total, n) => total + (n * (n - 1)) / 2, 0);
  return `${sizes.join(' - ')} équipes · ${matchCount} match${matchCount > 1 ? 's' : ''}`;
}

function RulesPicker({ rules, onChange }: { rules: MatchRules; onChange: (rules: MatchRules) => void }) {
  return (
    <>
      <ChoiceChips<BestOf>
        label="Durée d'un match"
        value={rules.bestOf}
        onChange={(bestOf) => onChange({ ...rules, bestOf })}
        options={([1, 3] as BestOf[]).map((value) => ({ value, label: BEST_OF_LABELS[value] }))}
      />
      <ChoiceChips<ScoreFormat>
        label="Points par set"
        value={rules.scoreFormat}
        onChange={(scoreFormat) => onChange({ ...rules, scoreFormat })}
        options={(Object.keys(SCORE_FORMAT_LABELS) as ScoreFormat[])
          .map((value) => ({ value, label: SCORE_FORMAT_LABELS[value] }))}
      />
      {rules.bestOf === 3 && <Text style={styles.hint}>Le 3e set se joue en 15 points.</Text>}
    </>
  );
}

function ActionButton({ label, onPress, disabled, working }: {
  label: string; onPress: () => void; disabled: boolean; working: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.generateBtn, (disabled || working) && styles.generateBtnDisabled]}
      onPress={onPress}
      disabled={disabled || working}
    >
      {working
        ? <ActivityIndicator size="small" color={theme.colors.white} />
        : <Plus size={20} color={theme.colors.white} />}
      <Text style={styles.generateBtnText}>{label}</Text>
    </TouchableOpacity>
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
            <Text style={[styles.matchScore, match.status === 'ongoing' && styles.matchLive]}>
              {finished
                ? getSets(teamA, teamB).map(([a, b]) => `${a}–${b}`).join('  ')
                : match.status === 'ongoing' ? describeLive(match.live_sets) : 'vs'}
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
  hint: { fontSize: theme.fontSize.sm, color: theme.colors.gray[600], textAlign: 'center' },
  switchRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  switchLabel: { flex: 1, fontSize: theme.fontSize.sm, color: theme.colors.gray[800] },
  preview: { alignSelf: 'stretch' },
  previewMatch: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: theme.spacing.xs,
    paddingVertical: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
  },
  previewTeams: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[900] },
  cancelBtn: { padding: theme.spacing.lg, alignItems: 'center' },
  cancelBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.error,
  },
  warningText: {
    fontSize: theme.fontSize.sm,
    color: '#b45309',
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
  matchLive: { color: '#c62828' },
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
  finalizeBtnSecondary: {
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.gray[300],
  },
  finalizeBtnTextSecondary: { color: theme.colors.gray[700] },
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
