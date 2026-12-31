// src/components/team/SoloPlayersPanel.tsx
// Côté club : regrouper des joueurs seuls en une équipe inscrite au tournoi.
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CheckSquare, Square } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import Button from '@/components/ui/Button';
import LevelBadge from './LevelBadge';
import { levelRank, sortByLevel } from '@/utils/levels';
import { POSITION_LABELS, teamSearchService } from '@/services/teamSearch';
import { PlayerSearch, TournamentFormat } from '@/types';
import { theme } from '@/styles/theme';

interface Props {
  tournamentId: string;
  format: TournamentFormat;
  players: PlayerSearch[];
  isFull: boolean;
  onChange: () => void;
}

export default function SoloPlayersPanel({ tournamentId, format, players: unsorted, isFull, onChange }: Props) {
  // Dans l'ordre de sélection : le premier devient capitaine
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  // Du plus faible au plus fort : les niveaux proches se suivent
  const players = sortByLevel(unsorted, 'beginner');
  const size = parseInt(format, 10);
  const chosen = selected.filter((id) => players.some((p) => p.id === id));
  const ranks = players.filter((p) => chosen.includes(p.id) && p.level).map((p) => levelRank(p.level));
  const farApart = ranks.length > 1 && Math.max(...ranks) - Math.min(...ranks) > 2;
  const captain = players.find((p) => p.id === chosen[0]);

  const toggle = (id: string) =>
    setSelected(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);

  const create = async () => {
    setSaving(true);
    try {
      await teamSearchService.groupPlayers(tournamentId, name, chosen);
      Toast.show({ type: 'success', text1: `${name.trim()} est inscrite`, text2: 'Les joueurs sont prévenus', position: 'bottom' });
      setSelected([]);
      setName('');
    } catch (error: any) {
      Toast.show({ type: 'error', text1: "L'équipe n'a pas pu être créée", text2: error?.message, position: 'bottom' });
    } finally {
      setSaving(false);
      onChange();
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Joueurs sans équipe ({players.length})</Text>
      <Text style={styles.text}>
        {isFull
          ? 'Le tournoi est complet : ces joueurs peuvent encore rejoindre une équipe incomplète.'
          : 'Sélectionne des joueurs pour former une équipe.'}
      </Text>
      {players.map((player) => {
        const checked = chosen.includes(player.id);
        const Icon = checked ? CheckSquare : Square;
        return (
          <TouchableOpacity
            key={player.id}
            style={[styles.player, checked && styles.playerChecked]}
            onPress={() => toggle(player.id)}
            disabled={isFull || saving}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={player.player_name}
          >
            {!isFull && <Icon size={22} color={theme.colors.primaryDark} />}
            <View style={styles.playerInfo}>
              <Text style={styles.playerName}>{player.player_name}</Text>
              <Text style={styles.text}>{POSITION_LABELS[player.position ?? 'any']}</Text>
              <LevelBadge level={player.level} />
              {!!player.message && <Text style={styles.message}>« {player.message} »</Text>}
            </View>
          </TouchableOpacity>
        );
      })}

      {chosen.length > 0 && !isFull && (
        <View style={styles.form}>
          <Text style={styles.summary}>
            {chosen.length} joueur{chosen.length > 1 ? 's' : ''} sur {size} · capitaine : {captain?.player_name}
          </Text>
          {farApart && <Text style={styles.warning}>Les niveaux choisis sont éloignés.</Text>}
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Nom de l'équipe"
            placeholderTextColor={theme.colors.gray[500]}
            maxLength={60}
            accessibilityLabel="Nom de l'équipe"
          />
          <Button
            title="Créer et inscrire l'équipe"
            onPress={create}
            loading={saving}
            disabled={chosen.length < 2 || name.trim().length < 3}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: theme.spacing.lg, gap: theme.spacing.sm },
  title: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  text: { fontSize: theme.fontSize.sm, color: theme.colors.gray[700] },
  message: { fontSize: theme.fontSize.sm, color: theme.colors.gray[800], fontStyle: 'italic' },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  playerChecked: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '10' },
  warning: { fontSize: theme.fontSize.sm, color: '#b45309' },
  playerInfo: { flex: 1, gap: 2 },
  playerName: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  form: { gap: theme.spacing.sm },
  summary: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[800] },
  input: {
    minHeight: 48,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[300],
    backgroundColor: theme.colors.white,
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },
});
