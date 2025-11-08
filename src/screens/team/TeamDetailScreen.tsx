// src/screens/team/TeamDetailScreen.tsx
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { 
  ChevronLeft, 
  Edit2, 
  Trash2, 
  Users, 
  Trophy, 
  Award,
  MoreVertical 
} from 'lucide-react-native';
import { teamsService } from '@/services/teams';
import { useTeamsStore } from '@/stores/teamsStore';
import { Team } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function TeamDetailScreen({ route, navigation }: any) {
  const { teamId } = route.params;
  const { removeTeam, updateTeam: updateTeamStore } = useTeamsStore();
  
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [showMenu, setShowMenu] = useState(false);

  const loadTeam = async () => {
    try {
      setLoading(true);
      const data = await teamsService.getTeamById(teamId);
      setTeam(data);
    } catch (error: any) {
      Alert.alert('Erreur', error.message);
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeam();
  }, [teamId]);

  const handleDelete = () => {
    Alert.alert(
      'Supprimer l\'équipe',
      'Êtes-vous sûr de vouloir supprimer cette équipe ? Cette action est irréversible.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            try {
              await teamsService.deleteTeam(teamId);
              removeTeam(teamId);
              Alert.alert('Succès', 'Équipe supprimée', [
                { text: 'OK', onPress: () => navigation.goBack() }
              ]);
            } catch (error: any) {
              Alert.alert('Erreur', error.message);
            }
          },
        },
      ]
    );
  };

  const handleEdit = () => {
    // TODO: Navigation vers écran d'édition
    Alert.alert('Info', 'Édition d\'équipe (à implémenter en Phase 2)');
  };

  const getLevelColor = (level?: string) => {
    switch (level) {
      case 'beginner': return theme.colors.success;
      case 'intermediate': return theme.colors.warning;
      case 'advanced': return theme.colors.error;
      default: return theme.colors.gray[400];
    }
  };

  const getLevelLabel = (level?: string) => {
    switch (level) {
      case 'beginner': return 'Débutant';
      case 'intermediate': return 'Intermédiaire';
      case 'advanced': return 'Avancé';
      default: return 'Non défini';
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
    return null;
  }

  return (
    <SafeAreaView style={commonStyles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <ChevronLeft size={24} color={theme.colors.gray[700]} />
        </TouchableOpacity>
        <Text style={commonStyles.subtitle}>Détail Équipe</Text>
        <TouchableOpacity onPress={() => setShowMenu(!showMenu)}>
          <MoreVertical size={24} color={theme.colors.gray[700]} />
        </TouchableOpacity>
      </View>

      {/* Menu Actions */}
      {showMenu && (
        <View style={styles.menu}>
          <TouchableOpacity 
            style={styles.menuItem}
            onPress={() => {
              setShowMenu(false);
              handleEdit();
            }}
          >
            <Edit2 size={20} color={theme.colors.primary} />
            <Text style={styles.menuText}>Modifier</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={styles.menuItem}
            onPress={() => {
              setShowMenu(false);
              handleDelete();
            }}
          >
            <Trash2 size={20} color={theme.colors.error} />
            <Text style={[styles.menuText, { color: theme.colors.error }]}>
              Supprimer
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.content}>
        {/* Avatar + Nom */}
        <View style={[styles.card, commonStyles.shadowMd]}>
          <View style={styles.avatarContainer}>
            <Text style={styles.avatarText}>
              {team.team_name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.teamName}>{team.team_name}</Text>
          <View style={[styles.levelBadge, { backgroundColor: getLevelColor(team.team_level) }]}>
            <Text style={styles.levelText}>{getLevelLabel(team.team_level)}</Text>
          </View>
        </View>

        {/* Statistiques */}
        <View style={[styles.card, commonStyles.shadowMd]}>
          <Text style={styles.cardTitle}>Statistiques</Text>
          <View style={styles.statsGrid}>
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: theme.colors.info + '20' }]}>
                <Users size={24} color={theme.colors.info} />
              </View>
              <Text style={styles.statValue}>{team.team_members?.length || 1}</Text>
              <Text style={styles.statLabel}>Joueurs</Text>
            </View>
            
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: theme.colors.warning + '20' }]}>
                <Trophy size={24} color={theme.colors.warning} />
              </View>
              <Text style={styles.statValue}>{team.tournaments_played}</Text>
              <Text style={styles.statLabel}>Tournois</Text>
            </View>
            
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: theme.colors.success + '20' }]}>
                <Award size={24} color={theme.colors.success} />
              </View>
              <Text style={styles.statValue}>{team.tournaments_won}</Text>
              <Text style={styles.statLabel}>Victoires</Text>
            </View>
          </View>
        </View>

        {/* Membres */}
        <View style={[styles.card, commonStyles.shadowMd]}>
          <Text style={styles.cardTitle}>Membres</Text>
          {team.team_members && team.team_members.length > 0 ? (
            team.team_members.map((member, index) => (
              <View key={member.id} style={styles.memberItem}>
                <View style={styles.memberAvatar}>
                  <Text style={styles.memberAvatarText}>
                    {index + 1}
                  </Text>
                </View>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>
                    {member.role === 'captain' ? '👑 Capitaine' : `Joueur ${index + 1}`}
                  </Text>
                  <Text style={styles.memberRole}>
                    {member.role === 'captain' ? 'C\'est vous !' : 'Membre'}
                  </Text>
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>Aucun membre</Text>
          )}
        </View>

        {/* Historique (placeholder) */}
        <View style={[styles.card, commonStyles.shadowMd]}>
          <Text style={styles.cardTitle}>Historique des tournois</Text>
          <View style={[commonStyles.center, { paddingVertical: theme.spacing.xl }]}>
            <Text style={styles.emptyEmoji}>🏆</Text>
            <Text style={styles.emptyText}>
              Aucun tournoi joué pour l'instant
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
  },
  menu: {
    position: 'absolute',
    top: 60,
    right: theme.spacing.lg,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    zIndex: 1000,
    ...commonStyles.shadowLg,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
  },
  menuText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.medium,
  },
  content: {
    padding: theme.spacing.lg,
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  avatarContainer: {
    width: 100,
    height: 100,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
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
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
  levelBadge: {
    alignSelf: 'center',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.full,
  },
  levelText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.white,
  },
  cardTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  statItem: {
    alignItems: 'center',
  },
  statIcon: {
    width: 56,
    height: 56,
    borderRadius: theme.borderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  statValue: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  statLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.gray[200],
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: theme.spacing.md,
  },
  memberAvatarText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[700],
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  memberRole: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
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
});