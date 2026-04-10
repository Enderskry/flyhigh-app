# Semaine 5 — Matchs & Brackets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter la gestion des matchs en 2 phases (poules → reclassement) côté club (saisie des scores) et côté joueur (consulter ses matchs et classements).

**Architecture:** Deux nouveaux écrans dédiés accessibles depuis les détails du tournoi (`ClubMatchManagementScreen` et `TournamentMatchesScreen`). Service `matchesService` pour toute la logique métier. Pas de nouveau store Zustand — données chargées localement via `useState` + `useEffect`, cohérent avec le pattern du projet.

**Tech Stack:** React Native / Expo, Supabase (PostgreSQL), TypeScript, React Navigation (NativeStack flat), lucide-react-native, react-native-toast-message

---

## Fichiers créés / modifiés

| Action | Fichier |
|---|---|
| SQL Supabase | Tables `pools`, `pool_teams`, update `matches` |
| Modify | `src/types/index.ts` |
| Create | `src/services/matches.ts` |
| Modify | `src/navigation/index.tsx` |
| Create | `src/components/match/ScoreEntryModal.tsx` |
| Create | `src/screens/club/ClubMatchManagementScreen.tsx` |
| Create | `src/screens/tournament/TournamentMatchesScreen.tsx` |
| Modify | `src/screens/club/ClubTournamentDetailScreen.tsx` |
| Modify | `src/screens/tournament/TournamentDetailScreen.tsx` |

---

### Task 1: Base de données — tables pools, pool_teams et migration matches

**Files:**
- SQL à exécuter dans Supabase Dashboard → SQL Editor

- [ ] **Step 1: Créer la table `pools`**

```sql
CREATE TABLE pools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  phase INT NOT NULL CHECK (phase IN (1, 2)),
  pool_name TEXT NOT NULL,
  pool_rank_start INT NOT NULL DEFAULT 1,
  score_format TEXT NOT NULL DEFAULT '21_sec'
    CHECK (score_format IN ('21_sec', '25_sec', '25_advantage')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pools_tournament_phase ON pools(tournament_id, phase);
```

- [ ] **Step 2: Créer la table `pool_teams`**

```sql
CREATE TABLE pool_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES pools(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  UNIQUE(pool_id, team_id)
);

CREATE INDEX idx_pool_teams_pool_id ON pool_teams(pool_id);
CREATE INDEX idx_pool_teams_team_id ON pool_teams(team_id);
```

- [ ] **Step 3: Mettre à jour la table `matches`**

```sql
ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS pool_id UUID REFERENCES pools(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS score_format TEXT DEFAULT '21_sec'
    CHECK (score_format IN ('21_sec', '25_sec', '25_advantage'));

CREATE INDEX idx_matches_pool_id ON matches(pool_id);
```

- [ ] **Step 4: Activer RLS sur les nouvelles tables**

```sql
ALTER TABLE pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE pool_teams ENABLE ROW LEVEL SECURITY;

-- Lecture publique
CREATE POLICY "pools_read_all" ON pools FOR SELECT USING (true);
CREATE POLICY "pool_teams_read_all" ON pool_teams FOR SELECT USING (true);

-- Écriture réservée au club propriétaire
CREATE POLICY "pools_write_club" ON pools FOR ALL USING (
  tournament_id IN (
    SELECT t.id FROM tournaments t
    JOIN clubs c ON c.id = t.club_id
    WHERE c.user_id = auth.uid()
  )
);

CREATE POLICY "pool_teams_write_club" ON pool_teams FOR ALL USING (
  pool_id IN (
    SELECT p.id FROM pools p
    JOIN tournaments t ON t.id = p.tournament_id
    JOIN clubs c ON c.id = t.club_id
    WHERE c.user_id = auth.uid()
  )
);
```

- [ ] **Step 5: Vérifier dans Supabase Table Editor**

Vérifier que `pools` et `pool_teams` apparaissent et que `matches` a les colonnes `pool_id` et `score_format`.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: add pools, pool_teams tables and update matches schema"
```

---

### Task 2: Types TypeScript

**Files:**
- Modify: `src/types/index.ts`

- [ ] **Step 1: Ajouter ScoreFormat, Pool, PoolTeam, Standing, PoolWithDetails**

Après la ligne `export type MatchStatus = ...` dans `src/types/index.ts`, ajouter :

```ts
export type ScoreFormat = '21_sec' | '25_sec' | '25_advantage';

export interface Pool {
  id: string;
  tournament_id: string;
  phase: 1 | 2;
  pool_name: string;
  pool_rank_start: number;
  score_format: ScoreFormat;
  created_at: string;
}

export interface PoolTeam {
  id: string;
  pool_id: string;
  team_id: string;
}

export interface Standing {
  team_id: string;
  team_name: string;
  wins: number;
  losses: number;
  points_for: number;
  points_against: number;
  rank?: number;
}

export interface MatchTeamWithTeam extends MatchTeam {
  teams: Team;
}

export interface MatchWithTeams extends Match {
  match_teams: MatchTeamWithTeam[];
}

