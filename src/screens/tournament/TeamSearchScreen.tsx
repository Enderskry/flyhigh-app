// src/screens/tournament/TeamSearchScreen.tsx
// Trouver une équipe (joueur seul) ou des joueurs (capitaine) pour un tournoi.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeft } from 'lucide-react-native';
import { format } from 'date-fns';
import Toast from 'react-native-toast-message';
import ChoiceChips from '@/components/ui/ChoiceChips';
import Button from '@/components/ui/Button';
import { supabase } from '@/services/supabase';
import {
  MyTournamentTeam, POSITION_LABELS, isSearchOpen, teamSearchService,
} from '@/services/teamSearch';
import { useAuthStore } from '@/stores/authStore';
import { useNotificationsStore } from '@/stores/notificationsStore';
import LevelBadge from '@/components/team/LevelBadge';
import LevelPicker from '@/components/team/LevelPicker';
import { isCloseLevel, playerLevel, sortByLevel } from '@/utils/levels';
import { JoinRequest, PlayerPosition, PlayerSearch, TeamLevel, TeamOpening, TournamentFormat } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

const POSITIONS = (Object.keys(POSITION_LABELS) as PlayerPosition[])
  .map((value) => ({ value, label: POSITION_LABELS[value] }));
const SPOTS = [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) }));

interface Data {
  title: string;
  format: TournamentFormat;
  open: boolean;
  team: MyTournamentTeam | null;
  players: PlayerSearch[];
  openings: TeamOpening[];
  requests: JoinRequest[];
}

type Run = (action: () => Promise<unknown>, success?: string) => Promise<boolean>;

