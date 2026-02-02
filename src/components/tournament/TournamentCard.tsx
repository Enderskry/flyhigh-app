// src/components/tournaments/TournamentCard.tsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Calendar, MapPin, Users, DollarSign, Trophy } from 'lucide-react-native';
import { Tournament } from '@/types/tournament';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

interface TournamentCardProps {
  tournament: Tournament;
  onPress: () => void;
}

export default function TournamentCard({ tournament, onPress }: TournamentCardProps) {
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

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    if (date.toDateString() === today.toDateString()) {
      return "Aujourd'hui";
    } else if (date.toDateString() === tomorrow.toDateString()) {
      return 'Demain';
    } else {
      return date.toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
    }
  };

  const isFull = tournament.current_teams >= tournament.max_teams;
  const spotsLeft = tournament.max_teams - tournament.current_teams;

  return (
    <TouchableOpacity
      style={[styles.card, isFull && styles.cardFull]}
      onPress={onPress}
      activeOpacity={0.7}
      disabled={isFull}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={[styles.typeBadge, { backgroundColor: getTypeColor(tournament.tournament_type) }]}>
          <Text style={styles.typeText}>
            {getTypeEmoji(tournament.tournament_type)} {getTypeLabel(tournament.tournament_type)}
          </Text>
        </View>
        {isFull && (
          <View style={styles.fullBadge}>
            <Text style={styles.fullText}>COMPLET</Text>
          </View>
        )}
      </View>

      {/* Title */}
      <Text style={styles.title} numberOfLines={2}>
        {tournament.title}
      </Text>

      {/* Infos */}
      <View style={styles.infoContainer}>
        <View style={styles.infoRow}>
          <Calendar size={16} color={theme.colors.gray[600]} />
          <Text style={styles.infoText}>{formatDate(tournament.tournament_date)}</Text>
        </View>

        <View style={styles.infoRow}>
          <MapPin size={16} color={theme.colors.gray[600]} />
          <Text style={styles.infoText} numberOfLines={1}>
            {tournament.venue_name}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Users size={16} color={theme.colors.gray[600]} />
          <Text style={styles.infoText}>{tournament.format}</Text>
        </View>

        <View style={styles.infoRow}>
          <DollarSign size={16} color={theme.colors.gray[600]} />
          <Text style={styles.infoText}>{tournament.price}€</Text>
        </View>
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        <View style={styles.spotsContainer}>
          <Trophy size={16} color={spotsLeft <= 3 ? theme.colors.error : theme.colors.gray[600]} />
          <Text style={[styles.spotsText, spotsLeft <= 3 && styles.spotsTextLow]}>
            {spotsLeft === 0 ? 'Complet' : `${spotsLeft} place${spotsLeft > 1 ? 's' : ''} restante${spotsLeft > 1 ? 's' : ''}`}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    ...commonStyles.shadowSm,
  },
  cardFull: {
    opacity: 0.6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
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
  fullBadge: {
    backgroundColor: theme.colors.error,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  fullText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
  title: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  infoContainer: {
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  infoText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[700],
    flex: 1,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
    paddingTop: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  spotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  spotsText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  spotsTextLow: {
    color: theme.colors.error,
  },
});