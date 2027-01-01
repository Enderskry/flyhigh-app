// src/stores/tournamentsStore.ts
import { create } from 'zustand';
import { Tournament, TournamentFilters } from '@/types/index';
import { tournamentsService } from '@/services/tournaments';

interface TournamentsState {
  tournaments: Tournament[];
  selectedTournament: Tournament | null;
  filters: TournamentFilters;
  loading: boolean;
  failed: boolean;
  
  // Actions
  fetchTournaments: (filters?: TournamentFilters) => Promise<void>;
  searchTournaments: (searchTerm: string) => Promise<void>;
  setFilters: (filters: TournamentFilters) => void;
  setSelectedTournament: (tournament: Tournament | null) => void;
  refreshTournament: (id: string) => Promise<void>;
}

export const useTournamentsStore = create<TournamentsState>((set, get) => ({
  tournaments: [],
  selectedTournament: null,
  filters: {},
  loading: false,
  failed: false,

  fetchTournaments: async (filters?: TournamentFilters) => {
    set({ loading: true });
    try {
      const data = await tournamentsService.getTournaments(filters);
      set({ tournaments: data, filters: filters || {}, failed: false });
    } catch (error) {
      console.error('Erreur chargement tournois:', error);
      set({ failed: true });
    } finally {
      set({ loading: false });
    }
  },

  searchTournaments: async (searchTerm: string) => {
    set({ loading: true });
    try {
      const data = await tournamentsService.searchTournaments(searchTerm);
      set({ tournaments: data });
    } catch (error) {
      console.error('Erreur recherche:', error);
    } finally {
      set({ loading: false });
    }
  },

  setFilters: (filters: TournamentFilters) => {
    set({ filters });
    get().fetchTournaments(filters);
  },

  setSelectedTournament: (tournament: Tournament | null) => {
    set({ selectedTournament: tournament });
  },

  refreshTournament: async (id: string) => {
    try {
      const tournament = await tournamentsService.getTournamentById(id);
      set({ selectedTournament: tournament });
      
      // Mettre à jour aussi dans la liste
      const tournaments = get().tournaments.map(t =>
        t.id === id && tournament ? tournament : t
      );
      set({ tournaments });
    } catch (error) {
      console.error('Erreur refresh tournoi:', error);
    }
  },
}));