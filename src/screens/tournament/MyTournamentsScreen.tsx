// src/screens/tournament/MyTournamentsScreen.tsx
import React, { useEffect, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Calendar, MapPin, Users, Trophy, ChevronRight } from 'lucide-react-native';
import NotificationBell from '@/components/ui/NotificationBell';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

import { registrationsService } from '@/services/tournaments';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '@/services/supabase';

export default function MyTournamentsScreen({ navigation }: any) {
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadRegistrations();
    }, [])
  );

  useEffect(() => {
    let userId: string | null = null;

    const setup = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      userId = user?.id ?? null;
      await loadRegistrations();

      // Nouvelle inscription de mon équipe à un tournoi
      const regSub = supabase
        .channel('my_registrations')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'registrations' }, () => {
          loadRegistrations();
        })
        .subscribe();

      // Je rejoins une équipe via code → mon équipe est peut-être déjà inscrite
      const memberSub = userId
        ? supabase
            .channel('my_team_membership')
            .on('postgres_changes', {
              event: 'INSERT',
              schema: 'public',
              table: 'team_members',
              filter: `user_id=eq.${userId}`,
            }, () => {
              loadRegistrations();
            })
            .subscribe()
        : null;

      return () => {
        supabase.removeChannel(regSub);
        if (memberSub) supabase.removeChannel(memberSub);
      };
    };

    let cleanup: (() => void) | undefined;
    setup().then((fn) => { cleanup = fn; });
    return () => { cleanup?.(); };
  }, []);

  const loadRegistrations = async () => {
    try {
      const data = await registrationsService.getMyRegistrations();
      setRegistrations(data);
    } catch (error) {
      console.error('Erreur chargement inscriptions:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadRegistrations();
  };

  const handleTournamentPress = (registration: any) => {
    // Navigation vers détail tournoi avec accès à l'équipe
    navigation.navigate('TournamentDetail', {
      tournamentId: registration.tournament_id,
      registrationId: registration.id,
    });
  };

  const handleTeamPress = (registration: any) => {
    // Navigation directe vers l'équipe
    navigation.navigate('TeamDetail', {
      teamId: registration.team_id,
      tournamentId: registration.tournament_id,      
    });
  };

  const renderRegistrationCard = ({ item }: { item: any }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => handleTournamentPress(item)}
      activeOpacity={0.7}
    >
      {/* En-tête */}
      <View style={styles.cardHeader}>
        <View style={styles.tournamentInfo}>
          <Text style={styles.tournamentName}>{item.tournament?.title || 'Tournoi'}</Text>
          <View style={styles.typeRow}>
            <View style={[styles.typeBadge, { backgroundColor: getTypeColor(item.tournament?.type) }]}>
              <Text style={styles.typeText}>{getTypeEmoji(item.tournament?.type)} {item.tournament?.type}</Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) }]}>
              <Text style={styles.statusText}>{getStatusLabel(item.status)}</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Infos tournoi */}
      <View style={styles.cardBody}>
        <View style={styles.infoRow}>
          <Calendar size={16} color={theme.colors.gray[600]} />
          <Text style={styles.infoText}>
            {item.tournament?.date ? new Date(item.tournament.date).toLocaleDateString('fr-FR') : 'Date à confirmer'}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <MapPin size={16} color={theme.colors.gray[600]} />
          <Text style={styles.infoText}>{item.tournament?.location || 'Lieu à confirmer'}</Text>
        </View>

        <View style={styles.infoRow}>
          <Users size={16} color={theme.colors.gray[600]} />
          <Text style={styles.infoText}>{item.tournament?.format || '4x4'}</Text>
        </View>
      </View>

      {/* Mon équipe */}
      <TouchableOpacity
        style={styles.teamSection}
        onPress={() => handleTeamPress(item)}
        activeOpacity={0.7}
      >
        <View style={styles.teamHeader}>
          <Trophy size={20} color={theme.colors.primary} />
          <Text style={styles.teamTitle}>Mon Équipe</Text>
        </View>
        <View style={styles.teamInfo}>
          <Text style={styles.teamName}>{item.team?.team_name || 'Équipe sans nom'}</Text>
          <ChevronRight size={20} color={theme.colors.gray[400]} />
        </View>
      </TouchableOpacity>
    </TouchableOpacity>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyState}>
      <Text style={styles.emptyEmoji}>🏐</Text>
      <Text style={styles.emptyTitle}>Aucune inscription</Text>
      <Text style={styles.emptyText}>
        Inscris-toi à ton premier tournoi depuis l'onglet Accueil !
      </Text>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={commonStyles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={commonStyles.title}>Mes Tournois</Text>
          <NotificationBell />
        </View>
        <Text style={styles.subtitle}>{registrations.length} inscription(s)</Text>
      </View>

      {/* Liste */}
      <FlatList
        data={registrations}
        renderItem={renderRegistrationCard}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          registrations.length === 0 && styles.emptyListContent,
        ]}
        ListEmptyComponent={renderEmptyState}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
          />
        }
      />
    </SafeAreaView>
  );
}

// Helpers
const getTypeEmoji = (type?: string) => {
  switch (type) {
    case 'Beach': return '🏖️';
    case 'Green': return '🌱';
    case 'Salle': return '🏢';
    default: return '🏐';
  }
};

const getTypeColor = (type?: string) => {
  switch (type) {
    case 'Beach': return '#FFF3E0';
    case 'Green': return '#E8F5E9';
    case 'Salle': return '#E3F2FD';
    default: return theme.colors.gray[100];
  }
};

const getStatusLabel = (status?: string) => {
  switch (status) {
    case 'confirmed': return '✓ Confirmée';
    case 'pending': return '⏳ En attente';
    case 'cancelled': return '✗ Annulée';
    default: return 'En attente';
  }
};

const getStatusColor = (status?: string) => {
  switch (status) {
    case 'confirmed': return '#E8F5E9';
    case 'pending': return '#FFF9C4';
    case 'cancelled': return '#FFEBEE';
    default: return theme.colors.gray[100];
  }
};

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  header: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
  },
  subtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    marginTop: 4,
  },
  listContent: {
    padding: theme.spacing.lg,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    marginBottom: theme.spacing.md,
    overflow: 'hidden',
    ...commonStyles.shadowMd,
  },
  cardHeader: {
    padding: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  tournamentInfo: {
    gap: theme.spacing.xs,
  },
  tournamentName: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  typeRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    marginTop: theme.spacing.xs,
  },
  typeBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  typeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[800],
  },
  statusBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  statusText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[800],
  },
  cardBody: {
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  infoText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[700],
  },
  teamSection: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[100],
    padding: theme.spacing.md,
    backgroundColor: theme.colors.primary + '05',
  },
  teamHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.xs,
  },
  teamTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  teamInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  teamName: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },
  emptyEmoji: {
    fontSize: 64,
    marginBottom: theme.spacing.md,
  },
  emptyTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  emptyText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[600],
    textAlign: 'center',
    lineHeight: 24,
  },
});