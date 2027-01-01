// src/navigation/openNotification.ts
import type { PushData } from '@/services/push';

type Navigate = (screen: string, params: object) => void;

/** Ouvre l'écran dont parle une notification, reçue dans l'appli ou sur le téléphone. */
export function openNotification(navigate: Navigate, { type, tournament_id, team_id }: PushData) {
  if (type === 'team_search') {
    if (tournament_id) navigate('TeamSearch', { tournamentId: tournament_id });
  } else if (type === 'registration' || type === 'tournament_full' || type === 'withdrawal') {
    if (tournament_id) navigate('ClubTournamentDetail', { tournamentId: tournament_id });
  } else if (type === 'referee_score') {
    if (tournament_id) navigate('ClubMatchManagement', { tournamentId: tournament_id });
  } else if (tournament_id && team_id) {
    navigate('TournamentMatches', { tournamentId: tournament_id, teamId: team_id });
  }
}
