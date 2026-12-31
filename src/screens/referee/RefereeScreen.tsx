// src/screens/referee/RefereeScreen.tsx
// Tableau de score géant : l'arbitre compte les points et montre l'écran aux équipes.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { ArrowLeft, ArrowLeftRight, ArrowUpDown, Minus, WifiOff } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { matchesService } from '@/services/matches';
import { getMatchLabel } from '@/services/bracket';
import { evaluateMatch, getSetTarget } from '@/services/scoring';
import {
  EMPTY_SCORE, RefereeRules, changePoint, countSets, describeLive, isSetOver,
  reopenPreviousSet, startNextSet, wouldEndMatch,
} from '@/services/referee';
import { MatchWithTeams, SetScore } from '@/types';
import { refereeStorage } from '@/utils/refereeStorage';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

const COLORS = ['#1e3a8a', '#9a3412'] as const;
const SYNC_DELAY = 800;
const RETRY_DELAY = 8000;
/** Hauteur prise en bas du carré par le bouton « − » */
const MINUS_SPACE = 72;

/** Refus de la base (match déjà terminé, droits…) : inutile de réessayer. */
const isRefusal = (error: any) => error?.code === 'P0001';

export default function RefereeScreen({ route, navigation }: any) {
  const { matchId } = route.params;
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [box, setBox] = useState({ width: 0, height: 0 });

  const [match, setMatch] = useState<MatchWithTeams | null>(null);
  const [sets, setSets] = useState<SetScore[]>(EMPTY_SCORE);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [confirming, setConfirming] = useState<'set' | 'match' | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef<SetScore[]>(EMPTY_SCORE);
  const closed = useRef(false);

  // Horizontal pendant le match. Si l'appareil refuse, l'affichage s'adapte.
  useEffect(() => {
    const { OrientationLock, lockAsync } = ScreenOrientation;
    lockAsync(OrientationLock.LANDSCAPE).catch(() => {});
    return () => { lockAsync(OrientationLock.PORTRAIT_UP).catch(() => {}); };
  }, []);

  // L'écran reste allumé pendant le match (certains navigateurs refusent : sans gravité)
  useEffect(() => {
    activateKeepAwakeAsync('referee').catch(() => {});
    return () => { deactivateKeepAwake('referee').catch(() => {}); };
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      await matchesService.startRefereeing(matchId);
      const [loaded, stored] = await Promise.all([
        matchesService.getMatch(matchId),
        refereeStorage.get(matchId),
      ]);
      // Un score pas encore envoyé depuis ce téléphone passe avant celui du serveur
      const initial: SetScore[] = stored ?? loaded.live_sets ?? EMPTY_SCORE;
      latest.current = initial;
      setSets(initial);
      setMatch(loaded);
      if (stored) scheduleSync(0);
    } catch (error) {
      if (isRefusal(error)) {
        await refereeStorage.clear(matchId);
        setLoadError((error as any).message);
        return;
      }
      console.error('Erreur arbitrage :', error);
      setLoadError('Le match n\'a pas pu être chargé. Vérifie ta connexion.');
    }
  }, [matchId]);

  useEffect(() => {
    load();
    return () => {
      // En quittant l'écran, le dernier score part tout de suite
      const pending = timer.current !== undefined;
      clearTimeout(timer.current);
      if (pending && !closed.current) sync();
      closed.current = true;
    };
  }, [load]);

  function scheduleSync(delay: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(sync, delay);
  }

  async function sync() {
    timer.current = undefined;
    const sent = latest.current;
    try {
      await matchesService.sendLiveScore(matchId, sent);
      setOffline(false);
      if (sent === latest.current) await refereeStorage.clear(matchId);
    } catch (error: any) {
      if (closed.current) return;
      if (isRefusal(error)) {
        await refereeStorage.clear(matchId);
        closed.current = true;
        setMatch(null);
        setLoadError(error.message);
        return;
      }
      setOffline(true);
      if (timer.current === undefined) scheduleSync(RETRY_DELAY);
    }
  }

  const update = (next: SetScore[]) => {
    if (next === latest.current) return;
    latest.current = next;
    setSets(next);
    // Gardé sur le téléphone tant que le serveur ne l'a pas reçu
    refereeStorage.set(matchId, next).catch(() => {});
    scheduleSync(SYNC_DELAY);
  };

  // Quitter avant le premier point laisse la place à un coéquipier
  const leave = async () => {
    const [[a, b]] = latest.current;
    if (latest.current.length === 1 && a === 0 && b === 0) {
      clearTimeout(timer.current);
      timer.current = undefined;
      closed.current = true;
      try {
        await matchesService.sendLiveScore(matchId, latest.current);
        await refereeStorage.clear(matchId);
        await matchesService.releaseRefereeing(matchId);
      } catch (error) {
        console.error('Arbitrage non libéré :', error);
      }
    }
    navigation.goBack();
  };

  const finishMatch = async () => {
    setSending(true);
    setSendError(null);
    clearTimeout(timer.current);
    timer.current = undefined;
    try {
      await matchesService.sendFinalScore(matchId, latest.current);
      closed.current = true;
      await refereeStorage.clear(matchId);
      Toast.show({ type: 'success', text1: 'Score envoyé', text2: 'Merci pour l\'arbitrage !', position: 'bottom' });
      navigation.goBack();
    } catch (error: any) {
      setSendError(isRefusal(error)
        ? error.message
        : 'Pas de connexion : le score est gardé sur ce téléphone, réessaie dans un instant.');
    } finally {
      setSending(false);
    }
  };

  if (!match) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center, styles.message]}>
        {loadError ? (
          <>
            <Text style={styles.messageText}>{loadError}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.goBack()}>
              <Text style={styles.primaryText}>Retour</Text>
            </TouchableOpacity>
          </>
        ) : <ActivityIndicator size="large" color={theme.colors.primary} />}
      </SafeAreaView>
    );
  }

  const rules: RefereeRules = { bestOf: match.best_of, format: match.score_format ?? '21_sec' };
  const names = (['team_a', 'team_b'] as const).map((side) =>
    match.match_teams.find((mt) => mt.side === side)?.teams?.team_name ?? '—');
  const current = sets[sets.length - 1];
  const done = sets.slice(0, -1);
  const setsWon = countSets(done);
  const over = isSetOver(sets, rules);
  const endsMatch = wouldEndMatch(sets, rules);
  const tied = current[0] === current[1];
  const canReopen = reopenPreviousSet(sets) !== sets;
  // Le plus grand possible au centre du carré, sans toucher le nom ni le « − ».
  // Jamais 0, même avant la mesure du carré : Android fait planter l'appli.
  const digitSize = Math.max(1, Math.min(box.width * 0.74, (box.height / 2 - MINUS_SPACE) / 0.37));

  const goNext = () => (endsMatch ? setConfirming('match') : update(startNextSet(sets)));
  const winner = names[evaluateMatch(sets, rules.bestOf, rules.format).winner === 'team_b' ? 1 : 0];

  const half = (side: 0 | 1, position: 0 | 1) => {
    // À l'horizontal, le « − » se place du côté extérieur
    const outer = landscape && position === 1 ? 'right' : 'left';
    return (
      <View
        key={side}
        style={[styles.half, { backgroundColor: COLORS[side] }]}
        onLayout={position === 0 ? ({ nativeEvent: { layout } }) =>
          setBox({ width: layout.width, height: layout.height }) : undefined}
      >
        <TouchableOpacity
          style={styles.tapArea}
          activeOpacity={0.8}
          onPress={() => update(changePoint(latest.current, side, 1, rules))}
          accessibilityRole="button"
          accessibilityLabel={`Ajouter un point à ${names[side]}, ${current[side]} points`}
        >
          <Text style={styles.teamName} numberOfLines={1}>{names[side]}</Text>
          <Text
            style={[styles.points, { fontSize: digitSize, lineHeight: digitSize * 1.2 }]}
            allowFontScaling={false}
          >
            {current[side]}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.minusBtn, { [outer]: 12 }]}
          onPress={() => update(changePoint(latest.current, side, -1, rules))}
          accessibilityRole="button"
          accessibilityLabel={`Retirer un point à ${names[side]}`}
        >
          <Minus size={32} color={theme.colors.white} />
        </TouchableOpacity>
      </View>
    );
  };

  const [first, second]: [0 | 1, 0 | 1] = swapped ? [1, 0] : [0, 1];
  const setInfo = `${rules.bestOf === 3 ? `Set ${sets.length} · ` : ''}en ${getSetTarget(rules.format, sets.length - 1)} points`
    + (done.length > 0 ? `  (${describeLive(done.map((set): SetScore => [set[first], set[second]]))})` : '');
  const status = offline ? (
    <View style={styles.offline}>
      <WifiOff size={16} color="#fde68a" />
      <Text style={styles.offlineText}>Hors ligne, score gardé sur ce téléphone</Text>
    </View>
  ) : null;
  const action = over ? (
    <TouchableOpacity style={styles.primaryBtn} onPress={goNext}>
      <Text style={styles.primaryText}>{endsMatch ? 'Terminer le match' : 'Set suivant'}</Text>
    </TouchableOpacity>
  ) : canReopen ? (
    <TouchableOpacity style={styles.linkBtn} onPress={() => update(reopenPreviousSet(sets))}>
      <Text style={styles.linkText}>Revenir au set précédent</Text>
    </TouchableOpacity>
  ) : (
    <TouchableOpacity style={styles.linkBtn} onPress={() => setConfirming('set')} disabled={tied}>
      <Text style={[styles.linkText, tied && styles.linkDisabled]}>
        {rules.bestOf === 3 ? 'Arrêter le set ici' : 'Arrêter le match ici'}
      </Text>
    </TouchableOpacity>
  );
  const setsScore = rules.bestOf === 3 ? (
    <View
      style={styles.setsWon}
      accessible
      accessibilityLabel={`Sets : ${names[first]} ${setsWon[first]}, ${names[second]} ${setsWon[second]}`}
    >
      <Text style={styles.setsDigit} allowFontScaling={false}>{setsWon[first]}</Text>
      <View style={styles.setsDash} />
      <Text style={styles.setsDigit} allowFontScaling={false}>{setsWon[second]}</Text>
    </View>
  ) : null;
  const SwapIcon = landscape ? ArrowLeftRight : ArrowUpDown;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={leave} accessibilityLabel="Retour">
          <ArrowLeft size={24} color={theme.colors.white} />
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          {landscape && <Text style={styles.headerSet} numberOfLines={1}>{setInfo}</Text>}
          <Text style={styles.headerText} numberOfLines={1}>
            {getMatchLabel(match)}{match.court_number ? ` · Terrain ${match.court_number}` : ''}
          </Text>
          {landscape && status}
        </View>
        {landscape && action}
        <TouchableOpacity style={styles.swapBtn} onPress={() => setSwapped((s) => !s)} accessibilityRole="button">
          <SwapIcon size={20} color={theme.colors.white} />
          <Text style={styles.swapText}>Changer de côté</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.board, landscape && styles.boardLandscape]}>
        {half(first, 0)}
        {!landscape && (
          <View style={styles.middle}>
            {setsScore}
            <Text style={styles.middleText}>{setInfo}</Text>
            {status}
            {action}
          </View>
        )}
        {half(second, 1)}
        {landscape && setsScore && <View style={styles.setsBadge} pointerEvents="none">{setsScore}</View>}
      </View>

      <Modal visible={confirming !== null} transparent animationType="fade"
        supportedOrientations={['portrait', 'landscape']} onRequestClose={() => setConfirming(null)}>
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>
              {endsMatch ? `Victoire de ${winner}` : 'Arrêter ce set ?'}
            </Text>
            <Text style={styles.dialogScore}>{describeLive(endsMatch ? sets : [current])}</Text>
            <Text style={styles.dialogText}>
              {!over ? 'Le nombre de points habituel n\'est pas atteint. ' : ''}
              {endsMatch ? 'Une fois le score envoyé, seul le club pourra le corriger.' : ''}
            </Text>
            {sendError && <Text style={styles.dialogError}>{sendError}</Text>}
            <TouchableOpacity
              style={[styles.primaryBtn, sending && styles.primaryDisabled]}
              disabled={sending}
              onPress={() => {
                if (endsMatch) {
                  finishMatch();
                } else {
                  update(startNextSet(sets));
                  setConfirming(null);
                }
              }}
            >
              <Text style={styles.primaryText}>{sending ? 'Envoi…' : endsMatch ? 'Envoyer le score' : 'Set suivant'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.linkBtn}
              disabled={sending}
              onPress={() => { setConfirming(null); setSendError(null); }}
            >
              <Text style={styles.dialogLink}>Continuer le match</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111827' },
  message: { padding: theme.spacing.lg, gap: theme.spacing.lg },
  messageText: { fontSize: theme.fontSize.md, color: theme.colors.gray[800], textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.sm },
  iconBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerInfo: { flex: 1, paddingHorizontal: theme.spacing.sm },
  headerSet: { textAlign: 'center', color: theme.colors.white, fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold },
  headerText: { textAlign: 'center', color: theme.colors.white, fontSize: theme.fontSize.sm },
  swapBtn: {
    minHeight: 44,
    marginVertical: theme.spacing.xs,
    marginLeft: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
  },
  swapText: { color: theme.colors.white, fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold },
  board: { flex: 1 },
  boardLandscape: { flexDirection: 'row' },
  half: { flex: 1 },
  tapArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  teamName: {
    position: 'absolute', top: 12, left: theme.spacing.md, right: theme.spacing.md, textAlign: 'center', color: theme.colors.white, fontSize: theme.fontSize.xl, fontWeight: theme.fontWeight.bold,
  },
  points: { textAlign: 'center', color: theme.colors.white, fontWeight: theme.fontWeight.bold, fontVariant: ['tabular-nums'] },
  minusBtn: {
    position: 'absolute',
    bottom: 12,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.6)',
  },
  // À cheval sur les deux carrés, en bas
  setsBadge: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' },
  setsWon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.md,
    backgroundColor: '#111827',
  },
  // Cases de même largeur et tiret dessiné : « 1–0 » reste aussi régulier que « 0–0 »
  setsDigit: {
    width: 26,
    textAlign: 'center',
    color: theme.colors.white,
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
  },
  setsDash: { width: 12, height: 4, borderRadius: 2, backgroundColor: theme.colors.white },
  middle: { alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xs, minHeight: 92, padding: theme.spacing.sm },
  middleText: { color: theme.colors.white, fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.semibold },
  offline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xs },
  offlineText: { color: '#fde68a', fontSize: theme.fontSize.sm },
  primaryBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
    borderRadius: theme.borderRadius.md,
    backgroundColor: '#15803d',
  },
  primaryDisabled: { opacity: 0.6 },
  primaryText: {
    color: theme.colors.white, fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, textAlign: 'center',
  },
  linkBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: theme.spacing.md },
  linkText: { color: theme.colors.white, fontSize: theme.fontSize.sm, textDecorationLine: 'underline' },
  linkDisabled: { opacity: 0.4 },
  overlay: { flex: 1, justifyContent: 'center', padding: theme.spacing.lg, backgroundColor: 'rgba(0,0,0,0.7)' },
  dialog: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.white,
  },
  dialogTitle: {
    fontSize: theme.fontSize.xl, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900], textAlign: 'center',
  },
  dialogScore: {
    fontSize: theme.fontSize.xxl, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900], textAlign: 'center',
  },
  dialogText: { fontSize: theme.fontSize.sm, color: theme.colors.gray[700], textAlign: 'center' },
  dialogError: { fontSize: theme.fontSize.sm, color: '#c62828', textAlign: 'center' },
  dialogLink: { fontSize: theme.fontSize.md, color: theme.colors.primaryDark, textAlign: 'center', fontWeight: theme.fontWeight.semibold },
});
