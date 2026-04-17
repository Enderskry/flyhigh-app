// src/components/match/ScoreEntryModal.tsx
import React, { useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/styles/theme';
import { MatchWithTeams, ScoreFormat } from '@/types';

interface Props {
  visible: boolean;
  match: MatchWithTeams | null;
  onClose: () => void;
  onSave: (matchId: string, teamAId: string, scoreA: number, teamBId: string, scoreB: number) => Promise<void>;
}

function getScoreLabel(format?: ScoreFormat): string {
  switch (format) {
    case '21_sec': return 'Set en 21 points sec';
    case '25_sec': return 'Set en 25 points sec';
    case '25_advantage': return 'Set en 25 points avec écart de 2';
    default: return '';
  }
}

export default function ScoreEntryModal({ visible, match, onClose, onSave }: Props) {
  const [scoreA, setScoreA] = useState('');
  const [scoreB, setScoreB] = useState('');
  const [saving, setSaving] = useState(false);

  const teamA = match?.match_teams?.find((mt) => mt.side === 'team_a');
  const teamB = match?.match_teams?.find((mt) => mt.side === 'team_b');

  const handleShow = () => {
    setScoreA(teamA?.score_set1 != null ? String(teamA.score_set1) : '');
    setScoreB(teamB?.score_set1 != null ? String(teamB.score_set1) : '');
  };

  const isValid = scoreA !== '' && scoreB !== '' && scoreA !== scoreB
    && !isNaN(parseInt(scoreA, 10)) && !isNaN(parseInt(scoreB, 10));

  const handleSave = async () => {
    if (!isValid || !match || !teamA || !teamB) return;
    setSaving(true);
    try {
      await onSave(match.id, teamA.team_id, parseInt(scoreA, 10), teamB.team_id, parseInt(scoreB, 10));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!match) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onShow={handleShow}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.container}>
          <View style={styles.header}>
            <Text style={styles.title}>Saisir le score</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={theme.colors.gray[600]} />
            </TouchableOpacity>
          </View>

          {match.score_format && (
            <Text style={styles.formatLabel}>
              {getScoreLabel(match.score_format as ScoreFormat)}
            </Text>
          )}

          <View style={styles.scoreRow}>
            <View style={styles.teamScore}>
              <Text style={styles.teamName} numberOfLines={2}>
                {(teamA as any)?.teams?.team_name ?? 'Équipe A'}
              </Text>
              <TextInput
                style={styles.scoreInput}
                value={scoreA}
                onChangeText={setScoreA}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="0"
                placeholderTextColor={theme.colors.gray[400]}
              />
            </View>

            <Text style={styles.vs}>VS</Text>

            <View style={styles.teamScore}>
              <Text style={styles.teamName} numberOfLines={2}>
                {(teamB as any)?.teams?.team_name ?? 'Équipe B'}
              </Text>
              <TextInput
                style={styles.scoreInput}
                value={scoreB}
                onChangeText={setScoreB}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="0"
                placeholderTextColor={theme.colors.gray[400]}
              />
            </View>
          </View>

          {scoreA !== '' && scoreB !== '' && scoreA === scoreB && (
            <Text style={styles.errorText}>Les scores ne peuvent pas être égaux</Text>
          )}

          <TouchableOpacity
            style={[styles.saveBtn, (!isValid || saving) && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={!isValid || saving}
          >
            {saving
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={styles.saveBtnText}>Valider</Text>
            }
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: theme.colors.white,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  title: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  closeBtn: { padding: 4 },
  formatLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginBottom: theme.spacing.lg,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  teamScore: {
    flex: 1,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  teamName: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[800],
    textAlign: 'center',
  },
  scoreInput: {
    width: 72,
    height: 72,
    borderWidth: 2,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    textAlign: 'center',
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  vs: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[400],
    marginHorizontal: theme.spacing.sm,
  },
  errorText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.error,
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
  saveBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    alignItems: 'center',
    marginTop: theme.spacing.sm,
  },
  saveBtnDisabled: { backgroundColor: theme.colors.gray[300] },
  saveBtnText: {
    color: theme.colors.white,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
  },
});
