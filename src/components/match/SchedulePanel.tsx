// src/components/match/SchedulePanel.tsx
// Onglet « Planning » du club : réglages, aperçu, retards, liste des matchs par heure.
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CalendarClock } from 'lucide-react-native';
import ChoiceChips from '@/components/ui/ChoiceChips';
import { getMatchLabel } from '@/services/bracket';
import { getSets } from '@/services/scoring';
import { describeLive } from '@/services/referee';
import {
  PlannedSlot, compareSchedule, formatMatchTime, formatMinutes, getRefereeSpread,
  getSlotTimes, parseTime, planSchedule, suggestDuration,
} from '@/services/schedule';
import { MatchWithTeams, ScheduleSettings } from '@/types';
import { theme } from '@/styles/theme';

interface Props {
  matches: MatchWithTeams[];
  poolNames: Record<string, string>;
  teamNames: Record<string, string>;
  /** Derniers réglages enregistrés */
  settings: ScheduleSettings | null;
  tournamentDate: string;
  tournamentStart: string;
  readOnly: boolean;
  working: boolean;
  onSave: (settings: ScheduleSettings, planned: PlannedSlot[]) => Promise<void>;
  onShift: (minutes: number) => void;
  onMatchPress: (match: MatchWithTeams) => void;
}

const toMinutes = (iso: string) => parseTime(formatMatchTime(iso)) ?? 0;

/** Heure de départ proposée : celle du tournoi, ou la suite des matchs déjà prévus. */
function suggestStart(matches: MatchWithTeams[], settings: ScheduleSettings | null, date: string, tournamentStart: string) {
  let start = parseTime(settings?.start ?? tournamentStart) ?? 9 * 60;
  const done = matches.filter((m) => m.status === 'finished');
  if (done.length > 0) {
    const planned = done.filter((m) => m.scheduled_time).map((m) => toMinutes(m.scheduled_time!));
    if (planned.length > 0) start = Math.max(...planned) + (settings?.duration ?? 20) + 10;
    const now = new Date();
    const [year, month, day] = date.split('-').map(Number);
    if (now.toDateString() === new Date(year, month - 1, day).toDateString()) {
      start = Math.max(start, now.getHours() * 60 + now.getMinutes() + 10);
    }
  }
  return formatMinutes(Math.min(Math.ceil(start / 5) * 5, 23 * 60 + 55));
}

