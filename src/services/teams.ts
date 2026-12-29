// src/services/teams.ts
import { supabase } from './supabase';
import { Team, TeamMember, CreateTeamData, UpdateTeamData } from '@/types';

export const teamsService = {
  // Récupérer toutes les équipes du user
  async getMyTeams(): Promise<Team[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    const { data, error } = await supabase
      .from('teams')
      .select(`
        *,
        team_members (
          id,
          user_id,
          role,
          is_active,
          joined_at
        )
      `)
      .eq('captain_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  // Récupérer une équipe par ID
  async getTeamById(teamId: string): Promise<Team> {
    const { data, error } = await supabase
      .from('teams')
      .select(`
        *,
        team_members (
          id,
          user_id,
          role,
          is_active,
          joined_at
        )
      `)
      .eq('id', teamId)
      .single();

    if (error) throw error;
    return data;
  },

  // Créer une équipe
  // Créer une équipe
  async createTeam(teamData: CreateTeamData): Promise<Team> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    // 1. Créer l'équipe
    const { data: team, error: teamError } = await supabase
      .from('teams')
      .insert({
        captain_id: user.id,
        team_name: teamData.team_name,
        team_level: teamData.team_level || 'intermediate',
      })
      .select()
      .single();

    if (teamError) throw teamError;

    // 2. Ajouter le capitaine comme membre
    const { error: captainError } = await supabase
      .from('team_members')
      .insert({
        team_id: team.id,
        user_id: user.id,
        role: 'captain',
      });

    if (captainError) throw captainError;

    // 3. Ajouter les noms des joueurs dans team_players
    if (teamData.members && teamData.members.length > 0) {
      const playersToInsert = teamData.members.map(name => ({
        team_id: team.id,
        player_name: name,
      }));

      const { error: playersError } = await supabase
        .from('team_players')
        .insert(playersToInsert);

      if (playersError) throw playersError;
    }

    return team;
  },

  // Mettre à jour une équipe
  async updateTeam(teamId: string, updates: UpdateTeamData): Promise<Team> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    // Vérifier que l'user est le capitaine
    const { data: team } = await supabase
      .from('teams')
      .select('captain_id')
      .eq('id', teamId)
      .single();

    if (team?.captain_id !== user.id) {
      throw new Error('Seul le capitaine peut modifier l\'équipe');
    }

    const { data, error } = await supabase
      .from('teams')
      .update(updates)
      .eq('id', teamId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Supprimer une équipe
  async deleteTeam(teamId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    // Vérifier que l'user est le capitaine
    const { data: team } = await supabase
      .from('teams')
      .select('captain_id')
      .eq('id', teamId)
      .single();

    if (team?.captain_id !== user.id) {
      throw new Error('Seul le capitaine peut supprimer l\'équipe');
    }

    const { error } = await supabase
      .from('teams')
      .delete()
      .eq('id', teamId);

    if (error) throw error;
  },

  // Code d'invitation, lisible seulement par les membres de l'équipe
  async getInviteCode(teamId: string): Promise<string | null> {
    const { data, error } = await supabase
      .from('team_invites')
      .select('code')
      .eq('team_id', teamId)
      .maybeSingle();

    if (error) throw error;
    return data?.code ?? null;
  },

  async generateInviteCode(teamId: string): Promise<string> {
    const { data, error } = await supabase.rpc('generate_invite_code', { p_team_id: teamId });
    if (error) throw error;
    return data;
  },

  async joinTeamByCode(code: string): Promise<{ team: Team; alreadyMember: boolean }> {
    const { data, error } = await supabase.rpc('join_team_by_code', { p_code: code.trim() });
    if (error) throw error;
    return { team: data.team, alreadyMember: data.already_member };
  },

  async getTeamWithMembers(teamId: string): Promise<{
    players: any[];
    members: TeamMember[];
  }> {
    const [playersResult, membersResult] = await Promise.all([
      supabase.from('team_players').select('*').eq('team_id', teamId),
      supabase
        .from('team_members')
        .select('*, profiles(first_name, last_name, avatar_url)')
        .eq('team_id', teamId)
        .eq('is_active', true),
    ]);
    return {
      players: playersResult.data ?? [],
      members: membersResult.data ?? [],
    };
  },

  // Retirer un membre
  async removeMember(teamId: string, memberId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    // Vérifier que l'user est le capitaine
    const { data: team } = await supabase
      .from('teams')
      .select('captain_id')
      .eq('id', teamId)
      .single();

    if (team?.captain_id !== user.id) {
      throw new Error('Seul le capitaine peut retirer des membres');
    }

    const { error } = await supabase
      .from('team_members')
      .delete()
      .eq('id', memberId);

    if (error) throw error;
  },
};