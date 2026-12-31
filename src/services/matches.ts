// src/services/matches.ts
import { supabase } from './supabase';
import { buildBracket, rankBracketTeams, MAX_CONSOLATION_TEAMS } from './bracket';
import { getSets } from './scoring';
import { PlannedSlot, getSlotTimes, toInstant } from './schedule';
import { BestOf, MatchWithTeams, Pool, PoolWithDetails, ScheduleSettings, Standing, ScoreFormat, SetScore } from '@/types';

export interface MatchRules {
  bestOf: BestOf;
  scoreFormat: ScoreFormat;
}

/** Nombre de poules proposé : des poules de 5 environ (3 poules pour 15 ou 16 équipes). */
export function suggestPoolCount(teamCount: number): number {
  return Math.max(1, Math.round(teamCount / 5));
}

/** Tailles de poules équilibrées : elles diffèrent d'une équipe au maximum. */
export function getPoolSizes(teamCount: number, numPools: number): number[] {
  const base = Math.floor(teamCount / numPools);
  return Array.from({ length: numPools }, (_, i) => base + (i < teamCount % numPools ? 1 : 0));
}

// Dans une poule : victoires, différence de sets, différence de points, points marqués
function compareInPool(a: Standing, b: Standing): number {
  return b.wins - a.wins
    || (b.sets_for - b.sets_against) - (a.sets_for - a.sets_against)
    || (b.points_for - b.points_against) - (a.points_for - a.points_against)
    || b.points_for - a.points_for;
}

// Entre poules : la place d'abord, puis des moyennes par match,
// car une équipe d'une poule plus grande joue plus de matchs
function compareAcrossPools(a: Standing, b: Standing): number {
  const perMatch = (s: Standing, value: number) => value / Math.max(1, s.wins + s.losses);
  return (a.rank ?? 0) - (b.rank ?? 0)
    || perMatch(b, b.wins) - perMatch(a, a.wins)
    || perMatch(b, b.sets_for - b.sets_against) - perMatch(a, a.sets_for - a.sets_against)
    || perMatch(b, b.points_for - b.points_against) - perMatch(a, a.points_for - a.points_against)
    || perMatch(b, b.points_for) - perMatch(a, a.points_for);
}

function getPoolName(index: number): string {
  return String(index + 1); // 1, 2, 3...
}

function getPhase2ScoreFormat(poolIndex: number): ScoreFormat {
  return poolIndex === 0 ? '25_advantage' : '25_sec';
}

/**
 * Réordonne les paires de matchs pour qu'aucune équipe ne joue
 * plus de 2 matchs consécutifs dans le calendrier.
 */
function schedulePairs(pairs: [string, string][]): [string, string][] {
  const remaining = [...pairs];
  const schedule: [string, string][] = [];

  while (remaining.length > 0) {
    let placed = false;
    for (let k = 0; k < remaining.length; k++) {
      const [a, b] = remaining[k];
      if (!wouldMake3InARow(a, schedule) && !wouldMake3InARow(b, schedule)) {
        schedule.push(remaining[k]);
        remaining.splice(k, 1);
        placed = true;
        break;
      }
    }
    if (!placed) {
      // Aucune paire idéale trouvée, on prend la première disponible
      schedule.push(remaining.shift()!);
    }
  }
  return schedule;
}

function wouldMake3InARow(teamId: string, schedule: [string, string][]): boolean {
  const n = schedule.length;
  if (n < 2) return false;
  const last1 = schedule[n - 1];
  const last2 = schedule[n - 2];
  return (last1[0] === teamId || last1[1] === teamId) &&
         (last2[0] === teamId || last2[1] === teamId);
}

