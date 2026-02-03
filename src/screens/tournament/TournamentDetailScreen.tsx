// src/screens/tournament/TournamentDetailScreen.tsx
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Calendar,
  MapPin,
  Users,
  DollarSign,
  Clock,
  Trophy,
  Info,
  Phone,
  Mail,
} from 'lucide-react-native';
import { Tournament } from '@/types/tournament';
import { tournamentsService } from '@/services/tournaments';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function TournamentDetailScreen({ route, navigation }: any) {
  const { tournamentId } = route.params;
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadTournament();
  }, []);

  const loadTournament = async () => {
    try {
      const data = await tournamentsService.getTournamentById(tournamentId);
      setTournament(data);
    } catch (error) {
      console.error('Erreur chargement tournoi:', error);
      Alert.alert('Erreur', 'Impossible de charger le tournoi');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = () => {
    if (!tournament) return;

    if (tournament.status === 'full') {
      Alert.alert('Complet', 'Ce tournoi est malheureusement complet.');
      return;
    }

    // Navigation vers CreateTeamScreen avec tournamentId
    navigation.navigate('CreateTeam', {
      tournamentId: tournament.id,
      tournamentName: tournament.tournament_name,
    });
  };

  const getTypeEmoji = (type: string) => {
    switch (type) {
      case 'beach': return '🏖️';
      case 'green': return '🌱';
      case 'indoor': return '🏢';
      default: return '🏐';
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'beach': return '#FFF3E0';
      case 'green': return '#E8F5E9';
      case 'indoor': return '#E3F2FD';
      default: return theme.colors.gray[100];
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'beach': return 'Beach';
      case 'green': return 'Green';
      case 'indoor': return 'Salle';
      default: return type;
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (!tournament) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <Text>Tournoi introuvable</Text>
      </SafeAreaView>
    );
  }

  const isFull = tournament.current_teams >= tournament.max_teams;
  const spotsLeft = tournament.max_teams - tournament.current_teams;
  const deadlinePassed = new Date(tournament.registration_deadline) < new Date();

  return (
    <SafeAreaView style={commonStyles.container}>
      <ScrollView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={[styles.typeBadge, { backgroundColor: getTypeColor(tournament.tournament_type) }]}>
            <Text style={styles.typeText}>
              {getTypeEmoji(tournament.tournament_type)} {getTypeLabel(tournament.tournament_type)} - {tournament.format}
            </Text>
          </View>
          <Text style={styles.title}>{tournament.title}</Text>
        </View>

        {/* Infos principales */}
        <View style={styles.section}>
          <View style={styles.infoRow}>
            <View style={styles.iconContainer}>
              <Calendar size={20} color={theme.colors.primary} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Date du tournoi</Text>
              <Text style={styles.infoValue}>
                {new Date(tournament.tournament_date).toLocaleDateString('fr-FR', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>
              <Text style={styles.infoSubValue}>
                De {tournament.start_time.slice(0, 5)} à {tournament.end_time?.slice(0, 5) || ''}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.iconContainer}>
              <Clock size={20} color={theme.colors.primary} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Limite d'inscription</Text>
              <Text style={[styles.infoValue, deadlinePassed && styles.infoValueError]}>
                {new Date(tournament.registration_deadline).toLocaleDateString('fr-FR', {
                  day: 'numeric',
                  month: 'long',
                })}
                {deadlinePassed && ' (Dépassée)'}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.iconContainer}>
              <MapPin size={20} color={theme.colors.primary} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Lieu</Text>
              <Text style={styles.infoValue}>{tournament.venue_name}</Text>
              <Text style={styles.infoSubValue}>
                {tournament.venue_address}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.iconContainer}>
              <DollarSign size={20} color={theme.colors.primary} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Prix par équipe</Text>
              <Text style={styles.infoValue}>{tournament.price}€</Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.iconContainer}>
              <Trophy size={20} color={theme.colors.primary} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Places disponibles</Text>
              <Text style={[styles.infoValue, isFull && styles.infoValueError]}>
                {tournament.current_teams} / {tournament.max_teams} équipes
              </Text>
              {!isFull && (
                <Text style={styles.infoSubValue}>
                  {spotsLeft} place{spotsLeft > 1 ? 's' : ''} restante{spotsLeft > 1 ? 's' : ''}
                </Text>
              )}
            </View>
          </View>
        </View>

        {/* Description */}
        {tournament.description && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Info size={20} color={theme.colors.gray[700]} />
              <Text style={styles.sectionTitle}>Description</Text>
            </View>
            <Text style={styles.description}>{tournament.description}</Text>
          </View>
        )}

        {/* Organisateur */}
        {tournament.club && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Organisateur</Text>
            <View style={styles.clubCard}>
              <Text style={styles.clubName}>{tournament.club.club_name}</Text>
              {tournament.club.contact_email && (
                <View style={styles.contactRow}>
                  <Mail size={16} color={theme.colors.gray[600]} />
                  <Text style={styles.contactText}>{tournament.club.contact_email}</Text>
                </View>
              )}
              {tournament.club.contact_phone && (
                <View style={styles.contactRow}>
                  <Phone size={16} color={theme.colors.gray[600]} />
                  <Text style={styles.contactText}>{tournament.club.contact_phone}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Équipes inscrites */}
        {tournament.registrations && tournament.registrations.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Équipes inscrites ({tournament.registrations.length})
            </Text>
            {tournament.registrations.map((reg: any) => (
              <View key={reg.id} style={styles.teamItem}>
                <Text style={styles.teamName}>{reg.team?.team_name || 'Équipe sans nom'}</Text>
                <View style={styles.levelBadge}>
                  <Text style={styles.levelText}>{reg.team?.team_level}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Bouton d'inscription */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[
            styles.registerButton,
            (isFull || deadlinePassed) && styles.registerButtonDisabled,
          ]}
          onPress={handleRegister}
          disabled={isFull || deadlinePassed}
          activeOpacity={0.7}
        >
          <Text style={styles.registerButtonText}>
            {isFull
              ? 'Tournoi complet'
              : deadlinePassed
              ? 'Inscriptions fermées'
              : `S'inscrire - ${tournament.price}€`}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    padding: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
  },
  typeBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.sm,
    marginBottom: theme.spacing.sm,
  },
  typeText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[800],
  },
  title: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  section: {
    padding: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  infoRow: {
    flexDirection: 'row',
    marginBottom: theme.spacing.md,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary + '10',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: theme.spacing.md,
  },
  infoContent: {
    flex: 1,
    justifyContent: 'center',
  },
  infoLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    marginBottom: 2,
  },
  infoValue: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  infoValueError: {
    color: theme.colors.error,
  },
  infoSubValue: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  description: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[700],
    lineHeight: 24,
  },
  clubCard: {
    backgroundColor: theme.colors.gray[50],
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  clubName: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  contactText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[700],
  },
  teamItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  teamName: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },
  levelBadge: {
    backgroundColor: theme.colors.gray[100],
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  levelText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
    ...commonStyles.shadowLg,
  },
  registerButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  registerButtonDisabled: {
    backgroundColor: theme.colors.gray[400],
  },
  registerButtonText: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
});