export interface PoolWithDetails extends Pool {
  teams: Team[];
  matches: MatchWithTeams[];
  standings: Standing[];
}
```

- [ ] **Step 2: Mettre à jour l'interface Match existante**

Trouver l'interface `Match` dans `src/types/index.ts` et ajouter les deux champs optionnels :

```ts
  // Ajouts Semaine 5
  pool_id?: string;
  score_format?: ScoreFormat;
```

- [ ] **Step 3: Vérifier la compilation**

```bash
npx tsc --noEmit
```

Expected: aucune erreur.

- [ ] **Step 4: Commit**

```bash
git add src/types/index.ts
git commit -m "feat(types): add Pool, Standing, ScoreFormat and related types"
```

---

### Task 3: Service matchesService — poules et classement

**Files:**
- Create: `src/services/matches.ts`

- [ ] **Step 1: Créer `src/services/matches.ts`**

```ts
// src/services/matches.ts
import { supabase } from './supabase';
import { Pool, PoolWithDetails, Standing, ScoreFormat } from '@/types';

function getPoolName(index: number): string {
  return String.fromCharCode(65 + index); // A, B, C...
}

function getPhase2ScoreFormat(poolIndex: number): ScoreFormat {
  return poolIndex === 0 ? '25_advantage' : '25_sec';
}

