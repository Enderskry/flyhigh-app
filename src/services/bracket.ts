// src/services/bracket.ts
// Tableau final : fonctions pures, sans accès à la base.
import { BestOf, BracketName, MatchType, MatchWithTeams, ScoreFormat } from '@/types';

export const MAX_CONSOLATION_TEAMS = 32;

export const MATCH_TYPE_LABELS: Record<MatchType, string> = {
  pool: 'Phase de poules',
  round_32: 'Seizième de finale',
  round_16: 'Huitième de finale',
  quarter: 'Quart de finale',
  semi: 'Demi-finale',
  final: 'Finale',
  third_place: 'Match pour la 3e place',
};

/** Tours du tableau, de la finale au premier. Le tour n compte 2^n matchs. */
const ROUNDS: MatchType[] = ['final', 'semi', 'quarter', 'round_16', 'round_32'];

export function getMatchLabel(match: { match_type: MatchType; bracket?: BracketName | null }): string {
  const label = MATCH_TYPE_LABELS[match.match_type] ?? 'Match';
  return match.bracket === 'consolation' ? `${label} · Consolante` : label;
}

export interface SeededTeam {
  team_id: string;
  pool_id?: string;
}

/** Match à créer. Une équipe vide sera connue après le tour précédent. */
export interface BracketMatchDraft {
  bracket: BracketName;
  match_type: MatchType;
  bracket_position: number;
  match_number: number;
  best_of: BestOf;
  score_format: ScoreFormat;
  team_a: string | null;
  team_b: string | null;
}

/** Ordre des têtes de série : 1 et 2 ne peuvent se croiser qu'en finale. */
export function getSeedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const total = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, total - seed]);
  }
  return order;
}

/**
 * Adversaire de chaque tête de série au premier tour (null = exemptée).
 * Deux équipes de la même poule sont séparées dès que c'est possible,
 * en s'éloignant le moins possible de l'ordre des têtes de série.
 */
function pairFirstRound(teams: SeededTeam[], size: number): (SeededTeam | null)[] {
  const half = size / 2;
  const opponentOf: (number | null)[] = Array(half).fill(null);
  const topOf = new Map<number, number>();
  // La tête de série i affronte normalement la (size - 1 - i)
  const tops = Array.from({ length: half }, (_, i) => i).filter((i) => size - 1 - i < teams.length);
  const lows = tops.map((i) => size - 1 - i);

  const samePool = (a: number, b: number) =>
    teams[a].pool_id != null && teams[a].pool_id === teams[b].pool_id;

  const assign = (top: number, visited: Set<number>): boolean => {
    const usual = size - 1 - top;
    const candidates = lows
      .filter((low) => !samePool(top, low))
      .sort((x, y) => Math.abs(x - usual) - Math.abs(y - usual));
    for (const low of candidates) {
      if (visited.has(low)) continue;
      visited.add(low);
      const current = topOf.get(low);
      if (current === undefined || assign(current, visited)) {
        topOf.set(low, top);
        opponentOf[top] = low;
        return true;
      }
    }
    return false;
  };

  const unresolved = tops.filter((top) => !assign(top, new Set()));
  const free = lows.filter((low) => !topOf.has(low));
  unresolved.forEach((top, i) => { opponentOf[top] = free[i]; });

  return opponentOf.map((low) => (low === null ? null : teams[low]));
}

