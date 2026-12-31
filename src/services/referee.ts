// src/services/referee.ts
// Comptage des points par l'arbitre : fonctions pures, sans accès à la base.
// Le dernier set de la liste est celui qui se joue.
import { isUsualSet } from './scoring';
import { BestOf, ScoreFormat, SetScore } from '@/types';

export interface RefereeRules {
  bestOf: BestOf;
  format: ScoreFormat;
}

export const EMPTY_SCORE: SetScore[] = [[0, 0]];

/** Le set en cours a atteint un score de fin normal. */
export function isSetOver(sets: SetScore[], { format }: RefereeRules): boolean {
  return isUsualSet(sets[sets.length - 1], format, sets.length - 1);
}

/** Ajoute ou retire un point. Un set terminé n'accepte plus de point, mais se corrige. */
export function changePoint(sets: SetScore[], side: 0 | 1, delta: 1 | -1, rules: RefereeRules): SetScore[] {
  const current = sets[sets.length - 1];
  if (delta === 1 ? isSetOver(sets, rules) || current[side] >= 99 : current[side] === 0) return sets;
  const next: SetScore = [current[0], current[1]];
  next[side] += delta;
  return [...sets.slice(0, -1), next];
}

/** Sets gagnés par chaque équipe, parmi les sets donnés. */
export function countSets(sets: SetScore[]): [number, number] {
  return [sets.filter(([a, b]) => a > b).length, sets.filter(([a, b]) => b > a).length];
}

/** Finir le set en cours donnerait la victoire à une équipe. */
export function wouldEndMatch(sets: SetScore[], { bestOf }: RefereeRules): boolean {
  return Math.max(...countSets(sets)) >= (bestOf === 3 ? 2 : 1);
}

export function startNextSet(sets: SetScore[]): SetScore[] {
  return [...sets, [0, 0]];
}

/** Revient au set précédent, tant que le nouveau est à 0-0. */
export function reopenPreviousSet(sets: SetScore[]): SetScore[] {
  const [a, b] = sets[sets.length - 1];
  return sets.length > 1 && a === 0 && b === 0 ? sets.slice(0, -1) : sets;
}

/** « 21–15  8–6 » */
export function describeLive(sets: SetScore[] | null | undefined): string {
  return (sets ?? []).map(([a, b]) => `${a}–${b}`).join('  ');
}