export const matchesService = {
  /**
   * Génère N poules et y répartit les équipes equitablement.
   * Phase 1 : toutes les équipes inscrites.
   * Phase 2 : équipes triées par classement général Phase 1.
   */
  async generatePools(
    tournamentId: string,
    phase: 1 | 2,
    teamIds: string[],
    numPools: number
  ): Promise<Pool[]> {
    const poolSize = Math.ceil(teamIds.length / numPools);
    const pools: Pool[] = [];

    for (let i = 0; i < numPools; i++) {
      const sliceStart = i * poolSize;
      const sliceEnd = Math.min(sliceStart + poolSize, teamIds.length);
      const poolTeams = teamIds.slice(sliceStart, sliceEnd);
      if (poolTeams.length === 0) continue;

      const scoreFormat: ScoreFormat =
        phase === 1 ? '21_sec' : getPhase2ScoreFormat(i);

      const { data: pool, error } = await supabase
        .from('pools')
        .insert({
          tournament_id: tournamentId,
          phase,
          pool_name: getPoolName(i),
          pool_rank_start: sliceStart + 1,
          score_format: scoreFormat,
        })
        .select()
        .single();

      if (error) throw error;

      const { error: ptError } = await supabase
        .from('pool_teams')
        .insert(poolTeams.map((teamId) => ({ pool_id: pool.id, team_id: teamId })));

      if (ptError) throw ptError;

      pools.push(pool as Pool);
    }

    return pools;
  },

  /**
   * Récupère les poules d'une phase avec équipes, matchs et classements calculés.
   */
  async getPoolsWithDetails(
    tournamentId: string,
    phase: 1 | 2
  ): Promise<PoolWithDetails[]> {
    const { data: pools, error: poolsError } = await supabase
      .from('pools')
      .select('*')
      .eq('tournament_id', tournamentId)
      .eq('phase', phase)
      .order('pool_rank_start', { ascending: true });

    if (poolsError) throw poolsError;
    if (!pools || pools.length === 0) return [];

    const results: PoolWithDetails[] = [];

    for (const pool of pools) {
      const { data: ptRows, error: ptError } = await supabase
        .from('pool_teams')
        .select('*, teams(id, team_name, team_level)')
        .eq('pool_id', pool.id);

      if (ptError) throw ptError;
      const teams = ptRows?.map((r: any) => r.teams) ?? [];

      const { data: matches, error: mError } = await supabase
        .from('matches')
        .select('*, match_teams(*, teams(id, team_name))')
        .eq('pool_id', pool.id)
        .order('match_number', { ascending: true });

      if (mError) throw mError;

      const standings = matchesService.computeStandings(teams, matches ?? []);

      results.push({ ...(pool as Pool), teams, matches: (matches ?? []) as any, standings });
    }

    return results;
  },

  /**
   * Calcule le classement d'une poule.
   * Tri : victoires DESC, puis points marqués DESC.
   */
  computeStandings(teams: any[], matches: any[]): Standing[] {
    const map: Record<string, Standing> = {};

    for (const team of teams) {
      map[team.id] = {
        team_id: team.id,
        team_name: team.team_name,
        wins: 0,
        losses: 0,
        points_for: 0,
        points_against: 0,
      };
    }

    for (const match of matches) {
      if (match.status !== 'finished') continue;
      const mts: any[] = match.match_teams ?? [];
      const teamA = mts.find((t: any) => t.side === 'team_a');
      const teamB = mts.find((t: any) => t.side === 'team_b');
      if (!teamA || !teamB) continue;

      const sA = teamA.score_set1 ?? 0;
      const sB = teamB.score_set1 ?? 0;

      if (map[teamA.team_id]) {
        map[teamA.team_id].points_for += sA;
        map[teamA.team_id].points_against += sB;
        if (teamA.is_winner) map[teamA.team_id].wins++;
        else map[teamA.team_id].losses++;
      }
      if (map[teamB.team_id]) {
        map[teamB.team_id].points_for += sB;
        map[teamB.team_id].points_against += sA;
        if (teamB.is_winner) map[teamB.team_id].wins++;
        else map[teamB.team_id].losses++;
      }
    }

    return Object.values(map)
      .sort((a, b) => b.wins !== a.wins ? b.wins - a.wins : b.points_for - a.points_for)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
  },

  /**
   * Classement général après Phase 1 :
   * toutes les équipes de tous les pools, triées globalement.
   */
  async getGeneralStandings(tournamentId: string): Promise<Standing[]> {
    const pools = await matchesService.getPoolsWithDetails(tournamentId, 1);
    return pools
      .flatMap((p) => p.standings)
      .sort((a, b) => b.wins !== a.wins ? b.wins - a.wins : b.points_for - a.points_for)
      .map((s, idx) => ({ ...s, rank: idx + 1 }));
  },

  /**
   * Récupère la poule d'une équipe pour une phase donnée.
   */
  async getTeamPool(
    tournamentId: string,
    teamId: string,
    phase: 1 | 2
  ): Promise<PoolWithDetails | null> {
    const pools = await matchesService.getPoolsWithDetails(tournamentId, phase);
    return pools.find((p) => p.teams.some((t: any) => t.id === teamId)) ?? null;
  },

  /**
   * Vérifie si tous les matchs d'une phase ont un score (status = 'finished').
   */
  async allMatchesFinished(tournamentId: string, phase: 1 | 2): Promise<boolean> {
    const { data: pools } = await supabase
      .from('pools')
      .select('id')
      .eq('tournament_id', tournamentId)
      .eq('phase', phase);

    if (!pools || pools.length === 0) return false;
    const poolIds = pools.map((p: any) => p.id);

    const { count: total } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .in('pool_id', poolIds);

    const { count: finished } = await supabase
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .in('pool_id', poolIds)
      .eq('status', 'finished');

    return total != null && finished != null && total > 0 && finished === total;
  },
};
```

- [ ] **Step 2: Vérifier la compilation**

```bash
npx tsc --noEmit
```

Expected: aucune erreur.

- [ ] **Step 3: Commit**

```bash
git add src/services/matches.ts
git commit -m "feat(matches): add matchesService with pool management and standings"
```

---

### Task 4: Service matchesService — génération de matchs, score et Phase 2

**Files:**
- Modify: `src/services/matches.ts`

- [ ] **Step 1: Ajouter `generateMatches` et `saveScore` dans l'objet `matchesService`**

Ajouter ces méthodes après `allMatchesFinished` dans `src/services/matches.ts` :

```ts
  /**
   * Génère les matchs round-robin pour une poule (chaque paire joue 1 match).
   */
  async generateMatches(poolId: string, scoreFormat: ScoreFormat): Promise<void> {
    const { data: ptRows, error: ptError } = await supabase
      .from('pool_teams')
      .select('team_id, pools(tournament_id)')
      .eq('pool_id', poolId);

    if (ptError) throw ptError;
    if (!ptRows || ptRows.length < 2) return;

    const teamIds = ptRows.map((r: any) => r.team_id);
    const tournamentId = (ptRows[0] as any).pools.tournament_id;

    // Générer toutes les paires
    const pairs: [string, string][] = [];
    for (let i = 0; i < teamIds.length; i++) {
      for (let j = i + 1; j < teamIds.length; j++) {
        pairs.push([teamIds[i], teamIds[j]]);
      }
    }

    const matchInserts = pairs.map((_, idx) => ({
      tournament_id: tournamentId,
      pool_id: poolId,
      match_type: 'pool',
      match_number: idx + 1,
      status: 'scheduled',
      score_format: scoreFormat,
    }));

    const { data: insertedMatches, error: mError } = await supabase
      .from('matches')
      .insert(matchInserts)
      .select();

    if (mError) throw mError;

    const matchTeamInserts: any[] = [];
    insertedMatches!.forEach((match: any, idx: number) => {
      matchTeamInserts.push(
        { match_id: match.id, team_id: pairs[idx][0], side: 'team_a', score_set1: null, final_score: 0, is_winner: false },
        { match_id: match.id, team_id: pairs[idx][1], side: 'team_b', score_set1: null, final_score: 0, is_winner: false }
      );
    });

    const { error: mtError } = await supabase
      .from('match_teams')
      .insert(matchTeamInserts);

    if (mtError) throw mtError;
  },

  /**
   * Sauvegarde le score d'un match et désigne le gagnant.
   * Met à jour les match_teams existants (créés lors de generateMatches).
   */
  async saveScore(
    matchId: string,
    teamAId: string,
    scoreA: number,
    teamBId: string,
    scoreB: number
  ): Promise<void> {
    const winnerA = scoreA > scoreB;

    const { error: errA } = await supabase
      .from('match_teams')
      .update({ score_set1: scoreA, final_score: scoreA, is_winner: winnerA })
      .eq('match_id', matchId)
      .eq('team_id', teamAId);

    if (errA) throw errA;

    const { error: errB } = await supabase
      .from('match_teams')
      .update({ score_set1: scoreB, final_score: scoreB, is_winner: !winnerA })
      .eq('match_id', matchId)
      .eq('team_id', teamBId);

    if (errB) throw errB;

    const { error: errM } = await supabase
      .from('matches')
      .update({ status: 'finished', finished_at: new Date().toISOString() })
      .eq('id', matchId);

    if (errM) throw errM;
  },

  /**
   * Génère la Phase 2 : poules de reclassement basées sur le classement Phase 1.
   * Génère aussi les matchs pour chaque poule Phase 2.
   */
  async generatePhase2(tournamentId: string, numPools: number): Promise<Pool[]> {
    const standings = await matchesService.getGeneralStandings(tournamentId);
    const teamIds = standings.map((s) => s.team_id);
    const pools = await matchesService.generatePools(tournamentId, 2, teamIds, numPools);

    for (const pool of pools) {
      await matchesService.generateMatches(pool.id, pool.score_format);
    }

    await supabase
      .from('tournaments')
      .update({ status: 'ongoing' })
      .eq('id', tournamentId);

    return pools;
  },