export default function SchedulePanel(props: Props) {
  const { matches, settings, readOnly, working, onShift } = props;
  const toPlay = matches.filter((m) => m.status !== 'finished');
  const isPlanned = matches.some((m) => m.scheduled_time);
  const hasUnplanned = toPlay.some((m) => !m.scheduled_time);
  const [editing, setEditing] = useState(false);

  if (matches.length === 0) {
    return (
      <View style={styles.card}>
        <CalendarClock size={40} color={theme.colors.gray[400]} />
        <Text style={styles.title}>Crée d'abord les poules</Text>
        <Text style={styles.hint}>Le planning répartit ensuite les matchs sur tes terrains.</Text>
      </View>
    );
  }

  return (
    <>
      {!readOnly && toPlay.length > 0 && (editing || hasUnplanned) && (
        <ScheduleForm
          // Une nouvelle phase repart de réglages adaptés
          key={toPlay.some((m) => m.bracket) ? 'bracket' : 'pools'}
          {...props}
          onCancel={editing && !hasUnplanned ? () => setEditing(false) : undefined}
          onSave={async (next, planned) => {
            await props.onSave(next, planned);
            setEditing(false);
          }}
        />
      )}
      {!readOnly && !editing && !hasUnplanned && toPlay.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.label}>Décaler tous les matchs restants</Text>
          <View style={styles.row}>
            {[-5, 5, 10, 15].map((minutes) => (
              <TouchableOpacity
                key={minutes}
                style={styles.shiftBtn}
                onPress={() => onShift(minutes)}
                disabled={working}
                accessibilityLabel={`${minutes > 0 ? 'Retarder' : 'Avancer'} de ${Math.abs(minutes)} minutes`}
              >
                <Text style={styles.shiftText}>{minutes > 0 ? '+' : '−'}{Math.abs(minutes)} min</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={styles.linkBtn} onPress={() => setEditing(true)} disabled={working}>
            <Text style={styles.linkText}>Refaire le planning</Text>
          </TouchableOpacity>
        </View>
      )}
      {isPlanned && <ScheduleList {...props} />}
    </>
  );
}

function ScheduleForm({
  matches, settings, tournamentDate, tournamentStart, working, onSave, onCancel,
}: Props & { onCancel?: () => void }) {
  const toPlay = matches.filter((m) => m.status !== 'finished');
  const [courts, setCourts] = useState(settings?.courts ?? 3);
  const [start, setStart] = useState(() => suggestStart(matches, settings, tournamentDate, tournamentStart));
  const [duration, setDuration] = useState(String(
    toPlay.some((m) => m.scheduled_time) && settings
      ? settings.duration
      : Math.max(...toPlay.map((m) => suggestDuration(m.best_of)))));
  const [hasBreak, setHasBreak] = useState(!!settings?.break_start);
  const [breakStart, setBreakStart] = useState(settings?.break_start ?? '12:00');
  const [breakMinutes, setBreakMinutes] = useState(String(settings?.break_minutes ?? 60));
  const [referees, setReferees] = useState(settings?.referees ?? true);
  const [refereeScoring, setRefereeScoring] = useState(settings?.referee_scoring ?? true);

  const planned = useMemo(() => planSchedule(matches, courts, referees), [matches, courts, referees]);

  const startAt = parseTime(start);
  const breakAt = parseTime(breakStart);
  const durationMin = /^\d+$/.test(duration) ? Number(duration) : 0;
  const breakMin = /^\d+$/.test(breakMinutes) ? Number(breakMinutes) : 0;
  const next: ScheduleSettings = {
    courts,
    start: formatMinutes(startAt ?? 0),
    duration: durationMin,
    break_start: hasBreak ? formatMinutes(breakAt ?? 0) : null,
    break_minutes: hasBreak ? breakMin : 0,
    referees,
    referee_scoring: referees && refereeScoring,
  };

  let error: string | null = null;
  let end = 0;
  if (startAt === null || (hasBreak && breakAt === null)) error = 'Écris les heures comme 09:00';
  else if (durationMin < 5 || durationMin > 180) error = 'La durée doit être entre 5 et 180 minutes';
  else if (hasBreak && (breakMin < 5 || breakMin > 240)) error = 'La pause doit durer entre 5 et 240 minutes';
  else {
    const times = getSlotTimes(1 + Math.max(...planned.map((p) => p.slot)), next);
    end = times[times.length - 1] + durationMin;
    if (end > 24 * 60) error = 'Le planning dépasse minuit : ajoute un terrain ou raccourcis les matchs';
  }
  const isBracket = toPlay.some((m) => m.bracket);
  const { min, max, missing } = getRefereeSpread(matches, planned);

  return (
    <View style={styles.card}>
      <CalendarClock size={32} color={theme.colors.primary} />
      <Text style={styles.title}>{toPlay.length} match{toPlay.length > 1 ? 's' : ''} à planifier</Text>
      <ChoiceChips
        label="Terrains"
        value={courts}
        onChange={setCourts}
        options={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: n, label: String(n) }))}
      />
      <Field label="Premier match à" value={start} onChange={setStart} />
      <Field label="Minutes par match" value={duration} onChange={setDuration} numeric />
      <SwitchRow label="Pause déjeuner" value={hasBreak} onChange={setHasBreak} />
      {hasBreak && (
        <>
          <Field label="Pause à" value={breakStart} onChange={setBreakStart} />
          <Field label="Minutes de pause" value={breakMinutes} onChange={setBreakMinutes} numeric />
        </>
      )}
      <SwitchRow label="Les équipes qui ne jouent pas arbitrent à tour de rôle" value={referees} onChange={setReferees} />
      {referees && (
        <SwitchRow
          label="L'équipe qui arbitre envoie le score depuis l'appli"
          value={refereeScoring}
          onChange={setRefereeScoring}
        />
      )}

      {error ? <Text style={styles.warning}>{error}</Text> : (
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>Fin prévue vers {formatMinutes(end)}</Text>
          {referees && (
            <Text style={styles.hint}>
              {min === max ? `Chaque équipe arbitre ${max} fois` : `Chaque équipe arbitre entre ${min} et ${max} fois`}
            </Text>
          )}
          {referees && missing > 0 && (
            <Text style={isBracket ? styles.hint : styles.warning}>
              {isBracket
                ? `Arbitre à trouver sur place pour ${missing} match${missing > 1 ? 's' : ''} : les équipes éliminées sont peut-être parties.`
                : `${missing} match${missing > 1 ? 's' : ''} sans équipe libre pour arbitrer. Avec moins de terrains, il y en aurait plus.`}
            </Text>
          )}
        </View>
      )}

      <TouchableOpacity
        style={[styles.saveBtn, (!!error || working) && styles.saveBtnDisabled]}
        onPress={() => onSave(next, planned)}
        disabled={!!error || working}
      >
        {working && <ActivityIndicator size="small" color={theme.colors.white} />}
        <Text style={styles.saveText}>Enregistrer le planning</Text>
      </TouchableOpacity>
      {onCancel && (
        <TouchableOpacity style={styles.linkBtn} onPress={onCancel}>
          <Text style={styles.linkText}>Garder le planning actuel</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function Field({ label, value, onChange, numeric }: {
  label: string; value: string; onChange: (value: string) => void; numeric?: boolean;
}) {
  return (
    <View style={styles.fieldRow}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'numbers-and-punctuation'}
        maxLength={numeric ? 3 : 5}
        accessibilityLabel={label}
      />
    </View>
  );
}

function SwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.fieldRow}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

