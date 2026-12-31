// src/types/index.ts

export type UserType = 'player' | 'club';

export type TournamentType = 'beach' | 'green' | 'indoor';
export type TournamentFormat = '2x2' | '4x4' | '6x6';
export type TournamentGender = 'male' | 'female' | 'mixed';
export type TournamentStatus = 'draft' | 'open' | 'full' | 'ongoing' | 'finished' | 'cancelled';
/** Du plus faible au plus fort, voir src/utils/levels.ts */
export type SkillLevel = 'beginner' | 'casual' | 'intermediate' | 'confirmed' | 'advanced' | 'expert' | 'elite';
export type TeamLevel = SkillLevel;
export type PaymentMethod = 'onsite' | 'online' | 'both';


export interface Profile {
  id: string;
  email: string;
  user_type: UserType;
  first_name?: string;
  last_name?: string;
  phone?: string;
  avatar_url?: string;
  /** Ancien niveau général, remplacé par format_levels */
  skill_level?: SkillLevel;
  format_levels?: Partial<Record<TournamentFormat, SkillLevel>>;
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
  description: string | null;
  tournament_date: string;
  start_time: string;
  end_time: string | null;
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
  payment_method: PaymentMethod; 
  registration_deadline: string;
  schedule_settings?: ScheduleSettings | null;
  created_at: string;
  updated_at: string;

  // Relations
  clubs: Club;
  registrations: Registration[];
}

export interface Registration {
  id: string;
  tournament_id: string;
  team_id: string;
  registered_at: string;
  payment_status: PaymentStatus;
  amount_paid?: number;
  is_confirmed: boolean;
  pool_number?: number;
  final_rank?: number;
  // Relations
  tournaments?: Tournament;
  teams?: Team;
}

export type PaymentStatus = 'pending' | 'paid' | 'refunded';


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

// Basé sur la table `matches`
export type MatchType = 'pool' | 'round_32' | 'round_16' | 'quarter' | 'semi' | 'final' | 'third_place';
export type MatchStatus = 'scheduled' | 'ongoing' | 'finished' | 'cancelled';

export type ScoreFormat = '21_sec' | '25_sec' | '25_advantage';
/** 1 = un seul set, 3 = deux sets gagnants */
export type BestOf = 1 | 3;
/** Points de l'équipe A puis de l'équipe B */
export type SetScore = [number, number];
export type BracketName = 'main' | 'consolation';

export interface Pool {
  id: string;
  tournament_id: string;
  phase: 1 | 2;
  pool_name: string;
  pool_rank_start: number;
  score_format: ScoreFormat;
  best_of: BestOf;
  created_at: string;
}

export interface PoolTeam {
  id: string;
  pool_id: string;
  team_id: string;
}

export interface Standing {
  team_id: string;
  team_name: string;
  pool_id?: string;
  wins: number;
  losses: number;
  sets_for: number;
  sets_against: number;
  points_for: number;
  points_against: number;
  rank?: number;
}

export interface Match {
  id: string;
  tournament_id: string;
  match_type: MatchType;
  round_number: number | null;
  match_number: number | null;
  court_number: string | null;
  pool_name: string | null;
  scheduled_time: string | null;
  status: MatchStatus;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;

  // Ajouts Semaine 5
  pool_id?: string;
  score_format?: ScoreFormat;
  best_of: BestOf;

  // Tableau final (vides pour un match de poule)
  bracket: BracketName | null;
  bracket_position: number | null;

  /** Équipe qui arbitre (vide si le club s'en charge) */
  referee_team_id?: string | null;
  /** Score du match en cours, compté par l'arbitre */
  live_sets?: SetScore[] | null;
  /** Joueur qui compte les points : les autres membres de son équipe sont bloqués */
  referee_user_id?: string | null;

  // Relations
  match_teams?: MatchTeam[];
}

/** Réglages du planning, gardés avec le tournoi */
export interface ScheduleSettings {
  courts: number;
  /** « 09:00 » */
  start: string;
  /** Minutes entre deux débuts de match sur un terrain */
  duration: number;
  /** « 12:00 », ou null sans pause */
  break_start: string | null;
  break_minutes: number;
  /** Les équipes qui ne jouent pas arbitrent à tour de rôle */
  referees: boolean;
  /** L'équipe qui arbitre envoie le score depuis l'application */
  referee_scoring?: boolean;
}

// Basé sur la table `match_teams`
export type MatchSide = 'team_a' | 'team_b';

export interface MatchTeam {
  id: string;
  match_id: string;
  team_id: string;
  side: MatchSide;
  score_set1: number | null;
  score_set2: number | null;
  score_set3: number | null;
  final_score: number;
  is_winner: boolean;
}

export interface MatchTeamWithTeam extends MatchTeam {
  teams: Team;
}

export interface MatchWithTeams extends Match {
  match_teams: MatchTeamWithTeam[];
}

export interface PoolWithDetails extends Pool {
  teams: Team[];
  matches: MatchWithTeams[];
  standings: Standing[];
}

// ─── Recherche d'équipe ─────────────────────────────────────────────────────
export type PlayerPosition = 'any' | 'setter' | 'hitter' | 'middle' | 'libero';

/** Joueur seul qui cherche une équipe pour un tournoi */
export interface PlayerSearch {
  id: string;
  tournament_id: string;
  user_id: string;
  player_name: string;
  level: TeamLevel | null;
  position: PlayerPosition | null;
  message: string | null;
  created_at: string;
}

/** Équipe inscrite à qui il manque des joueurs */
export interface TeamOpening {
  id: string;
  tournament_id: string;
  team_id: string;
  spots: number;
  level: TeamLevel | null;
  message: string | null;
  created_at: string;
  teams?: Pick<Team, 'team_name' | 'team_level'>;
}

/** « request » : le joueur demande. « invite » : le capitaine invite. */
export interface JoinRequest {
  id: string;
  tournament_id: string;
  team_id: string;
  user_id: string;
  kind: 'request' | 'invite';
  player_name: string;
  level: TeamLevel | null;
  position: PlayerPosition | null;
  created_at: string;
  teams?: Pick<Team, 'team_name'>;
}

// Basé sur la table `notifications`
export type NotificationType =
  | 'tournament_reminder'
  | 'new_tournament'
  | 'result'
  | 'cancellation'
  | 'payment_confirmed'
  | 'team_invite'
  | 'schedule'
  | 'next_match'
  | 'team_search'
  | 'match_soon'
  | 'registration'
  | 'tournament_full'
  | 'withdrawal'
  | 'referee_score';

export interface Notification {
  id: string;
  user_id: string;
  notification_type: NotificationType;
  title: string;
  message: string;
  is_read: boolean;
  metadata: Record<string, any>;
  created_at: string;
}

// ─── Filtres pour la recherche de tournois ─────────────────────────────────
export interface TournamentFilters {
  type?: TournamentType;
  minDate?: string;
  maxDate?: string;
  minPrice?: number;
  maxPrice?: number;
  gender?: TournamentGender;
  maxDistance?: number;
  userLatitude?: number;
  userLongitude?: number;
}

// ─── Données nécessaires pour s'inscrire à un tournoi ───────────────────────
export interface CreateRegistrationData {
  tournament_id: string;
  team_id: string;
}

// ─── Profil utilisateur enrichi ───────────────────────────────────────────────
export interface PlayerStats {
  tournamentsPlayed: number;
  victories: number;
  podiums: number;
}

export interface TournamentHistoryEntry {
  registrationId: string;
  tournamentId: string;
  tournamentName: string;
  tournamentDate: string;
  teamName: string;
  finalRank?: number;
}
