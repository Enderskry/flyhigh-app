// src/screens/club/ClubHomeScreen.tsx
import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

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
import { Calendar, MapPin, Users, DollarSign } from 'lucide-react-native';
import { getCurrentUser, supabase } from '@/services/supabase';
import NotificationBell from '@/components/ui/NotificationBell';
import LoadError from '@/components/ui/LoadError';
import { Tournament } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function ClubHomeScreen({ navigation }: any) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadTournaments();
    }, [])
  );

  const loadTournaments = async () => {
    try {
      const user = await getCurrentUser();
      if (!user) return;

      // Récupérer le club de l'utilisateur
      const { data: club, error: clubError } = await supabase
        .from('clubs')
        .select('id')
        .eq('user_id', user.id)
        .single();

      if (clubError) throw clubError;

      // Récupérer les tournois du club
      const { data, error } = await supabase
        .from('tournaments')
        .select('*')
        .eq('club_id', club.id)
        .order('tournament_date', { ascending: true });

      if (error) throw error;
      setTournaments(data || []);
      setFailed(false);
    } catch (error) {
      console.error('Erreur chargement tournois:', error);
      setFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const retry = () => {
    setLoading(true);
    loadTournaments();
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadTournaments();
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'draft': return theme.colors.gray[400];
      case 'open': return theme.colors.success;
      case 'full': return theme.colors.warning;
      case 'ongoing': return theme.colors.info;
      case 'finished': return theme.colors.gray[600];
      case 'cancelled': return theme.colors.error;
      default: return theme.colors.gray[400];
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'draft': return 'Brouillon';
      case 'open': return 'Ouvert';
      case 'full': return 'Complet';
      case 'ongoing': return 'En cours';
      case 'finished': return 'Terminé';
      case 'cancelled': return 'Annulé';
      default: return status;
    }
  };

  const getTypeEmoji = (type: string) => {
    switch (type) {
      case 'beach': return '🏖️';
      case 'green': return '🌱';
      case 'indoor': return '🏢';
      default: return '🏐';
    }
  };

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
          <Text style={styles.headerTitle}>Mes Tournois</Text>
          <NotificationBell />
        </View>
        <Text style={styles.headerSubtitle}>
          {tournaments.length} tournoi{tournaments.length > 1 ? 's' : ''}
        </Text>
      </View>

      <FlatList
        data={tournaments}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.getParent()?.navigate('ClubTournamentDetail', { tournamentId: item.id })}
            activeOpacity={0.7}
          >
            {/* En-tête de la carte */}
            <View style={styles.cardHeader}>
              <View style={styles.typeAndStatus}>
                <Text style={styles.typeText}>
                  {getTypeEmoji(item.tournament_type)} {item.format}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) + '20' }]}>
                  <Text style={[styles.statusText, { color: getStatusColor(item.status) }]}>
                    {getStatusLabel(item.status)}
                  </Text>
                </View>
              </View>
            </View>

            {/* Titre */}
            <Text style={styles.cardTitle}>{item.title}</Text>

            {/* Infos */}
            <View style={styles.infoRow}>
              <Calendar size={16} color={theme.colors.gray[600]} />
              <Text style={styles.infoText}>
                {new Date(item.tournament_date).toLocaleDateString('fr-FR', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <MapPin size={16} color={theme.colors.gray[600]} />
              <Text style={styles.infoText}>{item.venue_name}</Text>
            </View>

            <View style={styles.cardFooter}>
              <View style={styles.infoRow}>
                <Users size={16} color={theme.colors.gray[600]} />
                <Text style={styles.infoText}>
                  {item.current_teams}/{item.max_teams} équipes
                </Text>
              </View>

              <View style={styles.infoRow}>
                <DollarSign size={16} color={theme.colors.gray[600]} />
                <Text style={styles.infoText}>{item.price}€</Text>
              </View>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={failed ? <LoadError onRetry={retry} /> : (
          <View style={[commonStyles.center, { paddingTop: theme.spacing.xxl }]}>
            <Text style={styles.emptyEmoji}>🏐</Text>
            <Text style={styles.emptyText}>Aucun tournoi créé</Text>
            <Text style={styles.emptySubtext}>
              Créez votre premier tournoi avec le bouton +
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  header: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  headerTitle: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  headerSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    marginTop: 4,
  },
  list: {
    padding: theme.spacing.lg,
    paddingBottom: 100,
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  cardHeader: {
    marginBottom: theme.spacing.sm,
  },
  typeAndStatus: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  typeText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  statusBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  statusText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
  },
  cardTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginBottom: 4,
  },
  infoText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[100],
  },
  emptyEmoji: {
    fontSize: 64,
    marginBottom: theme.spacing.md,
  },
  emptyText: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
    marginBottom: theme.spacing.xs,
  },
  emptySubtext: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    textAlign: 'center',
  },
});