```

- [ ] **Step 2: Vérifier la compilation**

```bash
npx tsc --noEmit
```

Expected: aucune erreur.

- [ ] **Step 3: Commit**

```bash
git add src/services/matches.ts
git commit -m "feat(matches): add generateMatches, saveScore, generatePhase2"
```

---

### Task 5: Navigation — ajouter les nouvelles routes

**Files:**
- Modify: `src/navigation/index.tsx`

- [ ] **Step 1: Mettre à jour `RootStackParamList`**

Trouver `RootStackParamList` dans `src/navigation/index.tsx` et ajouter :

```ts
ClubMatchManagement: { tournamentId: string };
TournamentMatches: { tournamentId: string; teamId: string };
```

- [ ] **Step 2: Ajouter les imports**

En haut du fichier, ajouter :

```ts
import ClubMatchManagementScreen from '@/screens/club/ClubMatchManagementScreen';
import TournamentMatchesScreen from '@/screens/tournament/TournamentMatchesScreen';
```

- [ ] **Step 3: Ajouter les écrans dans les stacks**

Dans le stack club (après `CreateTournament`) :

```tsx
<Stack.Screen name="ClubMatchManagement" component={ClubMatchManagementScreen} />
```

Dans le stack joueur (après `Profile`) :

```tsx
<Stack.Screen name="TournamentMatches" component={TournamentMatchesScreen} />
```

- [ ] **Step 4: Commit**

```bash
git add src/navigation/index.tsx
git commit -m "feat(nav): add ClubMatchManagement and TournamentMatches routes"
```

---

### Task 6: ScoreEntryModal

**Files:**
- Create: `src/components/match/ScoreEntryModal.tsx`

- [ ] **Step 1: Créer le composant**

Créer `src/components/match/ScoreEntryModal.tsx` :

```tsx
// src/components/match/ScoreEntryModal.tsx
import React, { useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
} from 'react-native';
import { X } from 'lucide-react-native';
import { theme } from '@/styles/theme';
import { MatchWithTeams, ScoreFormat } from '@/types';

interface Props {
  visible: boolean;
  match: MatchWithTeams | null;
  onClose: () => void;
  onSave: (matchId: string, teamAId: string, scoreA: number, teamBId: string, scoreB: number) => void;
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

  const teamA = match?.match_teams?.find((mt) => mt.side === 'team_a');
  const teamB = match?.match_teams?.find((mt) => mt.side === 'team_b');

  const handleShow = () => {
    setScoreA(teamA?.score_set1 != null ? String(teamA.score_set1) : '');
    setScoreB(teamB?.score_set1 != null ? String(teamB.score_set1) : '');
  };

  const isValid = scoreA !== '' && scoreB !== '' && scoreA !== scoreB
    && !isNaN(parseInt(scoreA, 10)) && !isNaN(parseInt(scoreB, 10));

