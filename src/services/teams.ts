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

  // Ajouter un membre (placeholder pour MVP)
  async addMember(teamId: string, memberName: string): Promise<void> {
    // TODO: Implémenter recherche user + invitation
    // Pour le MVP, on ne fait rien
    console.log('Ajout membre:', memberName, 'à équipe:', teamId);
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