function ScheduleList({ matches, settings, poolNames, teamNames, onMatchPress }: Props) {
  const byTime = new Map<string, MatchWithTeams[]>();
  for (const match of [...matches].filter((m) => m.scheduled_time).sort(compareSchedule)) {
    const time = formatMatchTime(match.scheduled_time!);
    byTime.set(time, [...(byTime.get(time) ?? []), match]);
  }

  return (
    <View style={styles.list}>
      {[...byTime].map(([time, group]) => (
        <View key={time} style={styles.slot}>
          <Text style={styles.slotTime}>{time}</Text>
          <View style={styles.slotMatches}>
            {group.map((match) => {
              const [a, b] = (['team_a', 'team_b'] as const).map((s) => match.match_teams.find((mt) => mt.side === s));
              const finished = match.status === 'finished';
              const name = (team?: { team_id: string }) => (team && teamNames[team.team_id]) ?? 'À déterminer';
              const context = match.bracket
                ? getMatchLabel(match)
                : `Poule ${(match.pool_id && poolNames[match.pool_id]) ?? '?'}`;
              return (
                <TouchableOpacity
                  key={match.id}
                  style={[styles.match, finished && styles.matchFinished]}
                  onPress={() => onMatchPress(match)}
                >
                  <Text style={styles.context}>Terrain {match.court_number} · {context}</Text>
                  <Text style={styles.teams}>{name(a)} – {name(b)}</Text>
                  {finished && (
                    <Text style={styles.score}>{getSets(a, b).map(([x, y]) => `${x}–${y}`).join('  ')}</Text>
                  )}
                  {match.status === 'ongoing' && (
                    <Text style={styles.live}>En direct : {describeLive(match.live_sets)}</Text>
                  )}
                  {match.referee_team_id ? (
                    <Text style={styles.referee}>Arbitre : {teamNames[match.referee_team_id] ?? '—'}</Text>
                  ) : settings?.referees && !finished && (
                    <Text style={styles.referee}>Arbitre à trouver sur place</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: theme.spacing.lg,
    marginBottom: 0,
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  title: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    textAlign: 'center',
  },
  hint: { fontSize: theme.fontSize.sm, color: theme.colors.gray[600], textAlign: 'center' },
  warning: { fontSize: theme.fontSize.sm, color: '#b45309', textAlign: 'center' },
  label: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[700] },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: theme.spacing.sm },
  shiftBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  shiftText: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.bold, color: theme.colors.primaryDark },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.primaryDark },
  fieldRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  fieldLabel: { flex: 1, fontSize: theme.fontSize.sm, color: theme.colors.gray[800] },
  input: {
    width: 80,
    height: 44,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
    textAlign: 'center',
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },
  summary: { alignSelf: 'stretch', gap: theme.spacing.xs },
  summaryTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    textAlign: 'center',
  },
  saveBtn: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  saveBtnDisabled: { backgroundColor: theme.colors.gray[300] },
  saveText: { color: theme.colors.white, fontWeight: theme.fontWeight.bold, fontSize: theme.fontSize.md },
  list: { padding: theme.spacing.lg, gap: theme.spacing.md },
  slot: { flexDirection: 'row', gap: theme.spacing.md },
  slotTime: {
    width: 48,
    paddingTop: theme.spacing.sm,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  slotMatches: { flex: 1, gap: theme.spacing.xs },
  match: {
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  matchFinished: { backgroundColor: theme.colors.gray[100] },
  context: { fontSize: theme.fontSize.xs, color: theme.colors.gray[600] },
  teams: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[900] },
  score: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  live: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.bold, color: '#c62828' },
  referee: { fontSize: theme.fontSize.xs, color: theme.colors.gray[600] },
});
