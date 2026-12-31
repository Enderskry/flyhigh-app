// src/utils/levels.ts
// Échelle de niveaux commune aux joueurs, aux équipes et aux annonces.
import { Profile, SkillLevel, TournamentFormat } from '@/types';

export const FORMATS: TournamentFormat[] = ['2x2', '4x4', '6x6'];

export interface Level {
  value: SkillLevel;
  label: string;
  description: string;
  /** Championnats où l'on trouve ce niveau. Repères : l'équivalence entre fédérations n'est pas officielle. */
  league: string;
  /** Tournois de beach en 2x2 (séries de la FFvolley) */
  beach?: string;
}

/** Du plus faible au plus fort. Même ordre que level_rank() dans la base. */
export const LEVELS: Level[] = [
  {
    value: 'beginner', label: 'Bronze',
    description: 'Découverte ou reprise : service et manchette encore hésitants.',
    league: 'Jamais joué en championnat',
  },
  {
    value: 'casual', label: 'Argent',
    description: 'Les échanges durent, avec parfois trois touches.',
    league: 'Loisir, ou débuts en FSGT / UFOLEP',
  },
  {
    value: 'intermediate', label: 'Or',
    description: 'Service régulier, et une attaque dès que la passe le permet.',
    league: 'FSGT, UFOLEP ou Compet\'Lib',
  },
  {
    value: 'confirmed', label: 'Platine',
    description: 'Réception, passe et attaque s\'enchaînent. Chacun tient son poste.',
    league: 'FFVB Départementale, haut niveau FSGT / UFOLEP',
    beach: 'Beach Série 3',
  },
  {
    value: 'advanced', label: 'Diamant',
    description: 'À l\'aise sous pression, avec un vrai système de jeu.',
    league: 'FFVB Régionale',
    beach: 'Beach Série 2',
  },
  {
    value: 'expert', label: 'Master',
    description: 'Rythme de compétition et très peu de fautes.',
    league: 'FFVB Pré-nationale ou Nationale 3',
    beach: 'Beach Série 1',
  },
  {
    value: 'elite', label: 'Élite',
    description: 'Haut niveau national.',
    league: 'FFVB Nationale 2, Élite ou Ligue',
    beach: 'Championnat de France de beach',
  },
];

/** « FFVB Régionale · Beach Série 2 » : le beach n'est cité qu'en 2x2. */
export function levelReference(level: Level, format?: TournamentFormat): string {
  return format === '2x2' && level.beach ? `${level.league} · ${level.beach}` : level.league;
}

/** De 1 à 7, 0 si le niveau est inconnu. */
export function levelRank(level?: string | null): number {
  return LEVELS.findIndex((l) => l.value === level) + 1;
}

export function levelLabel(level?: string | null): string {
  return LEVELS[levelRank(level) - 1]?.label ?? '';
}

/** Même niveau ou niveau voisin. Faux si l'un des deux est inconnu. */
export function isCloseLevel(a?: string | null, b?: string | null): boolean {
  return levelRank(a) > 0 && levelRank(b) > 0 && Math.abs(levelRank(a) - levelRank(b)) <= 1;
}

/** Les niveaux les plus proches d'abord, les inconnus à la fin. L'ordre d'origine départage. */
export function sortByLevel<T extends { level?: string | null }>(items: T[], reference?: string | null): T[] {
  if (!levelRank(reference)) return items;
  const gap = ({ level }: T) => (levelRank(level) ? Math.abs(levelRank(level) - levelRank(reference)) : 9);
  return [...items].sort((a, b) => gap(a) - gap(b));
}

/** Niveau du joueur dans ce format, sinon son ancien niveau général. */
export function playerLevel(
  profile: Pick<Profile, 'skill_level' | 'format_levels'> | null | undefined, format: TournamentFormat,
): SkillLevel | undefined {
  return profile?.format_levels?.[format] ?? profile?.skill_level ?? undefined;
}