  const handleSave = () => {
    if (!isValid || !match || !teamA || !teamB) return;
    onSave(match.id, teamA.team_id, parseInt(scoreA, 10), teamB.team_id, parseInt(scoreB, 10));
    onClose();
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
            style={[styles.saveBtn, !isValid && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={!isValid}
          >
            <Text style={styles.saveBtnText}>Valider</Text>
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
```

- [ ] **Step 2: Vérifier la compilation**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/components/match/ScoreEntryModal.tsx
git commit -m "feat(match): add ScoreEntryModal component"
```

---

### Task 7: ClubMatchManagementScreen

**Files:**
- Create: `src/screens/club/ClubMatchManagementScreen.tsx`

- [ ] **Step 1: Créer l'écran**

Créer `src/screens/club/ClubMatchManagementScreen.tsx` :

```tsx
// src/screens/club/ClubMatchManagementScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeft, Play, Plus, Trophy } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { supabase } from '@/services/supabase';
import { matchesService } from '@/services/matches';
import { PoolWithDetails, MatchWithTeams } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import ScoreEntryModal from '@/components/match/ScoreEntryModal';

export default function ClubMatchManagementScreen({ route, navigation }: any) {
  const { tournamentId } = route.params;

  const [activePhase, setActivePhase] = useState<1 | 2>(1);
  const [phase1Pools, setPhase1Pools] = useState<PoolWithDetails[]>([]);
  const [phase2Pools, setPhase2Pools] = useState<PoolWithDetails[]>([]);
  const [registeredTeamIds, setRegisteredTeamIds] = useState<string[]>([]);
  const [numPools, setNumPools] = useState('3');
  const [loading, setLoading] = useState(true);
  const [phase1Done, setPhase1Done] = useState(false);
  const [phase2Exists, setPhase2Exists] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<MatchWithTeams | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: regs } = await supabase
        .from('registrations')
        .select('team_id')
        .eq('tournament_id', tournamentId)
        .eq('is_confirmed', true);

      setRegisteredTeamIds(regs?.map((r: any) => r.team_id) ?? []);

      const [p1, p2] = await Promise.all([
        matchesService.getPoolsWithDetails(tournamentId, 1),
        matchesService.getPoolsWithDetails(tournamentId, 2),
      ]);

      setPhase1Pools(p1);
      setPhase2Pools(p2);
      setPhase2Exists(p2.length > 0);

      if (p1.length > 0) {
        const done = await matchesService.allMatchesFinished(tournamentId, 1);
        setPhase1Done(done);
      }
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur de chargement', position: 'bottom' });
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePhase1 = async () => {
    const n = parseInt(numPools, 10);
    if (isNaN(n) || n < 1 || n > registeredTeamIds.length) return;
    try {
      setLoading(true);
      const pools = await matchesService.generatePools(tournamentId, 1, registeredTeamIds, n);
      for (const pool of pools) {
        await matchesService.generateMatches(pool.id, pool.score_format);
      }
      await loadData();
      Toast.show({ type: 'success', text1: 'Poules Phase 1 générées', position: 'bottom' });
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur lors de la génération', position: 'bottom' });
      setLoading(false);
    }
  };

  const handleGeneratePhase2 = async () => {
    const n = parseInt(numPools, 10);
    if (isNaN(n) || n < 1) return;
    Alert.alert(
      'Générer Phase 2',
      `Créer ${n} poules de reclassement ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Générer',
          onPress: async () => {
            try {
              setLoading(true);
              await matchesService.generatePhase2(tournamentId, n);
              setActivePhase(2);
              await loadData();
              Toast.show({ type: 'success', text1: 'Phase 2 générée !', position: 'bottom' });
            } catch {
              Toast.show({ type: 'error', text1: 'Erreur génération Phase 2', position: 'bottom' });
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleMatchPress = (match: MatchWithTeams) => {
    setSelectedMatch(match);
    setModalVisible(true);
  };

  const handleSaveScore = async (
    matchId: string, teamAId: string, scoreA: number,
    teamBId: string, scoreB: number
  ) => {
    try {
      await matchesService.saveScore(matchId, teamAId, scoreA, teamBId, scoreB);
      await loadData();
      Toast.show({ type: 'success', text1: 'Score enregistré', position: 'bottom' });
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur enregistrement', position: 'bottom' });
    }
  };

  const currentPools = activePhase === 1 ? phase1Pools : phase2Pools;

  if (loading) {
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
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Gestion des matchs</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Onglets Phase 1 / Phase 2 */}
      <View style={styles.tabs}>
        {([1, 2] as const).map((phase) => (
          <TouchableOpacity
            key={phase}
            style={[styles.tab, activePhase === phase && styles.tabActive]}
            onPress={() => setActivePhase(phase)}
          >
            <Text style={[styles.tabText, activePhase === phase && styles.tabTextActive]}>
              Phase {phase}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Aucune poule pour cette phase : afficher le générateur */}
        {currentPools.length === 0 && (
          <View style={styles.generateSection}>
            <Trophy size={40} color={theme.colors.primary} />
            <Text style={styles.generateTitle}>
              {activePhase === 1
                ? `${registeredTeamIds.length} équipes inscrites`
                : 'Générer le reclassement'}
            </Text>

            <View style={styles.numPoolsRow}>
              <Text style={styles.numPoolsLabel}>Nombre de poules :</Text>
              <TextInput
                style={styles.numPoolsInput}
                value={numPools}
                onChangeText={setNumPools}
                keyboardType="number-pad"
                maxLength={2}
              />
            </View>

            <TouchableOpacity
              style={[
                styles.generateBtn,
                activePhase === 2 && !phase1Done && styles.generateBtnDisabled,
              ]}
              onPress={activePhase === 1 ? handleGeneratePhase1 : handleGeneratePhase2}
              disabled={activePhase === 2 && !phase1Done}
            >
              <Plus size={20} color={theme.colors.white} />
              <Text style={styles.generateBtnText}>
                {activePhase === 1 ? 'Générer les poules' : 'Générer Phase 2'}
              </Text>
            </TouchableOpacity>

            {activePhase === 2 && !phase1Done && (
              <Text style={styles.warningText}>
                Tous les matchs Phase 1 doivent être terminés
              </Text>
            )}
          </View>
        )}

        {/* Banner Phase 1 terminée → inviter à générer Phase 2 */}
        {activePhase === 1 && phase1Done && !phase2Exists && currentPools.length > 0 && (
          <TouchableOpacity
            style={styles.phase2Banner}
            onPress={() => setActivePhase(2)}
          >
            <Play size={20} color={theme.colors.white} />
            <Text style={styles.phase2BannerText}>Phase 1 terminée — Générer Phase 2 →</Text>
          </TouchableOpacity>
        )}

        {/* Poules */}
        {currentPools.map((pool) => (
          <PoolSection key={pool.id} pool={pool} onMatchPress={handleMatchPress} />
        ))}

        <View style={{ height: 100 }} />
      </ScrollView>

      <ScoreEntryModal
        visible={modalVisible}
        match={selectedMatch}
        onClose={() => setModalVisible(false)}
        onSave={handleSaveScore}
      />
    </SafeAreaView>
  );
}

function PoolSection({
  pool, onMatchPress,
}: {
  pool: PoolWithDetails;
  onMatchPress: (m: MatchWithTeams) => void;
}) {
  return (
    <View style={styles.poolSection}>
      <Text style={styles.poolTitle}>Poule {pool.pool_name}</Text>

      <Text style={styles.subTitle}>Matchs</Text>
      {pool.matches.map((match) => {
        const teamA = match.match_teams?.find((mt) => mt.side === 'team_a');
        const teamB = match.match_teams?.find((mt) => mt.side === 'team_b');
        const finished = match.status === 'finished';
        return (
          <TouchableOpacity
            key={match.id}
            style={[styles.matchRow, finished && styles.matchRowFinished]}
            onPress={() => onMatchPress(match)}
          >
            <Text style={styles.matchTeam} numberOfLines={1}>
              {(teamA as any)?.teams?.team_name ?? '—'}
            </Text>
            <Text style={styles.matchScore}>
              {finished
                ? `${teamA?.score_set1 ?? 0} – ${teamB?.score_set1 ?? 0}`
                : 'vs'}
            </Text>
            <Text style={[styles.matchTeam, { textAlign: 'right' }]} numberOfLines={1}>
              {(teamB as any)?.teams?.team_name ?? '—'}
            </Text>
          </TouchableOpacity>
        );
      })}

      <Text style={[styles.subTitle, { marginTop: theme.spacing.md }]}>Classement</Text>
      {pool.standings.map((s) => (
        <View key={s.team_id} style={styles.standingRow}>
          <Text style={styles.standingRank}>{s.rank}.</Text>
          <Text style={styles.standingName} numberOfLines={1}>{s.team_name}</Text>
          <Text style={styles.standingStats}>{s.wins}V • {s.points_for} pts</Text>
        </View>
      ))}
    </View>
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
    backgroundColor: theme.colors.white,
  },
  backBtn: { padding: 4, width: 40 },
  headerTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  tab: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  tabActive: {
    borderBottomWidth: 2,
    borderBottomColor: theme.colors.primary,
  },
  tabText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[500],
    fontWeight: theme.fontWeight.medium,
  },
  tabTextActive: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  generateSection: {
    margin: theme.spacing.lg,
    padding: theme.spacing.xl,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    alignItems: 'center',
    gap: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  generateTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    textAlign: 'center',
  },
  numPoolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  numPoolsLabel: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[700],
  },
  numPoolsInput: {
    width: 56,
    height: 44,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
    textAlign: 'center',
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  generateBtnDisabled: { backgroundColor: theme.colors.gray[300] },
  generateBtnText: {
    color: theme.colors.white,
    fontWeight: theme.fontWeight.bold,
    fontSize: theme.fontSize.md,
  },
  warningText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.warning,
    textAlign: 'center',
  },
  phase2Banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.success,
    margin: theme.spacing.lg,
    marginBottom: 0,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
  },
  phase2BannerText: {
    color: theme.colors.white,
    fontWeight: theme.fontWeight.bold,
    fontSize: theme.fontSize.sm,
  },
  poolSection: {
    margin: theme.spacing.lg,
    marginBottom: 0,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  poolTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    marginBottom: theme.spacing.md,
  },
  subTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[600],
    marginBottom: theme.spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    marginBottom: theme.spacing.xs,
  },
  matchRowFinished: { backgroundColor: theme.colors.gray[100] },
  matchTeam: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.gray[800],
  },
  matchScore: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginHorizontal: theme.spacing.sm,
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.xs,
    gap: theme.spacing.sm,
  },
  standingRank: {
    width: 24,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  standingName: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[800],
  },
  standingStats: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },
});
```

- [ ] **Step 2: Vérifier la compilation**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/screens/club/ClubMatchManagementScreen.tsx
git commit -m "feat(club): add ClubMatchManagementScreen"
```

