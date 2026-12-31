// src/screens/tournament/TournamentDetailScreen.tsx
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Share,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  DollarSign,
  Clock,
  Trophy,
  Info,
  Phone,
  Mail,
  List,
  Share2,
  UserPlus,
  ChevronRight,
} from 'lucide-react-native';
import { Tournament } from '@/types/index';
import { format } from 'date-fns';
import { isSearchOpen, teamSearchService } from '@/services/teamSearch';
import { tournamentsService } from '@/services/tournaments';
import { matchesService } from '@/services/matches';
import { useAuthStore } from '@/stores/authStore';
import { supabase } from '@/services/supabase';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function TournamentDetailScreen({ route, navigation }: any) {
  const { tournamentId } = route.params;
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const userId = useAuthStore((state) => state.user?.id);
  const [userTeamId, setUserTeamId] = useState<string | null>(null);
  const [poolAssignments, setPoolAssignments] = useState<Record<string, string>>({});

  const [searching, setSearching] = useState({ players: 0, teams: 0 });

  // Rechargé au retour : l'équipe a pu changer depuis la recherche d'équipe
  useFocusEffect(useCallback(() => { loadTournament(); }, []));

  const loadTournament = async () => {
    try {
      const [data, assignments] = await Promise.all([
        tournamentsService.getTournamentById(tournamentId),
        matchesService.getTeamPoolAssignments(tournamentId),
      ]);
      setTournament(data);
      setPoolAssignments(assignments);
      // Sans gravité si ces compteurs manquent
      Promise.all([teamSearchService.getPlayers(tournamentId), teamSearchService.getOpenings(tournamentId)])
        .then(([players, openings]) => setSearching({ players: players.length, teams: openings.length }))
        .catch((error) => console.error('Erreur recherche d\'équipe :', error));

      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const [{ data: captainTeams }, { data: memberRows }] = await Promise.all([
          supabase.from('teams').select('id').eq('captain_id', user.id),
          supabase.from('team_members').select('team_id').eq('user_id', user.id).eq('is_active', true),
        ]);

        const teamIds = [
          ...((captainTeams ?? []).map((t: any) => t.id)),
          ...((memberRows ?? []).map((r: any) => r.team_id)),
        ].filter((id, i, arr) => arr.indexOf(id) === i);

        if (teamIds.length > 0) {
          const { data: myReg } = await supabase
            .from('registrations')
            .select('team_id')
            .eq('tournament_id', tournamentId)
            .eq('is_confirmed', true)
            .in('team_id', teamIds)
            .limit(1)
            .maybeSingle();

          setUserTeamId(myReg?.team_id ?? null);
        } else {
          setUserTeamId(null);
        }
      }
    } catch (error) {
      console.error('Erreur chargement tournoi:', error);
      Alert.alert('Erreur', 'Impossible de charger le tournoi');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  const handleShare = async () => {
    const url = `https://enderskry.github.io/flyhigh-app/tournament.html?id=${tournamentId}`;
    await Share.share({
      message: `Rejoins le tournoi "${tournament?.title}" sur FlyHigh ! ${url}`,
      url,
    });
  };

  const handleRegister = () => {
    if (!tournament) return;

    if (tournament.status === 'full') {
      Alert.alert('Complet', 'Ce tournoi est malheureusement complet.');
      return;
    }

    if (tournament.registration_deadline && new Date(tournament.registration_deadline) < new Date()) {
      Alert.alert('Inscriptions fermées', 'La date limite d\'inscription est dépassée.');
      return;
    }

    navigation.navigate('CreateTeam', {
      tournamentId: tournament.id,
      tournamentName: tournament.title,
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

  const getGenderLabel = (gender: string) => {
    switch (gender) {
      case 'male': return 'Masculin';
      case 'female': return 'Féminin';
      case 'mixed': return 'Mixte';
      default: return gender;
    }
  };

  const getLevelLabel = (level?: string) => {
    switch (level) {
      case 'beginner': return 'Débutant';
      case 'intermediate': return 'Intermédiaire';
      case 'advanced': return 'Avancé';
      default: return level || '';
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
        <Text style={styles.errorText}>Tournoi introuvable</Text>
      </SafeAreaView>
    );
  }

  const isFull = tournament.current_teams >= tournament.max_teams;
  const spotsLeft = tournament.max_teams - tournament.current_teams;
  const deadlinePassed = tournament.registration_deadline
    ? new Date(tournament.registration_deadline) < new Date()
    : false;
  const myRegistration = tournament.registrations?.find((r) => r.team_id === userTeamId);
  const isCaptain = !!myRegistration && myRegistration.teams?.captain_id === userId;
  const searchCounts = [
    searching.players > 0 && `${searching.players} joueur${searching.players > 1 ? 's' : ''} sans équipe`,
    searching.teams > 0 && `${searching.teams} équipe${searching.teams > 1 ? 's' : ''} incomplète${searching.teams > 1 ? 's' : ''}`,
  ].filter(Boolean).join(' · ');
  const canRegister = !isFull && !deadlinePassed;

  return (
    <SafeAreaView style={commonStyles.container} edges={['top']}>
      {/* Header custom avec bouton retour */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Détail du tournoi</Text>
        <TouchableOpacity
          onPress={handleShare}
          style={styles.backButton}
          disabled={!tournament}
        >
          <Share2 size={22} color={tournament ? theme.colors.gray[900] : theme.colors.gray[300]} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Type + Titre + Tags */}
        <View style={styles.heroSection}>
          <View style={[styles.typeBadge, { backgroundColor: getTypeColor(tournament.tournament_type) }]}>
            <Text style={styles.typeText}>
              {getTypeEmoji(tournament.tournament_type)} {getTypeLabel(tournament.tournament_type)}
            </Text>
          </View>
          <Text style={styles.title}>{tournament.title}</Text>
          <View style={styles.tagsRow}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>{tournament.format}</Text>
            </View>
            <View style={styles.tag}>
              <Text style={styles.tagText}>{getGenderLabel(tournament.gender)}</Text>
            </View>
            {isFull && (
              <View style={[styles.tag, styles.tagFull]}>
                <Text style={[styles.tagText, styles.tagFullText]}>COMPLET</Text>
              </View>
            )}
          </View>
        </View>

        {/* Description */}
        {tournament.description && (
          <View style={styles.section}>
            <Text style={styles.description}>{tournament.description}</Text>
          </View>
        )}

        {/* Bandeau Ma Poule */}
        {userTeamId && poolAssignments[userTeamId] && (
          <View style={styles.myPoolBanner}>
            <Text style={styles.myPoolText}>
              🏐 Vous êtes en{' '}
              <Text style={styles.myPoolBold}>Poule {poolAssignments[userTeamId]}</Text>
            </Text>
          </View>
        )}

        {/* Recherche d'équipe */}
        {isSearchOpen(tournament, format(new Date(), 'yyyy-MM-dd')) && (
          <TouchableOpacity
            style={styles.searchCard}
            onPress={() => navigation.navigate('TeamSearch', { tournamentId: tournament.id })}
            accessibilityRole="button"
          >
            <UserPlus size={24} color={theme.colors.primaryDark} />
            <View style={styles.searchInfo}>
              <Text style={styles.searchTitle}>
                {isCaptain ? 'Il te manque des joueurs ?' : userTeamId ? 'Mon équipe' : 'Tu n\'as pas d\'équipe ?'}
              </Text>
              <Text style={styles.searchText}>
                {searchCounts || (isCaptain ? 'Annonce tes places libres' : userTeamId ? 'Voir ou quitter mon équipe' : 'Trouves-en une pour ce tournoi')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.colors.gray[500]} />
          </TouchableOpacity>
        )}

        {/* Infos principales */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📋 Informations</Text>

          <View style={styles.infoCard}>
            {/* Date */}
            <View style={styles.infoRow}>
              <View style={styles.iconBox}>
                <Calendar size={20} color={theme.colors.primary} />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Date</Text>
                <Text style={styles.infoValue}>
                  {new Date(tournament.tournament_date).toLocaleDateString('fr-FR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </Text>
              </View>
            </View>

            <View style={styles.infoDivider} />

            {/* Horaires */}
            <View style={styles.infoRow}>
              <View style={styles.iconBox}>
                <Clock size={20} color={theme.colors.primary} />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Horaires</Text>
                <Text style={styles.infoValue}>
                  {tournament.start_time.slice(0, 5)}
                  {tournament.end_time ? ` – ${tournament.end_time.slice(0, 5)}` : ''}
                </Text>
              </View>
            </View>

            <View style={styles.infoDivider} />

            {/* Lieu */}
            <View style={styles.infoRow}>
              <View style={styles.iconBox}>
                <MapPin size={20} color={theme.colors.primary} />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Lieu</Text>
                <Text style={styles.infoValue}>{tournament.venue_name}</Text>
                <Text style={styles.infoSub}>{tournament.venue_address}</Text>
              </View>
            </View>

            <View style={styles.infoDivider} />

            {/* Prix */}
            <View style={styles.infoRow}>
              <View style={styles.iconBox}>
                <DollarSign size={20} color={theme.colors.primary} />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Prix par équipe</Text>
                <Text style={styles.infoValue}>{tournament.price}€</Text>
              </View>
            </View>

            <View style={styles.infoDivider} />

            {/* Places */}
            <View style={styles.infoRow}>
              <View style={styles.iconBox}>
                <Trophy size={20} color={isFull ? theme.colors.error : theme.colors.primary} />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Places</Text>
                <Text style={[styles.infoValue, isFull && styles.infoValueError]}>
                  {tournament.current_teams} / {tournament.max_teams} équipes
                </Text>
                {!isFull && (
                  <Text style={styles.infoSub}>
                    {spotsLeft} place{spotsLeft > 1 ? 's' : ''} restante{spotsLeft > 1 ? 's' : ''}
                  </Text>
                )}
              </View>
            </View>

            {/* Deadline */}
            {tournament.registration_deadline && (
              <>
                <View style={styles.infoDivider} />
                <View style={styles.infoRow}>
                  <View style={styles.iconBox}>
                    <Clock size={20} color={deadlinePassed ? theme.colors.error : theme.colors.primary} />
                  </View>
                  <View style={styles.infoContent}>
                    <Text style={styles.infoLabel}>Limite d'inscription</Text>
                    <Text style={[styles.infoValue, deadlinePassed && styles.infoValueError]}>
                      {new Date(tournament.registration_deadline).toLocaleDateString('fr-FR', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                      {deadlinePassed ? ' (Dépassée ⚠️)' : ''}
                    </Text>
                  </View>
                </View>
              </>
            )}
          </View>
        </View>

        {/* Organisateur */}
        {tournament.clubs && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>🏢 Organisateur</Text>
            <View style={styles.clubCard}>
              <Text style={styles.clubName}>{tournament.clubs.club_name}</Text>
              {tournament.clubs.contact_email && (
                <View style={styles.contactRow}>
                  <Mail size={16} color={theme.colors.gray[500]} />
                  <Text style={styles.contactText}>{tournament.clubs.contact_email}</Text>
                </View>
              )}
              {tournament.clubs.contact_phone && (
                <View style={styles.contactRow}>
                  <Phone size={16} color={theme.colors.gray[500]} />
                  <Text style={styles.contactText}>{tournament.clubs.contact_phone}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Équipes inscrites */}
        {tournament.registrations && tournament.registrations.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              👥 Équipes inscrites ({tournament.registrations.length})
            </Text>
            {tournament.registrations.map((reg) => (
              <View key={reg.id} style={styles.teamItem}>
                <Text style={styles.teamName}>{reg.teams?.team_name || 'Équipe sans nom'}</Text>
                <View style={styles.teamBadges}>
                  {reg.teams?.team_level && (
                    <View style={styles.levelBadge}>
                      <Text style={styles.levelText}>{getLevelLabel(reg.teams.team_level)}</Text>
                    </View>
                  )}
                  {poolAssignments[reg.team_id] && (
                    <View style={styles.poolBadge}>
                      <Text style={styles.poolBadgeText}>Poule {poolAssignments[reg.team_id]}</Text>
                    </View>
                  )}
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Spacer pour le bouton fixe */}
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Bouton fixe en bas */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.registerButton, !canRegister && styles.registerButtonDisabled]}
          onPress={handleRegister}
          disabled={!canRegister}
          activeOpacity={0.7}
        >
          <Text style={styles.registerButtonText}>
            {isFull
              ? '❌ Tournoi complet'
              : deadlinePassed
              ? '⏰ Inscriptions fermées'
              : `S'inscrire – ${tournament.price}€`}
          </Text>
        </TouchableOpacity>

        {userTeamId && (
          <TouchableOpacity
            style={styles.matchesBtn}
            onPress={() =>
              navigation.navigate('TournamentMatches', {
                tournamentId: tournament.id,
                teamId: userTeamId,
              })
            }
          >
            <List size={20} color={theme.colors.primary} />
            <Text style={styles.matchesBtnText}>Voir mes matchs</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  backButton: {
    padding: 4,
    width: 40,
  },
  headerTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  scrollView: {
    flex: 1,
  },

  // Hero
  heroSection: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
  },
  typeBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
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
    marginBottom: theme.spacing.sm,
  },
  tagsRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    flexWrap: 'wrap',
  },
  tag: {
    backgroundColor: theme.colors.gray[100],
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
  },
  tagText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  tagFull: {
    backgroundColor: theme.colors.error + '15',
  },
  tagFullText: {
    color: theme.colors.error,
  },

  // Recherche d'équipe
  searchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary + '10',
  },
  searchInfo: { flex: 1 },
  searchTitle: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  searchText: { fontSize: theme.fontSize.sm, color: theme.colors.gray[700] },

  // Sections
  section: {
    paddingHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  sectionTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  description: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[700],
    lineHeight: 24,
    backgroundColor: theme.colors.gray[100],
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
  },

  // Info Card
  infoCard: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    overflow: 'hidden',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: theme.spacing.md,
    gap: theme.spacing.md,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary + '10',
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoContent: {
    flex: 1,
    justifyContent: 'center',
  },
  infoLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[500],
    textTransform: 'uppercase',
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
  infoSub: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginTop: 2,
  },
  infoDivider: {
    height: 1,
    backgroundColor: theme.colors.gray[100],
    marginHorizontal: theme.spacing.md,
  },

  // Club card
  clubCard: {
    backgroundColor: theme.colors.gray[100],
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    gap: theme.spacing.sm,
  },
  clubName: {
    fontSize: theme.fontSize.md,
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
    color: theme.colors.gray[600],
  },

  // Teams list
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
    flex: 1,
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
  teamBadges: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  poolBadge: {
    backgroundColor: theme.colors.primary + '15',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  poolBadgeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  myPoolBanner: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    backgroundColor: theme.colors.primary + '15',
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.primary + '30',
  },
  myPoolText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.primary,
  },
  myPoolBold: {
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },

  // Bottom bar
  bottomBar: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xl,
    backgroundColor: theme.colors.white,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
  },
  registerButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: 16,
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

  // Error
  errorText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[600],
  },
  matchesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.white,
  },
  matchesBtnText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
  },
});