// src/services/matches.ts
import { supabase } from './supabase';
import { Pool, PoolWithDetails, Standing, ScoreFormat } from '@/types';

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

/**
 * Applique aux stats d'une équipe la différence entre son ancien et son nouveau rang.
 */
async function updateTeamStats(
  teamId: string,
  previousRank: number | null,
  rank: number
): Promise<void> {
  const { data: team, error: teamError } = await supabase
    .from('teams')
    .select('tournaments_played, tournaments_won, tournaments_podium')
    .eq('id', teamId)
    .single();

  if (teamError) throw teamError;

  const won = (r: number | null) => (r === 1 ? 1 : 0);
  const podium = (r: number | null) => (r !== null && r <= 3 ? 1 : 0);

  const { error } = await supabase
    .from('teams')
    .update({
      tournaments_played: (team.tournaments_played ?? 0) + (previousRank === null ? 1 : 0),
      tournaments_won: (team.tournaments_won ?? 0) + won(rank) - won(previousRank),
      tournaments_podium: (team.tournaments_podium ?? 0) + podium(rank) - podium(previousRank),
    })
    .eq('id', teamId);

  if (error) throw error;
}

export const matchesService = {
  async generatePools(
    tournamentId: string,
    phase: 1 | 2,
    teamIds: string[],
    numPools: number
  ): Promise<Pool[]> {
    // Une équipe seule dans sa poule n'aurait aucun match à jouer
    if (teamIds.length < numPools * 2) {
      throw new Error(
        `Il faut au moins 2 équipes par poule (${teamIds.length} équipes pour ${numPools} poules)`
      );
    }

    // Répartition équilibrée : les tailles de poules diffèrent d'une équipe au maximum
    const baseSize = Math.floor(teamIds.length / numPools);
    const remainder = teamIds.length % numPools;
    const pools: Pool[] = [];
    let sliceStart = 0;

    for (let i = 0; i < numPools; i++) {
      const sliceEnd = sliceStart + baseSize + (i < remainder ? 1 : 0);
      const poolTeams = teamIds.slice(sliceStart, sliceEnd);

      const scoreFormat: ScoreFormat =
        phase === 1 ? '21_sec' : getPhase2ScoreFormat(i);

      const { data: pool, error } = await supabase
        .from('pools')
        .insert({
          tournament_id: tournamentId,
          phase,
          pool_name: getPoolName(i),
          pool_rank_start: sliceStart + 1,
          score_format: scoreFormat,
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

      const sA = teamA.score_set1 ?? 0;
      const sB = teamB.score_set1 ?? 0;

      if (map[teamA.team_id]) {
        map[teamA.team_id].points_for += sA;
        map[teamA.team_id].points_against += sB;
        if (teamA.is_winner) map[teamA.team_id].wins++;
        else map[teamA.team_id].losses++;
      }
      if (map[teamB.team_id]) {
        map[teamB.team_id].points_for += sB;
        map[teamB.team_id].points_against += sA;
        if (teamB.is_winner) map[teamB.team_id].wins++;
        else map[teamB.team_id].losses++;
      }
    }

    return Object.values(map)
      .sort((a, b) => b.wins !== a.wins ? b.wins - a.wins : b.points_for - a.points_for)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
  },

  async getGeneralStandings(tournamentId: string): Promise<Standing[]> {
    const pools = await matchesService.getPoolsWithDetails(tournamentId, 1);
    return pools
      .flatMap((p) => p.standings)
      .sort((a, b) => b.wins !== a.wins ? b.wins - a.wins : b.points_for - a.points_for)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
  },

  async getTeamPool(
    tournamentId: string,
    teamId: string,
    phase: 1 | 2
  ): Promise<PoolWithDetails | null> {
    const pools = await matchesService.getPoolsWithDetails(tournamentId, phase);
    return pools.find((p) => p.teams.some((t: any) => t.id === teamId)) ?? null;
  },

  async allMatchesFinished(tournamentId: string, phase: 1 | 2): Promise<boolean> {
    const { data: pools, error: poolsError } = await supabase
      .from('pools')
      .select('id')
      .eq('tournament_id', tournamentId)
      .eq('phase', phase);

    if (poolsError) throw poolsError;

    if (!pools || pools.length === 0) return false;
    const poolIds = pools.map((p: any) => p.id);

    const { count: total, error: totalError } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .in('pool_id', poolIds);

    if (totalError) throw totalError;

    const { count: finished, error: finishedError } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .in('pool_id', poolIds)
      .eq('status', 'finished');

    if (finishedError) throw finishedError;

    return total != null && finished != null && total > 0 && finished === total;
  },

  /**
   * Génère les matchs round-robin pour une poule (chaque paire joue 1 match).
   */
  async generateMatches(poolId: string, scoreFormat: ScoreFormat, tournamentId: string): Promise<void> {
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
   * Sauvegarde le score d'un match et désigne le gagnant.
   * Met à jour les match_teams existants (créés lors de generateMatches).
   */
  async saveScore(
    matchId: string,
    teamAId: string,
    scoreA: number,
    teamBId: string,
    scoreB: number
  ): Promise<void> {
    const winnerA = scoreA > scoreB;

    const { error: errA } = await supabase
      .from('match_teams')
      .update({ score_set1: scoreA, final_score: scoreA, is_winner: winnerA })
      .eq('match_id', matchId)
      .eq('team_id', teamAId);

    if (errA) throw errA;

    const { error: errB } = await supabase
      .from('match_teams')
      .update({ score_set1: scoreB, final_score: scoreB, is_winner: !winnerA })
      .eq('match_id', matchId)
      .eq('team_id', teamBId);

    if (errB) throw errB;

    const { error: errM } = await supabase
      .from('matches')
      .update({ status: 'finished', finished_at: new Date().toISOString() })
      .eq('id', matchId);

    if (errM) throw errM;
  },

  /**
   * Génère la Phase 2 : poules de reclassement basées sur le classement Phase 1.
   * Génère aussi les matchs pour chaque poule Phase 2.
   */
  async generatePhase2(tournamentId: string, numPools: number): Promise<Pool[]> {
    const standings = await matchesService.getGeneralStandings(tournamentId);
    const teamIds = standings.map((s) => s.team_id);
    const pools = await matchesService.generatePools(tournamentId, 2, teamIds, numPools);

    for (const pool of pools) {
      await matchesService.generateMatches(pool.id, pool.score_format, tournamentId);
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
   * dans registrations, met à jour les stats des équipes, passe le tournoi à 'finished'.
   * Peut être relancée après un échec : seules les différences avec le classement
   * déjà enregistré sont appliquées aux stats, rien n'est compté deux fois.
   */
  async finalizeTournament(tournamentId: string): Promise<void> {
    // Vérifier si une Phase 2 existe
    const { data: phase2Pools, error: phase2Error } = await supabase
      .from('pools')
      .select('id')
      .eq('tournament_id', tournamentId)
      .eq('phase', 2);

    if (phase2Error) throw phase2Error;

    const hasPhase2 = phase2Pools && phase2Pools.length > 0;
    const finalPhase: 1 | 2 = hasPhase2 ? 2 : 1;

    // Récupérer les standings finaux par poule
    const pools = await matchesService.getPoolsWithDetails(tournamentId, finalPhase);

    // Calculer le classement final de chaque équipe
    const finalRanks: { teamId: string; rank: number }[] = [];
    for (const pool of pools) {
      const rankStart = pool.pool_rank_start ?? 1;
      pool.standings.forEach((standing, idx) => {
        finalRanks.push({ teamId: standing.team_id, rank: rankStart + idx });
      });
    }

    // Récupérer les registrations confirmées pour ce tournoi
    const { data: registrations, error: regError } = await supabase
      .from('registrations')
      .select('id, team_id, final_rank')
      .eq('tournament_id', tournamentId)
      .eq('is_confirmed', true);

    if (regError) throw regError;

    // Mettre à jour final_rank dans registrations + stats des équipes
    for (const reg of registrations ?? []) {
      const rankEntry = finalRanks.find(r => r.teamId === reg.team_id);
      if (!rankEntry) continue;

      const rank = rankEntry.rank;
      const previousRank: number | null = reg.final_rank ?? null;
      if (previousRank === rank) continue; // déjà enregistré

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

      try {
        await updateTeamStats(reg.team_id, previousRank, rank);
      } catch (err) {
        // Restaurer l'ancien rang pour qu'une relance réapplique bien les stats
        await supabase
          .from('registrations')
          .update({ final_rank: previousRank })
          .eq('id', reg.id);
        throw err;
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