---

### Task 8: TournamentMatchesScreen (vue joueur)

**Files:**
- Create: `src/screens/tournament/TournamentMatchesScreen.tsx`

- [ ] **Step 1: Créer l'écran**

Créer `src/screens/tournament/TournamentMatchesScreen.tsx` :

```tsx
// src/screens/tournament/TournamentMatchesScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowLeft, Trophy } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { matchesService } from '@/services/matches';
import { PoolWithDetails, Standing } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function TournamentMatchesScreen({ route, navigation }: any) {
  const { tournamentId, teamId } = route.params;

  const [phase1Pool, setPhase1Pool] = useState<PoolWithDetails | null>(null);
  const [phase2Pool, setPhase2Pool] = useState<PoolWithDetails | null>(null);
  const [generalStandings, setGeneralStandings] = useState<Standing[]>([]);
  const [phase1Done, setPhase1Done] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  const loadData = async () => {
    try {
      const [p1Pool, done] = await Promise.all([
        matchesService.getTeamPool(tournamentId, teamId, 1),
        matchesService.allMatchesFinished(tournamentId, 1),
      ]);
      setPhase1Pool(p1Pool);
      setPhase1Done(done);

      if (done) {
        const [standings, p2Pool] = await Promise.all([
          matchesService.getGeneralStandings(tournamentId),
          matchesService.getTeamPool(tournamentId, teamId, 2),
        ]);
        setGeneralStandings(standings);
        setPhase2Pool(p2Pool);
      }
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur de chargement', position: 'bottom' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={commonStyles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mes matchs</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
      >
        {/* Phase 1 */}
        {phase1Pool && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Phase 1 — Poule {phase1Pool.pool_name}</Text>

            {phase1Pool.matches
              .filter((m) => m.match_teams?.some((mt) => mt.team_id === teamId))
              .map((match) => {
                const mine = match.match_teams?.find((mt) => mt.team_id === teamId);
                const opponent = match.match_teams?.find((mt) => mt.team_id !== teamId);
                const finished = match.status === 'finished';
                return (
                  <View
                    key={match.id}
                    style={[
                      styles.matchCard,
                      finished && mine?.is_winner && styles.matchWin,
                      finished && mine && !mine.is_winner && styles.matchLoss,
                    ]}
                  >
                    <Text style={styles.matchOpponent}>
                      vs {(opponent as any)?.teams?.team_name ?? '—'}
                    </Text>
                    {finished ? (
                      <Text style={styles.matchResult}>
                        {mine?.score_set1 ?? 0} – {opponent?.score_set1 ?? 0}
                        {'  '}
                        <Text style={{ color: mine?.is_winner ? theme.colors.success : theme.colors.error }}>
                          {mine?.is_winner ? '✓ Victoire' : '✗ Défaite'}
                        </Text>
                      </Text>
                    ) : (
                      <Text style={styles.matchPending}>À jouer</Text>
                    )}
                  </View>
                );
              })}

            <Text style={styles.subTitle}>Classement poule</Text>
            <StandingsList standings={phase1Pool.standings} myTeamId={teamId} />
          </View>
        )}

        {/* Classement général (Phase 1 terminée) */}
        {phase1Done && generalStandings.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Trophy size={18} color={theme.colors.warning} />
              <Text style={styles.sectionTitle}>Classement général</Text>
            </View>
            <StandingsList standings={generalStandings} myTeamId={teamId} />
          </View>
        )}

        {/* Phase 2 */}
        {phase2Pool && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Phase 2 — Poule {phase2Pool.pool_name}</Text>

            {phase2Pool.matches
              .filter((m) => m.match_teams?.some((mt) => mt.team_id === teamId))
              .map((match) => {
                const mine = match.match_teams?.find((mt) => mt.team_id === teamId);
                const opponent = match.match_teams?.find((mt) => mt.team_id !== teamId);
                const finished = match.status === 'finished';
                return (
                  <View
                    key={match.id}
                    style={[
                      styles.matchCard,
                      finished && mine?.is_winner && styles.matchWin,
                      finished && mine && !mine.is_winner && styles.matchLoss,
                    ]}
                  >
                    <Text style={styles.matchOpponent}>
                      vs {(opponent as any)?.teams?.team_name ?? '—'}
                    </Text>
                    {finished ? (
                      <Text style={styles.matchResult}>
                        {mine?.score_set1 ?? 0} – {opponent?.score_set1 ?? 0}
                        {'  '}
                        <Text style={{ color: mine?.is_winner ? theme.colors.success : theme.colors.error }}>
                          {mine?.is_winner ? '✓ Victoire' : '✗ Défaite'}
                        </Text>
                      </Text>
                    ) : (
                      <Text style={styles.matchPending}>À jouer</Text>
                    )}
                  </View>
                );
              })}

            <Text style={styles.subTitle}>Classement poule</Text>
            <StandingsList standings={phase2Pool.standings} myTeamId={teamId} />
          </View>
        )}

        {!phase1Pool && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Les poules n'ont pas encore été générées</Text>
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function StandingsList({ standings, myTeamId }: { standings: Standing[]; myTeamId: string }) {
  return (
    <>
      {standings.map((s) => (
        <View
          key={s.team_id}
          style={[styles.standingRow, s.team_id === myTeamId && styles.standingRowHighlight]}
        >
          <Text style={styles.standingRank}>{s.rank}.</Text>
          <Text style={styles.standingName} numberOfLines={1}>{s.team_name}</Text>
          <Text style={styles.standingStats}>{s.wins}V • {s.points_for} pts</Text>
        </View>
      ))}
    </>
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
    backgroundColor: theme.colors.white,
  },
  backBtn: { padding: 4, width: 40 },
  headerTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  section: {
    margin: theme.spacing.lg,
    marginBottom: 0,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  subTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[600],
    marginBottom: theme.spacing.sm,
    marginTop: theme.spacing.md,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  matchCard: {
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    marginBottom: theme.spacing.xs,
  },
  matchWin: { borderColor: theme.colors.success, backgroundColor: '#f0fdf4' },
  matchLoss: { borderColor: theme.colors.error, backgroundColor: '#fef2f2' },
  matchOpponent: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  matchResult: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[700],
    marginTop: 2,
  },
  matchPending: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginTop: 2,
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.xs,
    gap: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
  },
  standingRowHighlight: { backgroundColor: '#ede9fe' },
  standingRank: {
    width: 24,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  standingName: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[800],
  },
  standingStats: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },
  empty: {
    margin: theme.spacing.lg,
    padding: theme.spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[500],
    textAlign: 'center',
  },
});
```

