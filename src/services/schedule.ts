// src/services/schedule.ts
// Planning par terrain et arbitrage : fonctions pures, sans accès à la base.
import { BestOf, MatchType, MatchWithTeams, ScheduleSettings } from '@/types';

export interface PlannedSlot {
  match_id: string;
  court: number;
  /** Rang du créneau : les matchs d'un même créneau commencent ensemble */
  slot: number;
  referee_team_id: string | null;
}

const PREVIOUS_ROUND: Partial<Record<MatchType, MatchType>> = {
  round_16: 'round_32', quarter: 'round_16', semi: 'quarter', final: 'semi', third_place: 'semi',
};

/** Durée proposée pour un match, échauffement et changement d'équipes compris. */
export function suggestDuration(bestOf: BestOf): number {
  return bestOf === 3 ? 45 : 20;
}

/** Matchs dont dépendent les équipes de celui-ci (tours précédents du tableau). */
function getFeeders(match: MatchWithTeams, matches: MatchWithTeams[]): MatchWithTeams[] {
  const previous = match.bracket && PREVIOUS_ROUND[match.match_type];
  if (!previous) return [];
  return matches.filter((m) => m.bracket === match.bracket && m.match_type === previous
    && (match.match_type === 'third_place'
      || Math.floor((m.bracket_position ?? 0) / 2) === match.bracket_position));
}

/** Équipes qui joueront peut-être ce match : les siennes, ou celles des tours précédents. */
function getPossibleTeams(match: MatchWithTeams, matches: MatchWithTeams[]): string[] {
  const known = match.match_teams.map((mt) => mt.team_id);
  if (known.length >= 2) return known;
  return [...new Set([
    ...known,
    ...getFeeders(match, matches).flatMap((m) => getPossibleTeams(m, matches)),
  ])];
}

/**
 * Répartit les matchs non joués sur les terrains.
 * - une équipe n'est jamais attendue à deux endroits en même temps, arbitrage compris ;
 * - elle évite de jouer trois matchs de suite ;
 * - l'arbitrage tourne entre les équipes qui ne jouent pas : celle qui a le moins arbitré passe d'abord ;
 * - en phase finale, seule une équipe encore sur place arbitre : les éliminées sont souvent parties ;
 * - la finale se joue en dernier.
 */
export function planSchedule(matches: MatchWithTeams[], courts: number, referees: boolean): PlannedSlot[] {
  const toPlan = matches.filter((m) => m.status !== 'finished');
  const possible = new Map(toPlan.map((m) => [m.id, getPossibleTeams(m, matches)]));
  const teams = [...new Set(matches.flatMap((m) => m.match_teams.map((mt) => mt.team_id)))];

  // Les arbitrages déjà faits comptent dans l'équilibre
  const duties = new Map(teams.map((id) => [id, 0]));
  for (const m of matches) {
    if (m.status === 'finished' && m.referee_team_id) {
      duties.set(m.referee_team_id, (duties.get(m.referee_team_id) ?? 0) + 1);
    }
  }

  const waitsFor = new Map(toPlan.map((m) => {
    const isLast = m.bracket === 'main' && m.match_type === 'final';
    const before = isLast ? toPlan.filter((o) => o.id !== m.id) : getFeeders(m, toPlan);
    return [m.id, before.map((o) => o.id)];
  }));
  // Nombre de tours restant derrière un match : les tableaux avancent par les premiers tours
  const depth = (m: MatchWithTeams): number => {
    const next = toPlan.filter((o) => o.bracket === m.bracket && m.bracket && PREVIOUS_ROUND[o.match_type] === m.match_type);
    return next.length > 0 ? 1 + Math.max(...next.map(depth)) : 0;
  };
  const depths = new Map(toPlan.map((m) => [m.id, depth(m)]));

  // Présence certaine : l'équipe a un match déjà connu à venir, ou vient d'en jouer un
  const isPresent = (id: string, slot: number) => toPlan.some((m) =>
    m.match_teams.some((mt) => mt.team_id === id) && (slotOf.get(m.id) ?? Infinity) >= slot - 1);

  const planned: PlannedSlot[] = [];
  const slotOf = new Map<string, number>();
  const playedIn = new Map<string, Set<number>>(teams.map((id) => [id, new Set()]));
  let remaining = [...toPlan];

  for (let slot = 0; remaining.length > 0; slot++) {
    const played = (id: string, at: number) => playedIn.get(id)?.has(at) ?? false;
    const matchesLeft = (id: string) => remaining.filter((m) => possible.get(m.id)!.includes(id)).length;
    const lastPlayed = (id: string) => Math.max(-3, ...(playedIn.get(id) ?? []));

    const ready = remaining
      .filter((m) => waitsFor.get(m.id)!.every((id) => (slotOf.get(id) ?? Infinity) < slot))
      .map((match) => {
        const ids = possible.get(match.id)!;
        const sum = (f: (id: string) => number) => ids.reduce((total, id) => total + f(id), 0) / Math.max(1, ids.length);
        return {
          match,
          tired: ids.some((id) => played(id, slot - 1) && played(id, slot - 2)),
          depth: depths.get(match.id)!,
          // Les équipes qui ont le plus de matchs à jouer passent d'abord, puis les plus reposées
          urgency: sum(matchesLeft) * 2 + sum((id) => Math.min(3, slot - lastPlayed(id))),
        };
      })
      .sort((a, b) => Number(a.tired) - Number(b.tired) || b.depth - a.depth || b.urgency - a.urgency
        || (a.match.match_number ?? 0) - (b.match.match_number ?? 0));

    const busy = new Set<string>();
    const chosen: MatchWithTeams[] = [];
    for (const { match } of ready) {
      if (chosen.length === courts) break;
      const ids = possible.get(match.id)!;
      if (ids.some((id) => busy.has(id))) continue;
      ids.forEach((id) => busy.add(id));
      chosen.push(match);
    }

    for (const id of busy) playedIn.get(id)?.add(slot);
    for (const match of chosen) slotOf.set(match.id, slot);
    chosen.forEach((match, index) => {
      const candidates = referees
        ? teams.filter((id) => !busy.has(id) && (!match.bracket || isPresent(id, slot)))
        : [];
      candidates.sort((a, b) => duties.get(a)! - duties.get(b)! || lastPlayed(a) - lastPlayed(b));
      const referee = candidates[0] ?? null;
      if (referee) {
        busy.add(referee);
        duties.set(referee, duties.get(referee)! + 1);
      }
      planned.push({ match_id: match.id, court: index + 1, slot, referee_team_id: referee });
    });
    remaining = remaining.filter((m) => !slotOf.has(m.id));
  }
  return planned;
}

