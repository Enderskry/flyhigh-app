// src/hooks/useMatchesRealtime.ts
import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '@/services/supabase';
import { Match, MatchWithTeams } from '@/types';

/**
 * Suit les matchs d'un tournoi en direct, tant que l'écran est affiché.
 * Un point marqué ne change que le match concerné (onLive) ;
 * les autres changements rechargent tout (onReload), une seule fois s'ils arrivent ensemble.
 */
export function useMatchesRealtime(
  tournamentId: string, onReload: () => void, onLive: (match: Match) => void
) {
  const handlers = useRef({ onReload, onLive });
  handlers.current = { onReload, onLive };

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const channel = supabase
        .channel(`tournament_matches_${tournamentId}`)
        .on('postgres_changes', {
          event: '*', schema: 'public', table: 'matches', filter: `tournament_id=eq.${tournamentId}`,
        }, (payload) => {
          const match = payload.new as Match;
          if (payload.eventType === 'UPDATE' && match.status === 'ongoing') {
            handlers.current.onLive(match);
            return;
          }
          clearTimeout(timer);
          timer = setTimeout(() => handlers.current.onReload(), 500);
        })
        .subscribe();

      return () => {
        clearTimeout(timer);
        supabase.removeChannel(channel);
      };
    }, [tournamentId])
  );
}

/** Reporte l'état d'un match en direct dans une liste déjà chargée. */
export function applyLive(matches: MatchWithTeams[], live: Match): MatchWithTeams[] {
  return matches.map((m) => (m.id === live.id
    ? {
      ...m, status: live.status, live_sets: live.live_sets, scheduled_time: live.scheduled_time,
      court_number: live.court_number, referee_team_id: live.referee_team_id,
      referee_user_id: live.referee_user_id,
    }
    : m));
}
