// src/screens/team/TeamDetailScreen.tsx
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  ArrowLeft,
  Users,
  Calendar,
  MapPin,
  Trophy,
} from 'lucide-react-native';
import { format } from 'date-fns';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { supabase } from '@/services/supabase';
import { matchesService } from '@/services/matches';
import { getMatchLabel } from '@/services/bracket';
import { teamsService } from '@/services/teams';
import { registrationsService } from '@/services/tournaments';
import { Team, Registration, Tournament, Match } from '@/types';
import LevelBadge from '@/components/team/LevelBadge';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

interface TeamMember {
  id: string;
  player_name: string;
}

interface TeamPlayer {
  id: string;
  player_name: string;
}

export default function TeamDetailScreen({ route, navigation }: any) {
  const { teamId, tournamentId } = route.params;

  const [team, setTeam] = useState<Team | null>(null);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [appMembers, setAppMembers] = useState<any[]>([]);
  const [poolName, setPoolName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const loadPoolName = useCallback(async () => {
    if (!tournamentId) return;
    const assignments = await matchesService.getTeamPoolAssignments(tournamentId);
    setPoolName(assignments[teamId] ?? null);
  }, [teamId, tournamentId]);

  const loadMatches = useCallback(async () => {
    if (!tournamentId) return;
    const { data: matchesData } = await supabase
      .from('match_teams')
      .select(`*, matches:match_id(*, match_teams(*, teams:team_id(id, team_name)))`)
      .eq('team_id', teamId);
    if (!matchesData) return;
    const sorted = matchesData
      .filter((mt: any) => mt.matches.tournament_id === tournamentId)
      .sort((a: any, b: any) => a.matches.match_number - b.matches.match_number);
    setMatches(sorted);
  }, [teamId, tournamentId]);

  useFocusEffect(
    useCallback(() => {
      loadMatches();
      loadPoolName();
    }, [loadMatches, loadPoolName])
  );

  useEffect(() => {
    loadTeamDetails();

    const membersSub = supabase
      .channel(`team_members_${teamId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'team_members',
        filter: `team_id=eq.${teamId}`,
      }, () => {
        teamsService.getTeamWithMembers(teamId).then(({ members }) => setAppMembers(members));
      })
      .subscribe();

    const matchesSub = tournamentId
      ? supabase
          .channel(`matches_team_${teamId}`)
          .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'matches',
            filter: `tournament_id=eq.${tournamentId}`,
          }, () => { loadMatches(); loadPoolName(); })
          .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'matches',
            filter: `tournament_id=eq.${tournamentId}`,
          }, () => { loadMatches(); })
          .subscribe()
      : null;

    return () => {
      supabase.removeChannel(membersSub);
if (matchesSub) supabase.removeChannel(matchesSub);
    };
  }, []);

  const loadTeamDetails = async () => {
    try {
      // 1. Charger l'équipe + user courant + membres app
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setCurrentUserId(user.id);

      const { data: teamData, error: teamError } = await supabase
        .from('teams')
        .select('*')
        .eq('id', teamId)
        .single();

      if (teamError) throw teamError;
      setTeam(teamData);

      const [{ members }, code] = await Promise.all([
        teamsService.getTeamWithMembers(teamId),
        teamsService.getInviteCode(teamId),
      ]);
      setAppMembers(members);
      setInviteCode(code);

      // 2. Charger les membres
      const { data: playersData, error: playersError } = await supabase
        .from('team_players')
        .select('*')
        .eq('team_id', teamId);

      if (playersError) throw playersError;
      setMembers(playersData || []);

      // 3. Si on a un tournamentId, charger les infos du tournoi
      if (tournamentId) {
        const [tournamentResult, assignments] = await Promise.all([
          supabase.from('tournaments').select('*').eq('id', tournamentId).single(),
          matchesService.getTeamPoolAssignments(tournamentId),
        ]);

        const { data: tournamentData, error: tournamentError } = tournamentResult;
        if (tournamentError) throw tournamentError;
        setTournament(tournamentData);
        setPoolName(assignments[teamId] ?? null); // initial load

        // Matchs chargés séparément via loadMatches (useFocusEffect)
      }
    } catch (error: any) {
      console.error('Erreur chargement équipe:', error);
      Alert.alert('Erreur', 'Impossible de charger les détails de l\'équipe');
    } finally {
      setLoading(false);
    }
    loadMatches();
  };

  const handleCopyCode = async () => {
    if (!inviteCode) return;
    await Clipboard.setStringAsync(inviteCode);
    Toast.show({ type: 'success', text1: 'Code copié !', position: 'bottom' });
  };

  const handleShareCode = async () => {
    if (!inviteCode) return;
    await Share.share({
      message: `Rejoins mon équipe "${team?.team_name}" sur FlyHigh avec le code : ${inviteCode}`,
    });
  };

  const handleGenerateCode = async () => {
    if (!team) return;
    try {
      const code = await teamsService.generateInviteCode(team.id);
      setInviteCode(code);
      Toast.show({ type: 'success', text1: 'Code généré !', position: 'bottom' });
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur lors de la génération', position: 'bottom' });
    }
  };

  const handleWithdraw = async () => {
    if (withdrawing) return;
    setWithdrawing(true);
    try {
      await registrationsService.cancelRegistration(tournamentId, teamId);
      Toast.show({ type: 'success', text1: 'Équipe désinscrite', position: 'bottom' });
      navigation.goBack();
    } catch (error: any) {
      Toast.show({ type: 'error', text1: error.message, position: 'bottom' });
      setWithdrawing(false);
      setConfirming(false);
    }
  };

  const getMatchStatusLabel = (status: string) => {
    switch (status) {
      case 'scheduled': return 'À venir';
      case 'ongoing': return 'En cours';
      case 'finished': return 'Terminé';
      case 'cancelled': return 'Annulé';
      default: return status;
    }
  };

  const getMatchStatusColor = (status: string) => {
    switch (status) {
      case 'scheduled': return theme.colors.info;
      case 'ongoing': return theme.colors.warning;
      case 'finished': return theme.colors.success;
      case 'cancelled': return theme.colors.gray[400];
      default: return theme.colors.gray[400];
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (!team) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <Text style={styles.errorText}>Équipe introuvable</Text>
      </SafeAreaView>
    );
  }

  // La base vérifie les mêmes conditions (check_withdrawal)
  const canWithdraw = tournament && currentUserId === team.captain_id && !poolName && matches.length === 0
    && ['open', 'full'].includes(tournament.status)
    && tournament.tournament_date.slice(0, 10) >= format(new Date(), 'yyyy-MM-dd');

  return (
    <SafeAreaView style={commonStyles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mon Équipe</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Infos équipe */}
        <View style={styles.heroSection}>
          <View style={styles.avatarContainer}>
            <Text style={styles.avatarText}>
              {team.team_name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.teamName}>{team.team_name}</Text>
          <LevelBadge level={team.team_level} />
        </View>

        {/* Tournoi */}
        {tournament && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>🏐 Tournoi</Text>
            <View style={styles.tournamentCard}>
              <Text style={styles.tournamentTitle}>{tournament.title}</Text>
              <View style={styles.tournamentInfo}>
                <Calendar size={16} color={theme.colors.gray[600]} />
                <Text style={styles.tournamentText}>
                  {new Date(tournament.tournament_date).toLocaleDateString('fr-FR', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </Text>
              </View>
              <View style={styles.tournamentInfo}>
                <MapPin size={16} color={theme.colors.gray[600]} />
                <Text style={styles.tournamentText}>{tournament.venue_name}</Text>
              </View>
              {poolName && (
                <View style={styles.poolBanner}>
                  <Text style={styles.poolBannerText}>
                    🏐 Vous êtes en <Text style={styles.poolBannerBold}>Poule {poolName}</Text>
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Code équipe — visible uniquement pour le capitaine */}
        {currentUserId && team && currentUserId === team.captain_id && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>🔑 Code équipe</Text>
            {inviteCode ? (
              <View style={styles.codeCard}>
                <View style={styles.qrContainer}>
                  <QRCode value={inviteCode} size={160} />
                </View>
                <Text style={styles.codeText}>{inviteCode}</Text>
                <View style={styles.codeActions}>
                  <TouchableOpacity style={styles.codeBtn} onPress={handleCopyCode}>
                    <Text style={styles.codeBtnText}>📋 Copier</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.codeBtn, styles.codeBtnPrimary]} onPress={handleShareCode}>
                    <Text style={[styles.codeBtnText, styles.codeBtnPrimaryText]}>🔗 Partager</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity style={styles.generateBtn} onPress={handleGenerateCode}>
                <Text style={styles.generateBtnText}>Générer un code d'invitation</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Membres */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            👥 Joueurs ({members.length + appMembers.length})
          </Text>
          {(members.length > 0 || appMembers.length > 0) ? (
            <View style={styles.membersCard}>
              {/* Membres avec compte app */}
              {appMembers.map((member: any) => (
                <View key={`app-${member.id}`} style={styles.memberItem}>
                  <View style={[styles.memberAvatar, { backgroundColor: theme.colors.primary + '20' }]}>
                    <Text style={styles.memberAvatarText}>
                      {member.profiles?.first_name?.charAt(0)?.toUpperCase() ?? '?'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>
                      {member.profiles?.first_name} {member.profiles?.last_name}
                    </Text>
                    <Text style={styles.memberSub}>Membre app</Text>
                  </View>
                </View>
              ))}
              {/* Joueurs noms texte */}
              {members.map((member, index) => (
                <View key={`player-${member.id}`} style={styles.memberItem}>
                  <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>{index + appMembers.length + 1}</Text>
                  </View>
                  <Text style={styles.memberName}>{member.player_name}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Aucun joueur enregistré</Text>
            </View>
          )}
        </View>

        {/* Matchs */}
        {tournament && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              🏆 Matchs ({matches.length})
            </Text>
            {matches.length > 0 ? (
              matches.map((matchTeam: any) => {
                const match = matchTeam.matches;
                const allTeams = match.match_teams;
                const opponent = allTeams.find((mt: any) => mt.team_id !== teamId);
                const myTeam = allTeams.find((mt: any) => mt.team_id === teamId);

                return (
                  <View key={match.id} style={styles.matchCard}>
                    <View style={styles.matchHeader}>
                      <Text style={styles.matchType}>
                        {getMatchLabel(match)}
                      </Text>
                      <View style={[styles.statusBadge, { backgroundColor: getMatchStatusColor(match.status) + '20' }]}>
                        <Text style={[styles.statusText, { color: getMatchStatusColor(match.status) }]}>
                          {getMatchStatusLabel(match.status)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.matchTeams}>
                      <Text style={styles.matchTeamName}>{team.team_name}</Text>
                      <Text style={styles.matchVs}>vs</Text>
                      <Text style={[styles.matchTeamName, { textAlign: 'right' }]}>
                        {opponent?.teams?.team_name || 'À déterminer'}
                      </Text>
                    </View>

                    {match.status === 'finished' && (
                      <View style={styles.matchScore}>
                        <Text style={[styles.scoreText, myTeam?.is_winner ? styles.scoreWinner : styles.scoreLoss]}>
                          {myTeam?.final_score || 0}
                        </Text>
                        <Text style={styles.scoreSeparator}>-</Text>
                        <Text style={[styles.scoreText, opponent?.is_winner ? styles.scoreWinner : styles.scoreLoss]}>
                          {opponent?.final_score || 0}
                        </Text>
                      </View>
                    )}

                    {match.scheduled_time && match.status === 'scheduled' && (
                      <Text style={styles.matchTime}>
                        ⏰ {new Date(match.scheduled_time).toLocaleTimeString('fr-FR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                    )}
                  </View>
                );
              })
            ) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyEmoji}>🏐</Text>
                <Text style={styles.emptyText}>Aucun match programmé</Text>
              </View>
            )}
          </View>
        )}

        {canWithdraw && (
          <View style={styles.section}>
            {confirming ? (
              <View style={styles.withdrawCard}>
                <Text style={styles.withdrawTitle}>Désinscrire {team.team_name} ?</Text>
                <Text style={styles.withdrawText}>
                  La place de l'équipe sera libérée et le club sera prévenu.
                  {tournament.price > 0 && ' Si tu as déjà payé, vois le remboursement avec le club.'}
                </Text>
                <View style={styles.withdrawActions}>
                  <TouchableOpacity style={styles.withdrawBtn} onPress={() => setConfirming(false)} disabled={withdrawing}>
                    <Text style={styles.withdrawCancel}>Annuler</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.withdrawBtn, styles.withdrawConfirm, withdrawing && { opacity: 0.5 }]}
                    onPress={handleWithdraw}
                    disabled={withdrawing}
                  >
                    <Text style={styles.withdrawConfirmText}>Désinscrire</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity style={styles.withdrawBtn} onPress={() => setConfirming(true)}>
                <Text style={styles.withdrawLink}>Désinscrire l'équipe du tournoi</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  withdrawCard: { backgroundColor: theme.colors.white, borderWidth: 1, borderColor: theme.colors.gray[200], borderRadius: theme.borderRadius.md, padding: theme.spacing.md, gap: theme.spacing.sm },
  withdrawTitle: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  withdrawText: { fontSize: theme.fontSize.sm, color: theme.colors.gray[600], lineHeight: 20 },
  withdrawActions: { flexDirection: 'row', gap: theme.spacing.sm },
  withdrawBtn: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: theme.borderRadius.sm },
  withdrawCancel: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[700] },
  withdrawConfirm: { backgroundColor: theme.colors.error },
  withdrawConfirmText: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.white },
  withdrawLink: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.semibold, color: theme.colors.error },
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

  // Hero
  heroSection: {
    alignItems: 'center',
    padding: theme.spacing.xl,
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  avatarContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  avatarText: {
    fontSize: 48,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
  teamName: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },

  // Sections
  section: {
    padding: theme.spacing.lg,
  },
  sectionTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },

  // Tournament card
  tournamentCard: {
    backgroundColor: theme.colors.gray[100],
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  tournamentTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  tournamentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginTop: 4,
  },
  tournamentText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },

  poolBanner: {
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.primary + '15',
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.primary + '30',
  },
  poolBannerText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
  },
  poolBannerBold: {
    fontWeight: theme.fontWeight.bold,
  },

  // Members
  membersCard: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    overflow: 'hidden',
  },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primary + '20',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: theme.spacing.md,
  },
  memberAvatarText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  memberName: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },

  // Matches
  matchCard: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  matchHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  matchType: {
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
  matchTeams: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  matchTeamName: {
    flex: 1,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  matchVs: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginHorizontal: 4,
  },
  matchScore: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  scoreText: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[700],
  },
  scoreWinner: {
    color: theme.colors.success,
  },
  scoreLoss: {
    color: theme.colors.error,
  },
  scoreSeparator: {
    fontSize: theme.fontSize.lg,
    color: theme.colors.gray[400],
  },
  matchTime: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    textAlign: 'center',
    marginTop: theme.spacing.xs,
  },

  // Empty states
  emptyCard: {
    backgroundColor: theme.colors.gray[100],
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: theme.spacing.sm,
  },
  emptyText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[500],
    textAlign: 'center',
  },

  errorText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[600],
  },
  codeCard: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    padding: theme.spacing.lg,
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  qrContainer: {
    padding: theme.spacing.md,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[100],
  },
  codeText: {
    fontSize: 28,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    letterSpacing: 6,
  },
  codeActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    width: '100%',
  },
  codeBtn: {
    flex: 1,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[300],
    alignItems: 'center',
  },
  codeBtnPrimary: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  codeBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  codeBtnPrimaryText: {
    color: theme.colors.white,
  },
  generateBtn: {
    backgroundColor: theme.colors.primary + '15',
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.primary + '30',
  },
  generateBtnText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  memberSub: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semibold,
  },
});