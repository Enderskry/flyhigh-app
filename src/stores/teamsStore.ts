// src/stores/teamsStore.ts
import { create } from 'zustand';
import { Team } from '@/types';

interface TeamsState {
  teams: Team[];
  selectedTeam: Team | null;
  loading: boolean;
  
  setTeams: (teams: Team[]) => void;
  setSelectedTeam: (team: Team | null) => void;
  setLoading: (loading: boolean) => void;
  addTeam: (team: Team) => void;
  updateTeam: (teamId: string, updates: Partial<Team>) => void;
  removeTeam: (teamId: string) => void;
  clearTeams: () => void;
}

export const useTeamsStore = create<TeamsState>((set) => ({
  teams: [],
  selectedTeam: null,
  loading: false,
  
  setTeams: (teams) => set({ teams }),
  setSelectedTeam: (team) => set({ selectedTeam: team }),
  setLoading: (loading) => set({ loading }),
  
  addTeam: (team) => set((state) => ({ 
    teams: [team, ...state.teams] 
  })),
  
  updateTeam: (teamId, updates) => set((state) => ({
    teams: state.teams.map(team => 
      team.id === teamId ? { ...team, ...updates } : team
    ),
    selectedTeam: state.selectedTeam?.id === teamId 
      ? { ...state.selectedTeam, ...updates } 
      : state.selectedTeam,
  })),
  
  removeTeam: (teamId) => set((state) => ({
    teams: state.teams.filter(team => team.id !== teamId),
    selectedTeam: state.selectedTeam?.id === teamId ? null : state.selectedTeam,
  })),
  
  clearTeams: () => set({ teams: [], selectedTeam: null }),
}));