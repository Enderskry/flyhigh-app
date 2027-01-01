// src/utils/constants.ts

export const COLORS = {
  primary: '#3D3BDB',
  primaryDark: '#2B2A9E',
  secondary: '#4caf50',
  tertiary: '#ff9800',
  background: '#f5f5f5',
  white: '#ffffff',
  black: '#000000',
  gray: {
    100: '#f5f5f5',
    200: '#e0e0e0',
    300: '#bdbdbd',
    400: '#9e9e9e',
    500: '#757575',
    600: '#616161',
    700: '#424242',
    800: '#333333',
    900: '#212121',
  },
  success: '#4caf50',
  error: '#f44336',
  warning: '#ff9800',
  info: '#2196f3',
};

export const TOURNAMENT_TYPES = {
  beach: { label: 'Beach', emoji: '🏖️', color: '#2196f3' },
  green: { label: 'Green', emoji: '🌱', color: '#4caf50' },
  indoor: { label: 'Salle', emoji: '🏢', color: '#9c27b0' },
};

export const TOURNAMENT_FORMATS = ['2x2', '4x4', '6x6'] as const;
export const TOURNAMENT_GENDERS = [
  { value: 'male', label: 'Masculin' },
  { value: 'female', label: 'Féminin' },
  { value: 'mixed', label: 'Mixte' },
] as const;

export const SCREEN_NAMES = {
  // Auth
  LOGIN: 'Login',
  REGISTER: 'Register',

  // Main Tabs
  HOME: 'Home',
  MY_TOURNAMENTS: 'MyTournaments',
  PROFILE: 'Profile',
  JOIN_TEAM: 'JoinTeam',

  // Tournaments
  TOURNAMENT_DETAIL: 'TournamentDetail',
  CREATE_TOURNAMENT: 'CreateTournament',

  // Teams
  CREATE_TEAM: 'CreateTeam',
  TEAM_DETAIL: 'TeamDetail',

  // Notifications
  NOTIFICATIONS: 'Notifications',

  // Profile
  EDIT_PROFILE: 'EditProfile',
} as const;