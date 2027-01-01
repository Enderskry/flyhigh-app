// src/screens/profile/ProfileScreen.tsx
import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Alert, ActivityIndicator, ScrollView, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { LogOut, Edit2, ChevronRight, Trophy } from 'lucide-react-native';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { authService } from '@/services/auth';
import LoadError from '@/components/ui/LoadError';
import { unregisterPush } from '@/services/push';
import { profileService } from '@/services/profileService';
import { getCurrentUser, supabase } from '@/services/supabase';
import { LevelEmblem } from '@/components/team/LevelBadge';
import { FORMATS, levelLabel, playerLevel } from '@/utils/levels';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import { SCREEN_NAMES } from '@/utils/constants';
import type { Profile, PlayerStats, TournamentHistoryEntry } from '@/types';

function getMedal(rank?: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  if (rank !== undefined) return `${rank}e`;
  return '';
}

function getInitials(firstName?: string, lastName?: string): string {
  const f = firstName?.trim()[0] ?? '';
  const l = lastName?.trim()[0] ?? '';
  return (f + l).toUpperCase() || '?';
}

export default function ProfileScreen({ navigation }: any) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<PlayerStats>({ tournamentsPlayed: 0, victories: 0, podiums: 0 });
  const [history, setHistory] = useState<TournamentHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Au retour sur la page, l'ancien contenu reste affiché pendant la mise à jour
  const loadAll = async () => {
    try {
      const user = await getCurrentUser();
      if (!user) return;

      const profileData = await authService.getProfile(user.id);
      setProfile(profileData);

      if (profileData?.user_type === 'player') {
        const [statsData, historyData] = await Promise.all([
          profileService.getPlayerStats(user.id),
          profileService.getTournamentHistory(user.id),
        ]);
        setStats(statsData);
        setHistory(historyData);
      }
    } catch (error: any) {
      console.error('Erreur chargement profil:', error.message);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { loadAll(); }, []));

  const handleLogout = async () => {
    try {
      await unregisterPush().catch((error) => console.error('Erreur notifications du téléphone :', error));
      await authService.signOut();
    } catch (error: any) {
      Alert.alert('Erreur', error.message);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={commonStyles.container}>
        <LoadError onRetry={() => { setLoading(true); loadAll(); }} />
      </SafeAreaView>
    );
  }

  const isPlayer = profile?.user_type === 'player';

  return (
    <SafeAreaView style={commonStyles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Avatar + nom */}
        <View style={styles.heroSection}>
          {profile?.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarInitials}>
              <Text style={styles.initialsText}>
                {getInitials(profile?.first_name, profile?.last_name)}
              </Text>
            </View>
          )}

          <Text style={styles.name}>
            {profile?.first_name} {profile?.last_name}
          </Text>

          <View style={styles.badgeRow}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {profile?.user_type === 'player' ? '👤 Joueur' : '🏢 Club'}
              </Text>
            </View>
          </View>
          {isPlayer && (
            <View style={styles.levels}>
              {FORMATS.map((f) => {
                const level = playerLevel(profile, f);
                return level && (
                  <View key={f} style={styles.level}>
                    <LevelEmblem level={level} size={52} />
                    <Text style={styles.levelName}>{levelLabel(level)}</Text>
                    <Text style={styles.levelFormat}>{f}</Text>
                  </View>
                );
              })}
            </View>
          )}

          <TouchableOpacity
            style={styles.editButton}
            onPress={() => navigation.navigate(SCREEN_NAMES.EDIT_PROFILE)}
          >
            <Edit2 size={16} color={theme.colors.primary} />
            <Text style={styles.editButtonText}>Modifier le profil</Text>
          </TouchableOpacity>
        </View>

        {/* Stats joueur */}
        {isPlayer && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Statistiques</Text>
            <View style={styles.statsGrid}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.tournamentsPlayed}</Text>
                <Text style={styles.statLabel}>Tournois</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.victories}</Text>
                <Text style={styles.statLabel}>Victoires</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.podiums}</Text>
                <Text style={styles.statLabel}>Podiums</Text>
              </View>
            </View>
          </View>
        )}

        {/* Historique tournois joueur */}
        {isPlayer && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Historique des tournois</Text>
            {history.length === 0 ? (
              <View style={styles.emptyHistory}>
                <Trophy size={32} color={theme.colors.gray[300]} />
                <Text style={styles.emptyHistoryText}>Aucun tournoi pour l'instant</Text>
              </View>
            ) : (
              history.map(entry => (
                <TouchableOpacity
                  key={entry.registrationId}
                  style={styles.historyItem}
                  onPress={() => navigation.navigate('TournamentDetail', { tournamentId: entry.tournamentId })}
                >
                  <View style={styles.historyInfo}>
                    <Text style={styles.historyName} numberOfLines={1}>{entry.tournamentName}</Text>
                    <Text style={styles.historyMeta}>
                      {entry.teamName} • {entry.tournamentDate
                        ? format(new Date(entry.tournamentDate), 'd MMM yyyy', { locale: fr })
                        : ''}
                    </Text>
                  </View>
                  {entry.finalRank !== undefined && (
                    <Text style={styles.historyMedal}>{getMedal(entry.finalRank)}</Text>
                  )}
                  <ChevronRight size={18} color={theme.colors.gray[400]} />
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {/* Infos compte */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Compte</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Email</Text>
            <Text style={styles.infoValue} numberOfLines={1}>{profile?.email}</Text>
          </View>
          <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.infoLabel}>Membre depuis</Text>
            <Text style={styles.infoValue}>
              {profile?.created_at
                ? format(new Date(profile.created_at), 'MMMM yyyy', { locale: fr })
                : '—'}
            </Text>
          </View>
        </View>

        {/* Déconnexion */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <LogOut size={20} color={theme.colors.error} />
          <Text style={styles.logoutText}>Se déconnecter</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: theme.spacing.lg,
    paddingBottom: 100,
  },
  levels: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  level: { alignItems: 'center', minWidth: 64 },
  levelName: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900], marginTop: 4 },
  levelFormat: { fontSize: theme.fontSize.xs, color: theme.colors.gray[600] },
  heroSection: {
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  avatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: theme.spacing.md,
  },
  avatarInitials: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  initialsText: {
    fontSize: 38,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
  name: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  badge: {
    backgroundColor: theme.colors.primary + '20',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.full,
  },
  badgeText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  editButtonText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    ...commonStyles.shadowSm,
  },
  cardTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  statsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: theme.colors.gray[200],
  },
  statValue: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  statLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginTop: 2,
  },
  emptyHistory: {
    alignItems: 'center',
    paddingVertical: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  emptyHistoryText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[400],
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  historyInfo: {
    flex: 1,
  },
  historyName: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  historyMeta: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginTop: 2,
  },
  historyMedal: {
    fontSize: 20,
    marginRight: theme.spacing.xs,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  infoLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
  },
  infoValue: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[800],
    maxWidth: '60%',
    textAlign: 'right',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.white,
    borderWidth: 2,
    borderColor: theme.colors.error,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    marginTop: theme.spacing.sm,
    ...commonStyles.shadowSm,
  },
  logoutText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.error,
  },
});
