// src/screens/home/HomeScreen.tsx
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Filter } from 'lucide-react-native';
import { useTournamentsStore } from '@/stores/tournamentsStore';
import TournamentCard from '@/components/tournament/TournamentCard';
import NotificationBell from '@/components/ui/NotificationBell';
import LoadError from '@/components/ui/LoadError';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import { TournamentGender, TournamentType } from '@/types/index';
import { TOURNAMENT_GENDERS } from '@/utils/constants';

export default function HomeScreen({ navigation }: any) {
  const { tournaments, loading, failed, fetchTournaments, searchTournaments, setFilters, filters } = useTournamentsStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<TournamentType | 'Tous'>('Tous');
  const [showGenderFilter, setShowGenderFilter] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchTournaments();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchTournaments(filters);
    setRefreshing(false);
  };

  const handleSearch = (text: string) => {
    setSearchQuery(text);
    if (text.length >= 2) {
      searchTournaments(text);
    } else if (text.length === 0) {
      fetchTournaments(filters);
    }
  };

  const handleFilterPress = (filter: TournamentType | 'Tous') => {
    setActiveFilter(filter);
    setSearchQuery(''); // la recherche ne tient pas compte des filtres
    setFilters({ ...filters, type: filter === 'Tous' ? undefined : filter });
  };

  const handleGenderPress = (gender: TournamentGender) => {
    setSearchQuery('');
    // Un second appui sur le filtre actif le retire
    setFilters({ ...filters, gender: filters.gender === gender ? undefined : gender });
  };

  const handleTournamentPress = (tournamentId: string) => {
    navigation.navigate('TournamentDetail', { tournamentId });
  };

  const renderFilterButton = (label: TournamentType | 'Tous', emoji: string, displayLabel?: string) => (
    <TouchableOpacity
      style={[styles.filterButton, activeFilter === label && styles.filterButtonActive]}
      onPress={() => handleFilterPress(label)}
      activeOpacity={0.7}
    >
      <Text style={[styles.filterText, activeFilter === label && styles.filterTextActive]}>
        {emoji} {displayLabel || label}
      </Text>
    </TouchableOpacity>
  );

  const renderEmptyState = () => failed ? <LoadError onRetry={() => fetchTournaments(filters)} /> : (
    <View style={styles.emptyState}>
      <Text style={styles.emptyEmoji}>🏐</Text>
      <Text style={styles.emptyTitle}>Aucun tournoi trouvé</Text>
      <Text style={styles.emptyText}>
        {searchQuery
          ? `Aucun résultat pour "${searchQuery}"`
          : "Il n'y a pas de tournoi disponible pour le moment"}
      </Text>
    </View>
  );

  if (loading && tournaments.length === 0) {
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
          <Text style={commonStyles.title}>Tournois</Text>
          <NotificationBell />
        </View>
        <Text style={styles.subtitle}>{tournaments.length} tournoi(s) disponible(s)</Text>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Search size={20} color={theme.colors.gray[400]} />
          <TextInput
            style={styles.searchInput}
            placeholder="Rechercher un tournoi..."
            value={searchQuery}
            onChangeText={handleSearch}
            placeholderTextColor={theme.colors.gray[400]}
          />
        </View>
        <TouchableOpacity
          style={[styles.filterIconButton, !!filters.gender && styles.filterButtonActive]}
          onPress={() => setShowGenderFilter((visible) => !visible)}
          accessibilityRole="button"
          accessibilityLabel="Filtrer par catégorie"
        >
          <Filter size={20} color={filters.gender ? theme.colors.white : theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Filters */}
      <View style={styles.filtersContainer}>
        {renderFilterButton('Tous', '🏐')}
        {renderFilterButton('beach', '🏖️', 'Beach')}
        {renderFilterButton('green', '🌱', 'Green')}
        {renderFilterButton('indoor', '🏢', 'Salle')}
      </View>

      {showGenderFilter && (
        <View style={styles.filtersContainer}>
          {TOURNAMENT_GENDERS.map(({ value, label }) => (
            <TouchableOpacity
              key={value}
              style={[styles.filterButton, filters.gender === value && styles.filterButtonActive]}
              onPress={() => handleGenderPress(value)}
              activeOpacity={0.7}
            >
              <Text style={[styles.filterText, filters.gender === value && styles.filterTextActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* List */}
      <FlatList
        data={tournaments}
        renderItem={({ item }) => (
          <TournamentCard
            tournament={item}
            onPress={() => handleTournamentPress(item.id)}
          />
        )}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          tournaments.length === 0 && styles.emptyListContent,
        ]}
        ListEmptyComponent={renderEmptyState}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.primary} />
        }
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
  },
  subtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
    marginTop: 4,
  },
  searchContainer: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.gray[100],
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing.md,
    height: 48,
    gap: theme.spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },
  filterIconButton: {
    width: 48,
    height: 48,
    backgroundColor: theme.colors.primary + '10',
    borderRadius: theme.borderRadius.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filtersContainer: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  filterButton: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.gray[100],
    borderWidth: 1,
    borderColor: 'transparent',
  },
  filterButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  filterTextActive: {
    color: theme.colors.white,
  },
  listContent: {
    padding: theme.spacing.lg,
  },
  emptyListContent: {
    flexGrow: 1,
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