/** « 9:30 » ou « 09h30 » → minutes depuis minuit, null si l'heure est invalide. */
export function parseTime(value: string): number | null {
  const found = value.trim().match(/^(\d{1,2})[:hH](\d{2})/);
  if (!found) return null;
  const [hours, minutes] = [Number(found[1]), Number(found[2])];
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function formatMinutes(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

/** Heure de début de chaque créneau, en minutes. Aucun match ne déborde sur la pause. */
export function getSlotTimes(slotCount: number, settings: ScheduleSettings): number[] {
  const breakStart = settings.break_start ? parseTime(settings.break_start) : null;
  const breakEnd = breakStart === null ? 0 : breakStart + settings.break_minutes;
  const times: number[] = [];
  let time = parseTime(settings.start) ?? 0;
  for (let i = 0; i < slotCount; i++) {
    if (breakStart !== null && time < breakEnd && time + settings.duration > breakStart) time = breakEnd;
    times.push(time);
    time += settings.duration;
  }
  return times;
}

/** Date du tournoi (« 2027-06-12 ») + minutes → instant, à l'heure du téléphone. */
export function toInstant(date: string, minutes: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, 0, minutes).toISOString();
}

/** Heure affichée d'un match, « 10:20 ». */
export function formatMatchTime(scheduledTime: string): string {
  const date = new Date(scheduledTime);
  return formatMinutes(date.getHours() * 60 + date.getMinutes());
}

/** « 10:20 · Terrain 2 », ou null si le match n'est pas planifié. */
export function describeSlot(match: Pick<MatchWithTeams, 'scheduled_time' | 'court_number'>): string | null {
  if (!match.scheduled_time) return null;
  return `${formatMatchTime(match.scheduled_time)} · Terrain ${match.court_number ?? '?'}`;
}

/** Ordre du planning : heure, puis terrain. Les matchs non planifiés viennent après. */
export function compareSchedule(a: MatchWithTeams, b: MatchWithTeams): number {
  const time = (m: MatchWithTeams) => (m.scheduled_time ? Date.parse(m.scheduled_time) : Infinity);
  if (time(a) !== time(b)) return time(a) - time(b);
  return Number(a.court_number ?? 0) - Number(b.court_number ?? 0)
    || (a.match_number ?? 0) - (b.match_number ?? 0);
}

/** Nombre d'arbitrages par équipe, le plus petit et le plus grand. */
export function getRefereeSpread(matches: MatchWithTeams[], planned: PlannedSlot[]) {
  const teams = new Set(matches.flatMap((m) => m.match_teams.map((mt) => mt.team_id)));
  const counts = new Map([...teams].map((id) => [id, 0]));
  const done = matches.filter((m) => m.status === 'finished').map((m) => m.referee_team_id);
  for (const id of [...done, ...planned.map((p) => p.referee_team_id)]) {
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const values = [...counts.values()];
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    missing: planned.filter((p) => !p.referee_team_id).length,
  };
}
