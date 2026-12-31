// src/services/teamSearch.ts
// Recherche d'équipe pour un tournoi. Les écritures passent par les fonctions de la base.
import { supabase } from './supabase';
import { JoinRequest, PlayerPosition, PlayerSearch, TeamLevel, TeamOpening } from '@/types';

export const POSITION_LABELS: Record<PlayerPosition, string> = {
  any: 'Tous postes',
  setter: 'Passe',
  hitter: 'Attaque',
  middle: 'Centre',
  libero: 'Libéro',
};

export const LEVEL_LABELS: Record<TeamLevel, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Avancé',
};

export interface MyTournamentTeam {
  id: string;
  team_name: string;
  isCaptain: boolean;
}

/** « Intermédiaire · Passe » */
export function describePlayer({ level, position }: Pick<PlayerSearch, 'level' | 'position'>): string {
  return [level && LEVEL_LABELS[level], position && POSITION_LABELS[position]].filter(Boolean).join(' · ');
}

/** La recherche reste possible pour un tournoi complet : une équipe inscrite peut manquer de joueurs. */
export function isSearchOpen(tournament: { status: string; tournament_date: string }, today: string): boolean {
  return ['open', 'full'].includes(tournament.status) && tournament.tournament_date >= today;
}

const rpc = async (name: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
};

const remove = async (table: string, id: string) => {
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw error;
};

export const teamSearchService = {
  async getPlayers(tournamentId: string): Promise<PlayerSearch[]> {
    const { data, error } = await supabase
      .from('player_searches')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('created_at');
    if (error) throw error;
    return (data ?? []) as PlayerSearch[];
  },

  async getOpenings(tournamentId: string): Promise<TeamOpening[]> {
    const { data, error } = await supabase
      .from('team_openings')
      .select('*, teams(team_name, team_level)')
      .eq('tournament_id', tournamentId)
      .order('created_at');
    if (error) throw error;
    return (data ?? []) as any;
  },

  /** Demandes et invitations qui me concernent (envoyées ou reçues). */
  async getRequests(tournamentId: string): Promise<JoinRequest[]> {
    const { data, error } = await supabase
      .from('join_requests')
      .select('*, teams(team_name)')
      .eq('tournament_id', tournamentId)
      .order('created_at');
    if (error) throw error;
    return (data ?? []) as any;
  },

  /** L'équipe avec laquelle ce joueur est inscrit au tournoi. */
  async getMyTeam(tournamentId: string, userId: string): Promise<MyTournamentTeam | null> {
    const [captain, member] = await Promise.all([
      supabase.from('teams').select('id').eq('captain_id', userId),
      supabase.from('team_members').select('team_id').eq('user_id', userId).eq('is_active', true),
    ]);
    if (captain.error) throw captain.error;
    if (member.error) throw member.error;
    const captainIds = (captain.data ?? []).map((t: any) => t.id);
    const ids = [...new Set([...captainIds, ...(member.data ?? []).map((m: any) => m.team_id)])];
    if (ids.length === 0) return null;

    const { data, error } = await supabase
      .from('registrations')
      .select('team_id, teams:team_id(team_name)')
      .eq('tournament_id', tournamentId)
      .in('team_id', ids);
    if (error) throw error;
    // Avec plusieurs équipes inscrites, celle dont il est capitaine passe avant
    const mine = (data ?? []).find((r: any) => captainIds.includes(r.team_id)) ?? data?.[0];
    if (!mine) return null;
    return {
      id: mine.team_id,
      team_name: (mine.teams as any)?.team_name ?? 'ton équipe',
      isCaptain: captainIds.includes(mine.team_id),
    };
  },

  lookForTeam: (tournamentId: string, level: TeamLevel, position: PlayerPosition, message: string) =>
    rpc('look_for_team', { p_tournament_id: tournamentId, p_level: level, p_position: position, p_message: message }),

  lookForPlayers: (tournamentId: string, teamId: string, spots: number, level: TeamLevel | null, message: string) =>
    rpc('look_for_players', {
      p_tournament_id: tournamentId, p_team_id: teamId, p_spots: spots, p_level: level, p_message: message,
    }),

  stopPlayerSearch: (id: string) => remove('player_searches', id),
  stopOpening: (id: string) => remove('team_openings', id),
  /** Retire une demande ou une invitation que j'ai envoyée. */
  cancelRequest: (id: string) => remove('join_requests', id),

  askToJoin: (openingId: string) => rpc('ask_to_join', { p_opening_id: openingId }),
  invite: (searchId: string) => rpc('invite_player', { p_search_id: searchId }),
  answer: (requestId: string, accept: boolean) =>
    rpc('answer_join_request', { p_request_id: requestId, p_accept: accept }),

  /** Le club forme une équipe et l'inscrit. Le premier joueur est capitaine. */
  groupPlayers: (tournamentId: string, teamName: string, searchIds: string[]) =>
    rpc('group_players', { p_tournament_id: tournamentId, p_team_name: teamName, p_search_ids: searchIds }),

  leaveTeam: (teamId: string) => rpc('leave_team', { p_team_id: teamId }),
};
