// src/components/match/ScoreEntryModal.tsx
import React, { useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/styles/theme';
import { MatchWithTeams, SetScore } from '@/types';
import { BEST_OF_LABELS, SCORE_FORMAT_LABELS, evaluateMatch, getSets } from '@/services/scoring';
import { getMatchLabel } from '@/services/bracket';

interface Props {
  visible: boolean;
  match: MatchWithTeams | null;
  onClose: () => void;
  /** Une liste vide efface le score. Une erreur est affichée dans la fenêtre. */
  onSave: (matchId: string, sets: SetScore[]) => Promise<void>;
  /** Laisse un autre joueur de l'équipe reprendre l'arbitrage */
  onReleaseReferee: (matchId: string) => Promise<void>;
}

type SetInput = [string, string];

export default function ScoreEntryModal({ visible, match, onClose, onSave, onReleaseReferee }: Props) {
  const [inputs, setInputs] = useState<SetInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const teamA = match?.match_teams?.find((mt) => mt.side === 'team_a');
  const teamB = match?.match_teams?.find((mt) => mt.side === 'team_b');
  const bestOf = match?.best_of ?? 1;
  const format = match?.score_format ?? '21_sec';

  const handleShow = () => {
    const saved = getSets(teamA, teamB).map(([a, b]): SetInput => [String(a), String(b)]);
    while (saved.length < bestOf) saved.push(['', '']);
    setInputs(saved);
    setSaveError(null);
  };

  const parse = ([a, b]: SetInput): SetScore | null =>
    /^\d+$/.test(a) && /^\d+$/.test(b) ? [parseInt(a, 10), parseInt(b, 10)] : null;

  // Le 3e set ne s'affiche qu'à 1 set partout
  const firstSets = inputs.slice(0, 2).map(parse);
  const needsThirdSet = bestOf === 3 && firstSets.length === 2
    && firstSets[0] !== null && firstSets[1] !== null
    && (firstSets[0][0] - firstSets[0][1]) * (firstSets[1][0] - firstSets[1][1]) < 0;
  const visibleInputs = inputs.slice(0, bestOf === 1 ? 1 : needsThirdSet ? 3 : 2);

  const parsed = visibleInputs.map(parse);
  const complete = parsed.length > 0 && parsed.every((set) => set !== null);
  const sets = parsed.filter((set): set is SetScore => set !== null);
  const result = complete ? evaluateMatch(sets, bestOf, format) : null;
  const isValid = result !== null && result.error === null;

  const changeInput = (setIndex: number, side: 0 | 1, value: string) => {
    setSaveError(null);
    setInputs((current) => current.map((set, i) => {
      if (i !== setIndex) return set;
      return side === 0 ? [value, set[1]] : [set[0], value];
    }));
  };

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    setSaveError(null);
    try {
      await action();
      onClose();
    } catch (err: any) {
      setSaveError(err?.message ?? "Le score n'a pas pu être enregistré");
    } finally {
      setSaving(false);
    }
  };

  if (!match) return null;

  const submit = (values: SetScore[]) => run(() => onSave(match.id, values));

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

          <Text style={styles.formatLabel}>
            {getMatchLabel(match)} · {BEST_OF_LABELS[bestOf]} · {SCORE_FORMAT_LABELS[format]}
          </Text>

          <View style={styles.scoreRow}>
            <Text style={styles.teamName} numberOfLines={2}>
              {(teamA as any)?.teams?.team_name ?? 'Équipe A'}
            </Text>
            <Text style={styles.vs}>VS</Text>
            <Text style={styles.teamName} numberOfLines={2}>
              {(teamB as any)?.teams?.team_name ?? 'Équipe B'}
            </Text>
          </View>

          {visibleInputs.map((set, setIndex) => (
            <View key={setIndex} style={styles.scoreRow}>
              {([0, 1] as const).map((side) => (
                <React.Fragment key={side}>
                  {side === 1 && (
                    <Text style={styles.setLabel}>{bestOf === 1 ? '–' : `Set ${setIndex + 1}`}</Text>
                  )}
                  <View style={styles.inputCell}>
                    <TextInput
                      style={styles.scoreInput}
                      value={set[side]}
                      onChangeText={(value) => changeInput(setIndex, side, value)}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="0"
                      placeholderTextColor={theme.colors.gray[400]}
                      accessibilityLabel={`Set ${setIndex + 1}, ${
                        ((side === 0 ? teamA : teamB) as any)?.teams?.team_name ?? 'équipe'}`}
                    />
                  </View>
                </React.Fragment>
              ))}
            </View>
          ))}

          {(saveError || result?.error) && (
            <Text style={styles.errorText}>{saveError ?? result?.error}</Text>
          )}
          {isValid && result.unusual && !saveError && (
            <Text style={styles.warningText}>
              Score inhabituel pour ce format. Vérifie-le avant de confirmer.
            </Text>
          )}

          <TouchableOpacity
            style={[styles.saveBtn, (!isValid || saving) && styles.saveBtnDisabled]}
            onPress={() => submit(sets)}
            disabled={!isValid || saving}
          >
            {saving
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={styles.saveBtnText}>
                  {isValid && result.unusual ? 'Confirmer ce score' : 'Valider'}
                </Text>
            }
          </TouchableOpacity>

          {match.status !== 'finished' && !!match.referee_user_id && (
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() => run(() => onReleaseReferee(match.id))}
              disabled={saving}
            >
              <Text style={styles.releaseText}>Laisser un autre joueur arbitrer (score gardé)</Text>
            </TouchableOpacity>
          )}

          {match.status !== 'scheduled' && (
            <TouchableOpacity style={styles.clearBtn} onPress={() => submit([])} disabled={saving}>
              <Text style={styles.clearBtnText}>
                {match.status === 'ongoing' ? 'Remettre le match à jouer' : 'Effacer le score'}
              </Text>
            </TouchableOpacity>
          )}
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
  inputCell: { flex: 1, alignItems: 'center' },
  setLabel: {
    width: 52,
    textAlign: 'center',
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },
  teamName: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[800],
    textAlign: 'center',
  },
  scoreInput: {
    width: 72,
    height: 60,
    borderWidth: 2,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    textAlign: 'center',
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  vs: {
    width: 36,
    textAlign: 'center',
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
  warningText: {
    fontSize: theme.fontSize.sm,
    color: '#b45309',
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
  clearBtn: { padding: theme.spacing.md, alignItems: 'center' },
  releaseText: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.primaryDark },
  clearBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.error,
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
