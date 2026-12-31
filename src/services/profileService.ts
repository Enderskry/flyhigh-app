// src/services/profileService.ts
import * as ImagePicker from 'expo-image-picker';
import { decode } from 'base64-arraybuffer';
import { supabase } from './supabase';
import type { PlayerStats, Profile, TournamentHistoryEntry } from '@/types';

export const profileService = {
  async updateProfile(userId: string, data: {
    first_name: string;
    last_name: string;
    skill_level?: null;
    format_levels?: Profile['format_levels'];
  }): Promise<void> {
    const { error } = await supabase
      .from('profiles')
      .update(data)
      .eq('id', userId);
    if (error) throw error;
  },

  async uploadAvatar(userId: string): Promise<string | null> {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return null;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });

    if (result.canceled || !result.assets[0]?.base64) return null;

    const base64 = result.assets[0].base64;
    const filePath = `${userId}/${userId}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, decode(base64), {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ avatar_url: data.publicUrl })
      .eq('id', userId);

    if (updateError) throw updateError;

    return data.publicUrl;
  },

  async getPlayerStats(userId: string): Promise<PlayerStats> {
    const { data: memberships, error: memberError } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (memberError) throw memberError;
    if (!memberships || memberships.length === 0) {
      return { tournamentsPlayed: 0, victories: 0, podiums: 0 };
    }

    const teamIds = memberships.map(m => m.team_id);

    const { data: registrations, error } = await supabase
      .from('registrations')
      .select('final_rank')
      .in('team_id', teamIds)
      .eq('is_confirmed', true)
      .not('final_rank', 'is', null);

    if (error) throw error;

    return (registrations ?? []).reduce<PlayerStats>(
      (acc, r) => ({
        tournamentsPlayed: acc.tournamentsPlayed + 1,
        victories: acc.victories + (r.final_rank === 1 ? 1 : 0),
        podiums: acc.podiums + ((r.final_rank ?? 99) <= 3 ? 1 : 0),
      }),
      { tournamentsPlayed: 0, victories: 0, podiums: 0 }
    );
  },

  async getTournamentHistory(userId: string): Promise<TournamentHistoryEntry[]> {
    const { data: memberships, error: memberError } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (memberError) throw memberError;
    if (!memberships || memberships.length === 0) return [];

    const teamIds = memberships.map(m => m.team_id);

    const { data: registrations, error: regError } = await supabase
      .from('registrations')
      .select('id, tournament_id, team_id, final_rank, tournaments(title, tournament_date), teams(team_name)')
      .in('team_id', teamIds)
      .eq('is_confirmed', true)
      .not('final_rank', 'is', null)
      .order('registered_at', { ascending: false })
      .limit(5);

    if (regError) throw regError;

    return (registrations ?? []).map(r => {
      const tournament = r.tournaments as any;
      const team = r.teams as any;
      return {
        registrationId: r.id,
        tournamentId: r.tournament_id,
        tournamentName: tournament?.title ?? 'Tournoi',
        tournamentDate: tournament?.tournament_date ?? '',
        teamName: team?.team_name ?? '',
        finalRank: r.final_rank ?? undefined,
      };
    });
  },
};
