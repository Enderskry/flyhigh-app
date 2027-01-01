// src/services/tournaments.ts
import { getCurrentUser, supabase } from './supabase';
import { Tournament, TournamentFilters, Registration, CreateRegistrationData } from '@/types/index';

export const tournamentsService = {
  /**
   * Récupérer tous les tournois ouverts
   */
  async getTournaments(filters?: TournamentFilters): Promise<Tournament[]> {
    let query = supabase
      .from('tournaments')
      .select(`
        *,
        club:clubs(id, club_name, contact_email, contact_phone)
      `)
      .in('status', ['open', 'full'])
      .order('tournament_date', { ascending: true });

    // Filtres
    if (filters?.type) {
      query = query.eq('tournament_type', filters.type);
    }
    if (filters?.minDate) {
      query = query.gte('tournament_date', filters.minDate);
    }
    if (filters?.maxDate) {
      query = query.lte('tournament_date', filters.maxDate);
    }
    if (filters?.minPrice !== undefined) {
      query = query.gte('price', filters.minPrice);
    }
    if (filters?.maxPrice !== undefined) {
      query = query.lte('price', filters.maxPrice);
    }
    if (filters?.gender) {
      query = query.eq('gender', filters.gender);
    }

    const { data, error } = await query;

    if (error) throw error;
    return data || [];
  },

  /**
   * Récupérer un tournoi par ID
   */
  async getTournamentById(id: string): Promise<Tournament | null> {
    const { data, error } = await supabase
      .from('tournaments')
      .select(`
        *,
        clubs(id, club_name, contact_email, contact_phone),
        registrations(
          id,
          team_id,
          payment_status,
          is_confirmed,
          teams:team_id(id, team_name, team_level, captain_id)
        )
      `)
      .eq('id', id)
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Rechercher des tournois par nom ou ville
   */
  async searchTournaments(searchTerm: string): Promise<Tournament[]> {
    const { data, error } = await supabase
      .from('tournaments')
      .select(`
        *,
        club:clubs(id, club_name, contact_email, contact_phone)
      `)
      .or(`title.ilike.%${searchTerm}%,venue_name.ilike.%${searchTerm}%,venue_address.ilike.%${searchTerm}%`)
      .in('status', ['open', 'full'])
      .order('tournament_date', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  /**
   * Récupérer les tournois à proximité (utilise latitude/longitude)
   */
  async getNearbyTournaments(
    latitude: number,
    longitude: number,
    radiusKm: number = 50
  ): Promise<Tournament[]> {
    const { data, error } = await supabase
      .from('tournaments')
      .select(`
        *,
        club:clubs(id, club_name, contact_email, contact_phone)
      `)
      .in('status', ['open', 'full'])
      .order('tournament_date', { ascending: true });

    if (error) throw error;
    if (!data) return [];

    // Filtrer par distance côté client
    return data.filter(tournament => {
      const distance = calculateDistance(
        latitude,
        longitude,
        tournament.latitude,
        tournament.longitude
      );
      return distance <= radiusKm;
    });
  },
};

export const registrationsService = {
  /**
   * Récupérer mes inscriptions
   */
  async getMyRegistrations(): Promise<Registration[]> {
    const user = await getCurrentUser();
    if (!user) throw new Error('Non authentifié');

    const [{ data: captainTeams, error: captainError }, { data: memberRows, error: memberError }] = await Promise.all([
      supabase.from('teams').select('id').eq('captain_id', user.id),
      supabase.from('team_members').select('team_id').eq('user_id', user.id).eq('is_active', true),
    ]);

    if (captainError || memberError) throw captainError ?? memberError;

    const teamIds = [
      ...((captainTeams ?? []).map((t: any) => t.id)),
      ...((memberRows ?? []).map((r: any) => r.team_id)),
    ].filter((id, i, arr) => arr.indexOf(id) === i);

    if (teamIds.length === 0) return [];

    const { data, error } = await supabase
      .from('registrations')
      .select(`
        *,
        tournament:tournaments(*,club:clubs(id, club_name, contact_email)),
        team:team_id(id, team_name, team_level, captain_id)
      `)
      .in('team_id', teamIds)
      .order('registered_at', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  /**
   * Vérifie, avec des données fraîches, que le tournoi accepte encore des inscriptions.
   * La base fait la même vérification (trigger check_registration) : celle-ci évite
   * surtout de créer une équipe pour rien.
   */
  async assertRegistrationOpen(tournamentId: string): Promise<void> {
    const { data, error } = await supabase
      .from('tournaments')
      .select('status, max_teams, current_teams, registration_deadline')
      .eq('id', tournamentId)
      .single();

    if (error) throw error;
    if (data.status === 'full' || data.current_teams >= data.max_teams) {
      throw new Error('Ce tournoi est complet');
    }
    if (data.status !== 'open') {
      throw new Error('Les inscriptions sont fermées');
    }
    if (data.registration_deadline && new Date(data.registration_deadline) < new Date()) {
      throw new Error("La date limite d'inscription est dépassée");
    }
  },

  /**
   * Inscrire une équipe (nouvelle ou existante) à un tournoi
   */
  async registerToTournament(data: CreateRegistrationData): Promise<void> {
    await registrationsService.assertRegistrationOpen(data.tournament_id);

    const { data: existing, error: existingError } = await supabase
      .from('registrations')
      .select('id')
      .eq('tournament_id', data.tournament_id)
      .eq('team_id', data.team_id)
      .limit(1);

    if (existingError) throw existingError;
    if (existing && existing.length > 0) {
      throw new Error('Cette équipe est déjà inscrite à ce tournoi');
    }

    const { error } = await supabase
      .from('registrations')
      .insert({
        tournament_id: data.tournament_id,
        team_id: data.team_id,
        payment_status: 'pending',
        is_confirmed: true,
      });

    if (error) throw error;
  },

  /**
   * Annuler une inscription
   */
  async cancelRegistration(tournamentId: string, teamId: string): Promise<void> {
    const { data, error } = await supabase
      .from('registrations')
      .delete()
      .eq('tournament_id', tournamentId)
      .eq('team_id', teamId)
      .select('id');

    if (error) throw error;
    // Une suppression refusée par les droits ne renvoie pas d'erreur, juste aucune ligne
    if (!data?.length) throw new Error('Désinscription impossible');
  },
};

// Helper : Calcul de distance entre 2 points (formule Haversine)
function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Rayon de la Terre en km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(degrees: number): number {
  return degrees * (Math.PI / 180);
}