// src/types/index.ts

export type UserType = 'player' | 'club';

export type TournamentType = 'beach' | 'green' | 'indoor';
export type TournamentFormat = '2x2' | '4x4' | '6x6';
export type TournamentGender = 'male' | 'female' | 'mixed';
export type TournamentStatus = 'draft' | 'open' | 'full' | 'ongoing' | 'finished' | 'cancelled';
export type TeamLevel = 'beginner' | 'intermediate' | 'advanced';

export interface Profile {
  id: string;
  email: string;
  user_type: UserType;
  first_name?: string;
  last_name?: string;
  phone?: string;
  avatar_url?: string;
  created_at: string;
  updated_at: string;
}

export interface Club {
  id: string;
  user_id: string;
  club_name: string;
  description?: string;
  address: string;
  latitude: number;
  longitude: number;
  city: string;
  postal_code?: string;
  logo_url?: string;
  contact_email?: string;
  contact_phone?: string;
  is_verified: boolean;
  created_at: string;
}

export interface Tournament {
  id: string;
  club_id: string;
  title: string;
  description?: string;
  tournament_date: string;
  start_time: string;
  end_time?: string;
  venue_name: string;
  venue_address: string;
  latitude: number;
  longitude: number;
  tournament_type: TournamentType;
  format: TournamentFormat;
  gender: TournamentGender;
  price: number;
  max_teams: number;
  current_teams: number;
  status: TournamentStatus;
  payment_method: string;
  registration_deadline?: string;
  created_at: string;
  updated_at: string;
  // Relations
  clubs?: Club;
  distance_km?: number;
}

export interface Team {
  id: string;
  captain_id: string;
  team_name: string;
  team_level?: 'beginner' | 'intermediate' | 'advanced';
  avatar_url?: string;
  tournaments_played: number;
  tournaments_won: number;
  tournaments_podium: number;
  created_at: string;
}

export interface TeamMember {
  id: string;
  team_id: string;
  user_id: string;
  role: 'captain' | 'player';
  is_active: boolean;
  joined_at: string;
}

export interface Registration {
  id: string;
  tournament_id: string;
  team_id: string;
  registered_at: string;
  payment_status: 'pending' | 'paid' | 'refunded';
  amount_paid?: number;
  is_confirmed: boolean;
  pool_number?: number;
  // Relations
  tournaments?: Tournament;
  teams?: Team;
}

export interface Team {
  id: string;
  captain_id: string;
  team_name: string;
  team_level?: TeamLevel;
  avatar_url?: string;
  tournaments_played: number;
  tournaments_won: number;
  tournaments_podium: number;
  created_at: string;
  // Relations
  team_members?: TeamMember[];
}

export interface TeamMember {
  id: string;
  team_id: string;
  user_id: string;
  role: 'captain' | 'player';
  is_active: boolean;
  joined_at: string;
  // Relations
  profiles?: Profile;
}

export interface CreateTeamData {
  team_name: string;
  team_level?: TeamLevel;
  members: string[]; // Noms des joueurs
}

export interface UpdateTeamData {
  team_name?: string;
  team_level?: TeamLevel;
  avatar_url?: string;
}