- [ ] **Step 2: Vérifier la compilation**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/screens/tournament/TournamentMatchesScreen.tsx
git commit -m "feat(player): add TournamentMatchesScreen"
```

---

### Task 9: Boutons d'accès dans les écrans existants

**Files:**
- Modify: `src/screens/club/ClubTournamentDetailScreen.tsx`
- Modify: `src/screens/tournament/TournamentDetailScreen.tsx`

- [ ] **Step 1: Ajouter le bouton dans `ClubTournamentDetailScreen`**

Lire `src/screens/club/ClubTournamentDetailScreen.tsx` pour identifier la ligne de `<View style={{ height: 100 }} />`.

Dans les imports lucide, ajouter `Play` :

```ts
import { ArrowLeft, Calendar, MapPin, Users, DollarSign, CheckCircle, Play } from 'lucide-react-native';
```

Juste avant `<View style={{ height: 100 }} />`, ajouter :

```tsx
<View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.lg }}>
  <TouchableOpacity
    style={styles.matchesBtn}
    onPress={() => navigation.navigate('ClubMatchManagement', { tournamentId })}
  >
    <Play size={20} color={theme.colors.white} />
    <Text style={styles.matchesBtnText}>Gérer les matchs</Text>
  </TouchableOpacity>
</View>
```

Dans `StyleSheet.create({...})`, ajouter :

```ts
matchesBtn: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing.sm,
  backgroundColor: theme.colors.primary,
  borderRadius: theme.borderRadius.md,
  padding: theme.spacing.md,
},
matchesBtnText: {
  color: theme.colors.white,
  fontSize: theme.fontSize.md,
  fontWeight: theme.fontWeight.bold,
},
```

- [ ] **Step 2: Lire `TournamentDetailScreen` pour trouver le point d'insertion**

Lire `src/screens/tournament/TournamentDetailScreen.tsx` pour identifier :
1. Comment l'écran reçoit le `teamId` de l'équipe inscrite de l'utilisateur
2. Où placer le bouton "Voir les matchs" (en dessous du bouton d'inscription existant)

- [ ] **Step 3: Ajouter le bouton dans `TournamentDetailScreen`**

Dans les imports lucide, ajouter `List` :

```ts
import { ..., List } from 'lucide-react-native';
```

Repérer comment `teamId` est disponible dans l'écran (via l'état de registration ou le store). Ajouter le bouton près du bouton d'inscription existant :

```tsx
{/* Bouton visible seulement si l'équipe est inscrite ET que les poules sont générées */}
{userRegistration?.team_id && (
  <TouchableOpacity
    style={styles.matchesBtn}
    onPress={() =>
      navigation.navigate('TournamentMatches', {
        tournamentId: tournament.id,
        teamId: userRegistration.team_id,
      })
    }
  >
    <List size={20} color={theme.colors.primary} />
    <Text style={styles.matchesBtnText}>Voir mes matchs</Text>
  </TouchableOpacity>
)}
```

Adapter le nom de variable (`userRegistration`) selon ce que l'écran utilise réellement pour stocker la registration de l'utilisateur.

Ajouter les styles :

```ts
matchesBtn: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing.sm,
  borderWidth: 1,
  borderColor: theme.colors.primary,
  borderRadius: theme.borderRadius.md,
  padding: theme.spacing.md,
  marginTop: theme.spacing.sm,
  backgroundColor: theme.colors.white,
},
matchesBtnText: {
  color: theme.colors.primary,
  fontSize: theme.fontSize.md,
  fontWeight: theme.fontWeight.bold,
},
```

- [ ] **Step 4: Vérifier la compilation**

```bash
npx tsc --noEmit
```

Expected: aucune erreur.

- [ ] **Step 5: Tester dans l'app**

```bash
npm start
```

Vérifier le flux complet :
1. Club : Détail tournoi → "Gérer les matchs" → écran s'ouvre
2. Club : Générer 3 poules → matchs round-robin créés pour chaque poule
3. Club : Taper un match → modal score → valider → classement mis à jour
4. Club : Corriger un score → classement recalculé immédiatement
5. Club : Tous matchs Phase 1 terminés → banner "Générer Phase 2" → Phase 2 créée
6. Joueur : Détail tournoi → "Voir mes matchs" → écran s'ouvre
7. Joueur : Voir ses matchs Phase 1 avec résultats + classement poule
8. Joueur (Phase 1 terminée) : classement général affiché
9. Joueur (Phase 2 générée) : ses matchs Phase 2 + classement poule Phase 2

- [ ] **Step 6: Commit final**

```bash
git add src/screens/club/ClubTournamentDetailScreen.tsx src/screens/tournament/TournamentDetailScreen.tsx
git commit -m "feat: add match management and viewing buttons to tournament detail screens"
```
