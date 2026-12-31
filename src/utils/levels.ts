// src/utils/levels.ts
// Échelle de niveaux commune aux joueurs, aux équipes et aux annonces.
import { Profile, SkillLevel, TournamentFormat } from '@/types';

export const FORMATS: TournamentFormat[] = ['2x2', '4x4', '6x6'];

/** Du plus faible au plus fort. Même ordre que level_rank() dans la base. */
export const LEVELS: { value: SkillLevel; label: string; description: string }[] = [
  { value: 'beginner', label: 'Débutant', description: 'Premiers matchs ou reprise : service et manchette encore hésitants.' },
  { value: 'casual', label: 'Loisir', description: 'La balle revient souvent, mais peu de vraies passes ni d\'attaques.' },
  { value: 'intermediate', label: 'Intermédiaire', description: 'Service régulier, et trois touches quand la balle est facile.' },
  { value: 'confirmed', label: 'Confirmé', description: 'Réception, passe et attaque s\'enchaînent. Chacun sait où se placer.' },
  { value: 'advanced', label: 'Avancé', description: 'À l\'aise sous pression, souvent dans le tableau final des tournois loisir.' },
  { value: 'expert', label: 'Expert', description: 'Joue ou a joué en championnat, au niveau régional ou plus.' },
];

/** De 1 à 6, 0 si le niveau est inconnu. */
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