export const matchesService = {
  async generatePools(
    tournamentId: string,
    phase: 1 | 2,
    teamIds: string[],
    numPools: number,
    rules?: MatchRules
  ): Promise<Pool[]> {
    // Une équipe seule dans sa poule n'aurait aucun match à jouer
    if (teamIds.length < numPools * 2) {
      throw new Error(
        `Il faut au moins 2 équipes par poule (${teamIds.length} équipes pour ${numPools} poules)`
      );
    }

    const sizes = getPoolSizes(teamIds.length, numPools);
    const pools: Pool[] = [];
    let sliceStart = 0;

    for (let i = 0; i < numPools; i++) {
      const sliceEnd = sliceStart + sizes[i];
      const poolTeams = teamIds.slice(sliceStart, sliceEnd);

      const scoreFormat: ScoreFormat = rules?.scoreFormat
        ?? (phase === 1 ? '21_sec' : getPhase2ScoreFormat(i));

      const { data: pool, error } = await supabase
        .from('pools')
        .insert({
          tournament_id: tournamentId,
          phase,
          pool_name: getPoolName(i),
          pool_rank_start: sliceStart + 1,
          score_format: scoreFormat,
          best_of: rules?.bestOf ?? 1,
        })
        .select()
        .single();

      if (error) throw error;

      const { error: ptError } = await supabase
        .from('pool_teams')
        .insert(poolTeams.map((teamId) => ({ pool_id: pool.id, team_id: teamId })));

      if (ptError) {
        await supabase.from('pools').delete().eq('id', pool.id);
        throw ptError;
      }

      pools.push(pool as Pool);
      sliceStart = sliceEnd;
    }

    return pools;
  },

  async getPoolsWithDetails(
    tournamentId: string,
    phase: 1 | 2
  ): Promise<PoolWithDetails[]> {
    const { data: pools, error: poolsError } = await supabase
      .from('pools')
      .select('*')
      .eq('tournament_id', tournamentId)
      .eq('phase', phase)
      .order('pool_rank_start', { ascending: true });

    if (poolsError) throw poolsError;
    if (!pools || pools.length === 0) return [];

    const results: PoolWithDetails[] = [];

    for (const pool of pools) {
      const { data: ptRows, error: ptError } = await supabase
        .from('pool_teams')
        .select('*, teams(id, team_name, team_level)')
        .eq('pool_id', pool.id);

      if (ptError) throw ptError;
      const teams = ptRows?.map((r: any) => r.teams) ?? [];

      const { data: matches, error: mError } = await supabase
        .from('matches')
        .select('*, match_teams(*, teams(id, team_name))')
        .eq('pool_id', pool.id)
        .order('match_number', { ascending: true });

      if (mError) throw mError;

      const standings = matchesService.computeStandings(teams, matches ?? []);

      results.push({ ...(pool as Pool), teams, matches: (matches ?? []) as any, standings });
    }

    return results;
  },

  computeStandings(teams: any[], matches: any[]): Standing[] {
    const map: Record<string, Standing> = {};

    for (const team of teams) {
      map[team.id] = {
        team_id: team.id,
        team_name: team.team_name,
        wins: 0,
        losses: 0,
        sets_for: 0,
        sets_against: 0,
        points_for: 0,
        points_against: 0,
      };
    }

    for (const match of matches) {
      if (match.status !== 'finished') continue;
      const mts: any[] = match.match_teams ?? [];
      const teamA = mts.find((t: any) => t.side === 'team_a');
      const teamB = mts.find((t: any) => t.side === 'team_b');
      if (!teamA || !teamB) continue;

      const sets = getSets(teamA, teamB);
      const sides = [
        { team: teamA, sets },
        { team: teamB, sets: sets.map(([a, b]): SetScore => [b, a]) },
      ];
      for (const { team, sets: own } of sides) {
        const standing = map[team.team_id];
        if (!standing) continue;
        if (team.is_winner) standing.wins++;
        else standing.losses++;
        for (const [scored, conceded] of own) {
          standing.points_for += scored;
          standing.points_against += conceded;
          if (scored > conceded) standing.sets_for++;
          else standing.sets_against++;
        }
      }
    }

    return Object.values(map)
      .sort(compareInPool)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
  },

  /** Classement de toutes les équipes à la sortie des poules. */
  rankAcrossPools(pools: PoolWithDetails[]): Standing[] {
    return pools
      .flatMap((p) => p.standings.map((s) => ({ ...s, pool_id: p.id })))
      .sort(compareAcrossPools)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
  },

  async getGeneralStandings(tournamentId: string): Promise<Standing[]> {
    return matchesService.rankAcrossPools(await matchesService.getPoolsWithDetails(tournamentId, 1));
  },

  /**
   * Génère les matchs round-robin pour une poule (chaque paire joue 1 match).
   */
  async generateMatches(
    poolId: string, scoreFormat: ScoreFormat, tournamentId: string, bestOf: BestOf = 1
  ): Promise<void> {
    const { data: ptRows, error: ptError } = await supabase
      .from('pool_teams')
      .select('team_id')
      .eq('pool_id', poolId);

    if (ptError) throw ptError;
    if (!ptRows || ptRows.length < 2) return;

    const teamIds = ptRows.map((r: any) => r.team_id);

    // Générer toutes les paires
    const rawPairs: [string, string][] = [];
    for (let i = 0; i < teamIds.length; i++) {
      for (let j = i + 1; j < teamIds.length; j++) {
        rawPairs.push([teamIds[i], teamIds[j]]);
      }
    }

    // Réordonner pour qu'aucune équipe ne joue plus de 2 matchs d'affilée
    const pairs = schedulePairs(rawPairs);

    const matchInserts = pairs.map((_, idx) => ({
      tournament_id: tournamentId,
      pool_id: poolId,
      match_type: 'pool',
      match_number: idx + 1,
      status: 'scheduled',
      score_format: scoreFormat,
      best_of: bestOf,
    }));

    const { data: insertedMatches, error: mError } = await supabase
      .from('matches')
      .insert(matchInserts)
      .select();

    if (mError) throw mError;

    const matchTeamInserts: any[] = [];
    insertedMatches!.forEach((match: any, idx: number) => {
      matchTeamInserts.push(
        { match_id: match.id, team_id: pairs[idx][0], side: 'team_a', score_set1: null, final_score: 0, is_winner: false },
        { match_id: match.id, team_id: pairs[idx][1], side: 'team_b', score_set1: null, final_score: 0, is_winner: false }
      );
    });

    const { error: mtError } = await supabase
      .from('match_teams')
      .insert(matchTeamInserts);

    if (mtError) throw mtError;
  },

  /**
   * Enregistre les sets d'un match (liste vide = effacer le score).
   * La base désigne le vainqueur et le fait avancer dans le tableau, en une seule transaction.
   */
  async saveScore(matchId: string, sets: SetScore[]): Promise<void> {
    const { error } = await supabase.rpc('save_match_score', { p_match_id: matchId, p_sets: sets });
    if (error) throw error;
  },

  async getMatch(matchId: string): Promise<MatchWithTeams> {
    const { data, error } = await supabase
      .from('matches')
      .select('*, match_teams(*, teams(id, team_name))')
      .eq('id', matchId)
      .single();

    if (error) throw error;
    return data as any;
  },

  /** Réserve l'arbitrage : refusé si un coéquipier l'a déjà lancé. */
  async startRefereeing(matchId: string): Promise<void> {
    const { error } = await supabase.rpc('start_refereeing', { p_match_id: matchId });
    if (error) throw error;
  },

  /** Libère l'arbitrage pour un coéquipier, en gardant le score. */
  async releaseRefereeing(matchId: string): Promise<void> {
    const { error } = await supabase.rpc('release_refereeing', { p_match_id: matchId });
    if (error) throw error;
  },

  /** Points en cours, envoyés par l'équipe qui arbitre. */
  async sendLiveScore(matchId: string, sets: SetScore[]): Promise<void> {
    const { error } = await supabase.rpc('referee_live_score', { p_match_id: matchId, p_sets: sets });
    if (error) throw error;
  },

  /** Score final envoyé par l'équipe qui arbitre : ensuite, seul le club peut le corriger. */
  async sendFinalScore(matchId: string, sets: SetScore[]): Promise<void> {
    const { error } = await supabase.rpc('referee_save_score', { p_match_id: matchId, p_sets: sets });
    if (error) throw error;
  },

  /** Matchs du tableau final et de la consolante. */
  async getBracketMatches(tournamentId: string): Promise<MatchWithTeams[]> {
    const { data, error } = await supabase
      .from('matches')
      .select('*, match_teams(*, teams(id, team_name))')
      .eq('tournament_id', tournamentId)
      .in('bracket', ['main', 'consolation'])
      .order('match_number', { ascending: true });

    if (error) throw error;
    return (data ?? []) as any;
  },

  /** Prépare les matchs du tableau à partir du classement, sans rien enregistrer. */
  prepareBracket(standings: Standing[], qualifiers: number, consolation: boolean, rules: MatchRules) {
    const drafts = buildBracket(standings.slice(0, qualifiers), 'main', rules.bestOf, rules.scoreFormat);
    const others = standings.slice(qualifiers);
    if (consolation && others.length >= 2 && others.length <= MAX_CONSOLATION_TEAMS) {
      drafts.push(...buildBracket(others, 'consolation', rules.bestOf, rules.scoreFormat));
    }
    return drafts;
  },

  async launchBracket(
    tournamentId: string, qualifiers: number, consolation: boolean, rules: MatchRules
  ): Promise<void> {
    // Classement relu au dernier moment : un score a pu être corrigé depuis l'aperçu
    const standings = await matchesService.getGeneralStandings(tournamentId);
    const { error } = await supabase.rpc('launch_bracket', {
      p_tournament_id: tournamentId,
      p_matches: matchesService.prepareBracket(standings, qualifiers, consolation, rules),
    });
    if (error) throw error;
  },

  async cancelBracket(tournamentId: string): Promise<void> {
    const { error } = await supabase.rpc('cancel_bracket', { p_tournament_id: tournamentId });
    if (error) throw error;
  },

  /** Enregistre l'heure, le terrain et l'arbitre de chaque match, en une seule transaction. */
  async saveSchedule(
    tournamentId: string, tournamentDate: string, settings: ScheduleSettings, planned: PlannedSlot[]
  ): Promise<void> {
    const times = getSlotTimes(1 + Math.max(...planned.map((p) => p.slot)), settings);
    const { error } = await supabase.rpc('save_schedule', {
      p_tournament_id: tournamentId,
      p_settings: settings,
      p_slots: planned.map((p) => ({
        match_id: p.match_id,
        scheduled_time: toInstant(tournamentDate, times[p.slot]),
        court_number: String(p.court),
        referee_team_id: p.referee_team_id,
      })),
    });
    if (error) throw error;
  },

  /** Décale tous les matchs qui restent à jouer. */
  async shiftSchedule(tournamentId: string, minutes: number): Promise<void> {
    const { error } = await supabase.rpc('shift_schedule', { p_tournament_id: tournamentId, p_minutes: minutes });
    if (error) throw error;
  },

  /**
   * Génère la Phase 2 : poules de reclassement basées sur le classement Phase 1.
   * Génère aussi les matchs pour chaque poule Phase 2.
   */
  async generatePhase2(tournamentId: string, numPools: number, rules?: MatchRules): Promise<Pool[]> {
    const standings = await matchesService.getGeneralStandings(tournamentId);
    const teamIds = standings.map((s) => s.team_id);
    const pools = await matchesService.generatePools(tournamentId, 2, teamIds, numPools, rules);

    for (const pool of pools) {
      await matchesService.generateMatches(pool.id, pool.score_format, tournamentId, pool.best_of);
    }

    const { error: statusError } = await supabase
      .from('tournaments')
      .update({ status: 'ongoing' })
      .eq('id', tournamentId);

    if (statusError) throw statusError;

    return pools;
  },

  /**
   * Finalise un tournoi : calcule les classements finaux, stocke final_rank
   * dans registrations, passe le tournoi à 'finished'.
   * Les stats des équipes sont mises à jour en base par le trigger apply_final_rank,
   * qui n'applique que les différences : la finalisation peut être relancée après un échec.
   */
  async finalizeTournament(tournamentId: string): Promise<void> {
    const finalRanks: { teamId: string; rank: number }[] = [];
    const bracketMatches = await matchesService.getBracketMatches(tournamentId);

    if (bracketMatches.length > 0) {
      if (bracketMatches.some((m) => m.status !== 'finished')) {
        throw new Error('Tous les matchs du tableau doivent être terminés');
      }
      const standings = await matchesService.getGeneralStandings(tournamentId);
      rankBracketTeams(bracketMatches, standings.map((s) => s.team_id))
        .forEach((teamId, idx) => finalRanks.push({ teamId, rank: idx + 1 }));
    } else {
      // Poules de reclassement, ou poules seules
      const phase2 = await matchesService.getPoolsWithDetails(tournamentId, 2);
      if (phase2.length > 0) {
        for (const pool of phase2) {
          pool.standings.forEach((standing, idx) => {
            finalRanks.push({ teamId: standing.team_id, rank: (pool.pool_rank_start ?? 1) + idx });
          });
        }
      } else {
        const standings = await matchesService.getGeneralStandings(tournamentId);
        standings.forEach((s, idx) => finalRanks.push({ teamId: s.team_id, rank: idx + 1 }));
      }
    }

    // Récupérer les registrations confirmées pour ce tournoi
    const { data: registrations, error: regError } = await supabase
      .from('registrations')
      .select('id, team_id, final_rank')
      .eq('tournament_id', tournamentId)
      .eq('is_confirmed', true);

    if (regError) throw regError;

    // Mettre à jour final_rank dans registrations
    for (const reg of registrations ?? []) {
      const rankEntry = finalRanks.find(r => r.teamId === reg.team_id);
      if (!rankEntry) continue;

      const rank = rankEntry.rank;
      if (reg.final_rank === rank) continue; // déjà enregistré

      // Stocker le classement final
      // (.select() : une écriture bloquée par RLS ne renvoie pas d'erreur, juste 0 ligne)
      const { data: updatedReg, error: rankError } = await supabase
        .from('registrations')
        .update({ final_rank: rank })
        .eq('id', reg.id)
        .select('id');

      if (rankError) throw rankError;
      if (!updatedReg || updatedReg.length === 0) {
        throw new Error("Le classement n'a pas pu être enregistré (droits insuffisants)");
      }
    }

    // Passer le tournoi à 'finished'
    const { data: updatedTournament, error: statusError } = await supabase
      .from('tournaments')
      .update({ status: 'finished' })
      .eq('id', tournamentId)
      .select('id');

    if (statusError) throw statusError;
    if (!updatedTournament || updatedTournament.length === 0) {
      throw new Error("Le tournoi n'a pas pu être clôturé (droits insuffisants)");
    }
  },

  async getTeamPoolAssignments(tournamentId: string): Promise<Record<string, string>> {
    const { data: pools, error: poolsError } = await supabase
      .from('pools')
      .select('id, pool_name, phase')
      .eq('tournament_id', tournamentId)
      .order('phase', { ascending: true });

    if (poolsError || !pools || pools.length === 0) return {};

    const assignments: Record<string, string> = {};

    for (const pool of pools) {
      const { data: ptRows, error: ptError } = await supabase
        .from('pool_teams')
        .select('team_id')
        .eq('pool_id', pool.id);

      if (ptError || !ptRows) continue;

      for (const row of ptRows) {
        assignments[row.team_id] = pool.pool_name;
      }
    }

    return assignments;
  },
};