/** Construit tous les matchs d'un tableau à partir des équipes classées. */
export function buildBracket(
  teams: SeededTeam[],
  bracket: BracketName,
  bestOf: BestOf,
  scoreFormat: ScoreFormat
): BracketMatchDraft[] {
  if (teams.length < 2) throw new Error('Il faut au moins 2 équipes dans un tableau');
  if (teams.length > 2 ** ROUNDS.length) throw new Error('Trop d\'équipes pour ce tableau');

  let depth = 1;
  while (2 ** depth < teams.length) depth++;
  const size = 2 ** depth;

  const opponents = pairFirstRound(teams, size);
  const order = getSeedOrder(size);
  const drafts: BracketMatchDraft[] = [];
  const add = (match_type: MatchType, bracket_position: number, team_a: string | null, team_b: string | null) =>
    drafts.push({
      bracket, match_type, bracket_position, best_of: bestOf, score_format: scoreFormat, team_a, team_b,
      match_number: (bracket === 'main' ? 101 : 201) + drafts.length,
    });

  // Premier tour : une équipe exemptée passe directement au suivant
  const qualified: (string | null)[] = [];
  for (let position = 0; position < size / 2; position++) {
    const top = Math.min(order[position * 2], order[position * 2 + 1]) - 1;
    const opponent = opponents[top];
    if (opponent) {
      add(ROUNDS[depth - 1], position, teams[top].team_id, opponent.team_id);
      qualified.push(null);
    } else {
      qualified.push(teams[top].team_id);
    }
  }

  for (let round = depth - 2; round >= 0; round--) {
    // La petite finale se joue avant la finale (à 3 équipes, il n'y a qu'une demie)
    if (round === 0 && teams.length >= 4) add('third_place', 0, null, null);
    for (let position = 0; position < 2 ** round; position++) {
      const firstNext = round === depth - 2;
      add(
        ROUNDS[round], position,
        firstNext ? qualified[position * 2] : null,
        firstNext ? qualified[position * 2 + 1] : null
      );
    }
  }
  return drafts;
}

/** Nombres de qualifiées possibles, et celui proposé (8 pour 15 ou 16 équipes). */
export function getQualifierOptions(teamCount: number): { options: number[]; suggested: number } {
  const options = [2, 4, 8, 16].filter((n) => n <= teamCount && (n > 2 || teamCount < 8));
  const suggested = [...options].reverse().find((n) => n <= teamCount * 0.6) ?? options[0] ?? 0;
  return { options, suggested };
}

/** Matchs d'un tableau groupés par tour, du premier à la finale. */
export function getBracketRounds(matches: MatchWithTeams[], bracket: BracketName) {
  const own = matches.filter((m) => m.bracket === bracket);
  const rounds = [...ROUNDS].reverse()
    .map((type) => ({
      type,
      // Une case vide correspond à une équipe exemptée
      slots: Array.from({ length: 2 ** ROUNDS.indexOf(type) }, (_, position) =>
        own.find((m) => m.match_type === type && m.bracket_position === position) ?? null),
    }))
    .filter((round) => round.slots.some(Boolean));
  return { rounds, thirdPlace: own.find((m) => m.match_type === 'third_place') ?? null };
}

/**
 * Classement final (équipes dans l'ordre) : tableau principal, puis consolante,
 * puis les équipes sans second match. À tour égal, l'ordre de sortie des poules départage.
 */
export function rankBracketTeams(matches: MatchWithTeams[], seededTeamIds: string[]): string[] {
  const ranking: string[] = [];
  const push = (teamIds: (string | undefined)[]) => {
    for (const id of teamIds) if (id && !ranking.includes(id)) ranking.push(id);
  };
  const seedOf = (id: string) => {
    const index = seededTeamIds.indexOf(id);
    return index === -1 ? Infinity : index;
  };

  for (const bracket of ['main', 'consolation'] as const) {
    const own = matches.filter((m) => m.bracket === bracket);
    for (const type of ['final', 'third_place', 'semi', 'quarter', 'round_16', 'round_32'] as const) {
      const played = own.filter((m) => m.match_type === type);
      if (type === 'final' || type === 'third_place') {
        push(played.map((m) => m.match_teams.find((mt) => mt.is_winner)?.team_id));
      }
      push(played
        .map((m) => m.match_teams.find((mt) => !mt.is_winner)?.team_id)
        .filter((id): id is string => !!id)
        .sort((a, b) => seedOf(a) - seedOf(b)));
    }
  }
  push(seededTeamIds);
  return ranking;
}
