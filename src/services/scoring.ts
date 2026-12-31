// src/services/scoring.ts
// Règles des sets : fonctions pures, sans accès à la base.
import { BestOf, ScoreFormat, SetScore } from '@/types';

export const SCORE_FORMAT_LABELS: Record<ScoreFormat, string> = {
  '21_sec': '21 points sec',
  '25_sec': '25 points sec',
  '25_advantage': "25 points, 2 d'écart",
};

export const BEST_OF_LABELS: Record<BestOf, string> = {
  1: '1 set',
  3: '2 sets gagnants',
};

/** Points à atteindre : le 3e set se joue toujours en 15. */
export function getSetTarget(format: ScoreFormat, setIndex: number): number {
  if (setIndex === 2) return 15;
  return format === '21_sec' ? 21 : 25;
}

/** Vrai si le score respecte le format (un match écourté ne le respecte pas). */
export function isUsualSet([a, b]: SetScore, format: ScoreFormat, setIndex: number): boolean {
  const target = getSetTarget(format, setIndex);
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  if (format !== '25_advantage') return high === target && low < target;
  return high === target ? high - low >= 2 : high > target && high - low === 2;
}

export interface MatchResult {
  error: string | null;
  unusual: boolean;
  winner: 'team_a' | 'team_b' | null;
  setsA: number;
  setsB: number;
}

/** Vérifie les sets saisis et désigne le vainqueur. */
export function evaluateMatch(sets: SetScore[], bestOf: BestOf, format: ScoreFormat): MatchResult {
  const needed = bestOf === 3 ? 2 : 1;
  const result: MatchResult = { error: null, unusual: false, winner: null, setsA: 0, setsB: 0 };

  for (const [index, [a, b]] of sets.entries()) {
    if (result.setsA === needed || result.setsB === needed) {
      return { ...result, error: 'Le match était déjà gagné avant le dernier set' };
    }
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) {
      return { ...result, error: 'Score invalide' };
    }
    if (a === b) return { ...result, error: 'Un set ne peut pas finir à égalité' };
    if (a > b) result.setsA++;
    else result.setsB++;
    if (!isUsualSet([a, b], format, index)) result.unusual = true;
  }

  if (result.setsA === needed) result.winner = 'team_a';
  else if (result.setsB === needed) result.winner = 'team_b';
  else result.error = 'Il manque un set';
  return result;
}

interface TeamSets {
  score_set1: number | null;
  score_set2?: number | null;
  score_set3?: number | null;
}

/** Sets joués d'un match, dans l'ordre (équipe A, équipe B). */
export function getSets(teamA?: TeamSets, teamB?: TeamSets): SetScore[] {
  const sets: SetScore[] = [];
  for (const key of ['score_set1', 'score_set2', 'score_set3'] as const) {
    const a = teamA?.[key];
    const b = teamB?.[key];
    if (a != null && b != null) sets.push([a, b]);
  }
  return sets;
}