export default function TeamSearchScreen({ route, navigation }: any) {
  const { tournamentId } = route.params;
  const userId = useAuthStore((state) => state.user?.id);
  // Une réponse reçue pendant que l'écran est ouvert le met à jour
  const lastNotification = useNotificationsStore((state) => state.notifications[0]?.id);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [{ data: tournament, error }, team, players, openings, requests] = await Promise.all([
        supabase.from('tournaments').select('title, format, status, tournament_date').eq('id', tournamentId).single(),
        teamSearchService.getMyTeam(tournamentId, userId),
        teamSearchService.getPlayers(tournamentId),
        teamSearchService.getOpenings(tournamentId),
        teamSearchService.getRequests(tournamentId),
      ]);
      if (error) throw error;
      setData({
        title: tournament.title,
        format: tournament.format,
        open: isSearchOpen(tournament, format(new Date(), 'yyyy-MM-dd')),
        team, players, openings, requests,
      });
      setFailed(false);
    } catch (error) {
      console.error('Erreur recherche d\'équipe :', error);
      setFailed(true);
    } finally {
      setRefreshing(false);
    }
  }, [tournamentId, userId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { if (lastNotification) load(); }, [lastNotification, load]);

  const run: Run = async (action, success) => {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      if (success) Toast.show({ type: 'success', text1: success, position: 'bottom' });
      return true;
    } catch (error: any) {
      Toast.show({ type: 'error', text1: 'Action impossible', text2: error?.message, position: 'bottom' });
      return false;
    } finally {
      await load();
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={commonStyles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel="Retour">
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {data?.team?.isCaptain ? 'Trouver des joueurs' : 'Trouver une équipe'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {!data ? (
        <View style={[commonStyles.center, styles.fill]}>
          {failed ? (
            <>
              <Text style={styles.text}>Le chargement a échoué.</Text>
              <TouchableOpacity style={styles.linkBtn} onPress={load}>
                <Text style={styles.link}>Réessayer</Text>
              </TouchableOpacity>
            </>
          ) : <ActivityIndicator size="large" color={theme.colors.primary} />}
        </View>
      ) : (
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          >
            <Text style={styles.tournament}>{data.title}</Text>
            {!data.open ? (
              <Text style={styles.text}>La recherche d'équipe est fermée pour ce tournoi.</Text>
            ) : !data.team ? (
              <PlayerSide data={data} userId={userId!} tournamentId={tournamentId} run={run} busy={busy} />
            ) : data.team.isCaptain ? (
              <CaptainSide data={data} team={data.team} tournamentId={tournamentId} run={run} busy={busy} />
            ) : (
              <MemberSide team={data.team} run={run} busy={busy} />
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

// ─── Joueur sans équipe ─────────────────────────────────────────────────────
function PlayerSide({ data, userId, tournamentId, run, busy }: {
  data: Data; userId: string; tournamentId: string; run: Run; busy: boolean;
}) {
  const mine = data.players.find((p) => p.user_id === userId);
  const profileLevel = useAuthStore((state) => playerLevel(state.profile, data.format));
  const [editing, setEditing] = useState(false);
  const [level, setLevel] = useState<TeamLevel | null>(mine?.level ?? profileLevel ?? null);
  const [position, setPosition] = useState<PlayerPosition>(mine?.position ?? 'any');
  const [message, setMessage] = useState(mine?.message ?? '');

  const invites = data.requests.filter((r) => r.kind === 'invite' && r.user_id === userId);
  const sent = data.requests.filter((r) => r.kind === 'request' && r.user_id === userId);
  const myLevel = mine?.level ?? profileLevel;
  const openings = sortByLevel(
    data.openings.filter((o) => !invites.some((i) => i.team_id === o.team_id)), myLevel);

  return (
    <>
      {invites.length > 0 && (
        <Section title="Invitations reçues">
          {invites.map((invite) => (
            <Card key={invite.id} title={invite.teams?.team_name ?? 'Une équipe'} detail="t'invite à jouer ce tournoi">
              <Answer
                busy={busy}
                onAnswer={(accept) => run(() => teamSearchService.answer(invite.id, accept),
                  accept ? `Tu joues avec ${invite.teams?.team_name} !` : undefined)}
              />
            </Card>
          ))}
        </Section>
      )}

      <Section title="Je cherche une équipe">
        {mine && !editing ? (
          <Card title="Ta recherche est en ligne" detail={POSITION_LABELS[mine.position ?? 'any']} level={mine.level} message={mine.message}>
            <View style={styles.actions}>
              <LinkButton label="Modifier" onPress={() => setEditing(true)} />
              <LinkButton
                label="Arrêter la recherche"
                danger
                disabled={busy}
                onPress={() => run(() => teamSearchService.stopPlayerSearch(mine.id), 'Recherche arrêtée')}
              />
            </View>
          </Card>
        ) : (
          <View style={styles.form}>
            <LevelPicker format={data.format} label={`Ton niveau en ${data.format}`} value={level} onChange={setLevel} />
            <ChoiceChips label="Ton poste" options={POSITIONS} value={position} onChange={setPosition} />
            <MessageInput value={message} onChange={setMessage} placeholder="Ex. : dispo toute la journée" />
            <Text style={styles.hint}>
              Les autres joueurs voient ton prénom et ces informations. Le club peut aussi te placer dans une équipe.
            </Text>
            <Button
              title={mine ? 'Enregistrer' : 'Je cherche une équipe'}
              disabled={!level}
              loading={busy}
              onPress={async () => {
                const ok = await run(() => teamSearchService.lookForTeam(tournamentId, level, position, message),
                  mine ? 'Recherche modifiée' : 'Ta recherche est en ligne');
                if (ok) setEditing(false);
              }}
            />
          </View>
        )}
      </Section>

      <Section title={`Équipes qui cherchent (${openings.length})`}>
        {openings.length === 0 && (
          <Text style={styles.text}>
            Aucune pour l'instant.{mine ? ' Tu seras prévenu dès qu\'une équipe de ton niveau cherche.' : ''}
          </Text>
        )}
        {openings.map((opening) => {
          const request = sent.find((r) => r.team_id === opening.team_id);
          return (
            <Card
              key={opening.id}
              title={opening.teams?.team_name ?? 'Équipe'}
              detail={`Il manque ${opening.spots} joueur${opening.spots > 1 ? 's' : ''}${opening.level ? '' : ' · tous niveaux'}`}
              level={opening.level}
              close={isCloseLevel(opening.level, myLevel)}
              message={opening.message}
            >
              {request ? (
                <View style={styles.actions}>
                  <Text style={styles.waiting}>Demande envoyée</Text>
                  <LinkButton label="Annuler" disabled={busy} onPress={() => run(() => teamSearchService.cancelRequest(request.id))} />
                </View>
              ) : (
                <SmallButton
                  label="Demander à rejoindre"
                  disabled={busy}
                  onPress={() => run(() => teamSearchService.askToJoin(opening.id), 'Demande envoyée au capitaine')}
                />
              )}
            </Card>
          );
        })}
      </Section>
    </>
  );
}

// ─── Capitaine d'une équipe inscrite ────────────────────────────────────────
function CaptainSide({ data, team, tournamentId, run, busy }: {
  data: Data; team: MyTournamentTeam; tournamentId: string; run: Run; busy: boolean;
}) {
  const opening = data.openings.find((o) => o.team_id === team.id);
  const [editing, setEditing] = useState(false);
  const [spots, setSpots] = useState(opening?.spots ?? 1);
  const [level, setLevel] = useState<TeamLevel | null>(opening ? opening.level : team.team_level);
  const [message, setMessage] = useState(opening?.message ?? '');

  const received = data.requests.filter((r) => r.kind === 'request' && r.team_id === team.id);
  const invited = data.requests.filter((r) => r.kind === 'invite' && r.team_id === team.id);
  const wanted = opening?.level ?? team.team_level;
  const players = sortByLevel(
    data.players.filter((p) => !received.some((r) => r.user_id === p.user_id)), wanted);

  return (
    <>
      {received.length > 0 && (
        <Section title="Demandes reçues">
          {received.map((request) => (
            <Card key={request.id} title={request.player_name} detail={request.position ? POSITION_LABELS[request.position] : undefined} level={request.level} close={isCloseLevel(request.level, wanted)}>
              <Answer
                busy={busy}
                onAnswer={(accept) => run(() => teamSearchService.answer(request.id, accept),
                  accept ? `${request.player_name} rejoint ${team.team_name}` : undefined)}
              />
            </Card>
          ))}
        </Section>
      )}

      <Section title={team.team_name}>
        {opening && !editing ? (
          <Card
            title={`Il vous manque ${opening.spots} joueur${opening.spots > 1 ? 's' : ''}`}
            detail={opening.level ? undefined : 'Tous niveaux'}
            level={opening.level}
            message={opening.message}
          >
            <View style={styles.actions}>
              <LinkButton
                label="Modifier"
                onPress={() => { setSpots(opening.spots); setEditing(true); }}
              />
              <LinkButton
                label="Équipe complète"
                danger
                disabled={busy}
                onPress={() => run(() => teamSearchService.stopOpening(opening.id), 'Recherche arrêtée')}
              />
            </View>
          </Card>
        ) : (
          <View style={styles.form}>
            <ChoiceChips label="Combien de joueurs manquent ?" options={SPOTS} value={spots} onChange={setSpots} />
            <LevelPicker format={data.format} label="Niveau recherché" value={level} onChange={setLevel} noneLabel="Tous niveaux" />
            <MessageInput value={message} onChange={setMessage} placeholder="Ex. : on cherche une joueuse, bonne ambiance" />
            <Button
              title={opening ? 'Enregistrer' : 'Publier la recherche'}
              loading={busy}
              onPress={async () => {
                const ok = await run(() => teamSearchService.lookForPlayers(
                  tournamentId, team.id, spots, level, message),
                opening ? 'Recherche modifiée' : 'Recherche en ligne');
                if (ok) setEditing(false);
              }}
            />
          </View>
        )}
      </Section>

      <Section title={`Joueurs sans équipe (${players.length})`}>
        {players.length === 0 && (
          <Text style={styles.text}>
            Aucun pour l'instant.{opening ? ' Tu seras prévenu dès qu\'un joueur du bon niveau cherche.' : ''}
          </Text>
        )}
        {players.length > 0 && !opening && (
          <Text style={styles.text}>Publie ta recherche pour pouvoir les inviter.</Text>
        )}
        {players.map((player) => {
          const invite = invited.find((r) => r.user_id === player.user_id);
          return (
            <Card key={player.id} title={player.player_name} detail={POSITION_LABELS[player.position ?? 'any']} level={player.level} close={isCloseLevel(player.level, wanted)} message={player.message}>
              {invite ? (
                <View style={styles.actions}>
                  <Text style={styles.waiting}>Invitation envoyée</Text>
                  <LinkButton label="Annuler" disabled={busy} onPress={() => run(() => teamSearchService.cancelRequest(invite.id))} />
                </View>
              ) : opening ? (
                <SmallButton
                  label="Inviter"
                  disabled={busy}
                  onPress={() => run(() => teamSearchService.invite(player.id), `Invitation envoyée à ${player.player_name}`)}
                />
              ) : null}
            </Card>
          );
        })}
      </Section>
    </>
  );
}

// ─── Joueur déjà placé ──────────────────────────────────────────────────────
function MemberSide({ team, run, busy }: { team: MyTournamentTeam; run: Run; busy: boolean }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Section title={`Tu joues avec ${team.team_name}`}>
      <Text style={styles.text}>S'il manque du monde, le capitaine peut chercher des joueurs depuis cette page.</Text>
      {confirming ? (
        <Card title={`Quitter ${team.team_name} ?`} detail="Tu ne feras plus partie de l'équipe, y compris pour ses autres tournois.">
          <View style={styles.actions}>
            <LinkButton label="Rester" onPress={() => setConfirming(false)} />
            <LinkButton
              label="Quitter"
              danger
              disabled={busy}
              onPress={() => run(() => teamSearchService.leaveTeam(team.id), 'Tu as quitté l\'équipe')}
            />
          </View>
        </Card>
      ) : <LinkButton label="Quitter cette équipe" danger onPress={() => setConfirming(true)} />}
    </Section>
  );
}

// ─── Petits éléments ────────────────────────────────────────────────────────
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Card({ title, detail, level, close, message, children }: {
  title: string; detail?: string; level?: TeamLevel | null; close?: boolean; message?: string | null; children?: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {!!detail && <Text style={styles.text}>{detail}</Text>}
      {!!level && (
        <View style={styles.levelRow}>
          <LevelBadge level={level} />
          {close && <Text style={styles.close}>Niveau proche</Text>}
        </View>
      )}
      {!!message && <Text style={styles.message}>« {message} »</Text>}
      {children}
    </View>
  );
}

function Answer({ busy, onAnswer }: { busy: boolean; onAnswer: (accept: boolean) => void }) {
  return (
    <View style={styles.actions}>
      <SmallButton label="Accepter" disabled={busy} onPress={() => onAnswer(true)} />
      <LinkButton label="Refuser" danger disabled={busy} onPress={() => onAnswer(false)} />
    </View>
  );
}

function SmallButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity
      style={[styles.smallBtn, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <Text style={styles.smallBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

function LinkButton({ label, onPress, danger, disabled }: {
  label: string; onPress: () => void; danger?: boolean; disabled?: boolean;
}) {
  return (
    <TouchableOpacity style={styles.linkBtn} onPress={onPress} disabled={disabled} accessibilityRole="button">
      <Text style={[styles.link, danger && styles.linkDanger, disabled && styles.disabled]}>{label}</Text>
    </TouchableOpacity>
  );
}

function MessageInput({ value, onChange, placeholder }: {
  value: string; onChange: (value: string) => void; placeholder: string;
}) {
  return (
    <View style={styles.messageField}>
      <Text style={styles.label}>Message (facultatif)</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.gray[500]}
        maxLength={140}
        accessibilityLabel="Message"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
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
  backBtn: { padding: 4, width: 40 },
  headerTitle: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  content: { padding: theme.spacing.lg, paddingBottom: theme.spacing.xxl, gap: theme.spacing.lg },
  tournament: { fontSize: theme.fontSize.xl, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  section: { gap: theme.spacing.sm },
  sectionTitle: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  form: { gap: theme.spacing.md },
  card: {
    gap: theme.spacing.xs,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  cardTitle: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  text: { fontSize: theme.fontSize.sm, color: theme.colors.gray[700] },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  close: { fontSize: theme.fontSize.xs, fontWeight: theme.fontWeight.semibold, color: '#2e7d32' },
  message: { fontSize: theme.fontSize.sm, color: theme.colors.gray[800], fontStyle: 'italic' },
  hint: { fontSize: theme.fontSize.xs, color: theme.colors.gray[600] },
  waiting: { flex: 1, fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: '#2e7d32' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.lg },
  smallBtn: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: theme.spacing.xs,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.primaryDark,
  },
  smallBtnText: { color: theme.colors.white, fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.bold },
  linkBtn: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.primaryDark },
  linkDanger: { color: '#c62828' },
  disabled: { opacity: 0.5 },
  messageField: { gap: theme.spacing.sm },
  label: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold, color: theme.colors.gray[700] },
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
