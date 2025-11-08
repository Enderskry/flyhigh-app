// src/screens/team/MyTeamsScreen.tsx
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import TeamCard from '@/components/team/TeamCard';
import { teamsService } from '@/services/teams';
import { useTeamsStore } from '@/stores/teamsStore';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function MyTeamsScreen({ navigation }: any) {
  const { teams, setTeams, setLoading, loading } = useTeamsStore();
  const [refreshing, setRefreshing] = useState(false);

  const loadTeams = async () => {
    try {
      setLoading(true);
      const data = await teamsService.getMyTeams();
      setTeams(data);
    } catch (error: any) {
      Alert.alert('Erreur', error.message || 'Impossible de charger les équipes');
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTeams();
    setRefreshing(false);
  };

  useEffect(() => {
    loadTeams();
  }, []);

  const handleTeamPress = (team: any) => {
    navigation.navigate('TeamDetail', { teamId: team.id });
  };

  const renderEmptyState = () => (
    <View style={[commonStyles.center, styles.emptyContainer]}>
      <Text style={styles.emptyEmoji}>🏐</Text>
      <Text style={styles.emptyTitle}>Aucune équipe</Text>
      <Text style={styles.emptyText}>
        Créez votre première équipe pour participer aux tournois
      </Text>
      <TouchableOpacity
        style={styles.createButton}
        onPress={() => navigation.navigate('CreateTeam')}
      >
        <Plus size={20} color={theme.colors.white} />
        <Text style={styles.createButtonText}>Créer une équipe</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={commonStyles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={commonStyles.title}>Mes Équipes</Text>
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => navigation.navigate('CreateTeam')}
        >
          <Plus size={24} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Liste des équipes */}
      <FlatList
        data={teams}
        renderItem={({ item }) => (
          <TeamCard team={item} onPress={() => handleTeamPress(item)} />
        )}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={!loading ? renderEmptyState : null}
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

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.gray[100],
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    padding: theme.spacing.lg,
    flexGrow: 1,
  },
  emptyContainer: {
    flex: 1,
    paddingHorizontal: theme.spacing.xl,
  },
  emptyEmoji: {
    fontSize: 80,
    marginBottom: theme.spacing.lg,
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
    marginBottom: theme.spacing.xl,
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.primary,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.xl,
    borderRadius: theme.borderRadius.lg,
  },
  createButtonText: {
    color: theme.colors.white,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
  },
});