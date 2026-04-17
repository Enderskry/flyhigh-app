# Codes d'Équipe Partageables — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre à un capitaine de générer un code à 6 caractères pour inviter des joueurs, et aux joueurs de rejoindre une équipe via saisie manuelle ou scan QR.

**Architecture:** Ajout de `invite_code` sur `teams`, 3 nouvelles méthodes dans `teamsService`, un nouvel écran `JoinTeamScreen` accessible depuis un 4ème onglet dans `MainTabs`, et mise à jour de `TeamDetailScreen` pour afficher le code + le mix membres.

**Tech Stack:** React Native, Supabase, expo-camera (QR scan), react-native-qrcode-svg (QR display), expo-clipboard, React Native Share API

---

## File Map

| Action | Fichier |
|---|---|
| SQL Supabase | `ALTER TABLE teams ADD COLUMN invite_code` |
| Modify | `src/utils/constants.ts` |
| Modify | `src/types/index.ts` |
| Modify | `src/services/teams.ts` |
| Modify | `src/screens/team/CreateTeamScreen.tsx` |
| Modify | `src/screens/team/TeamDetailScreen.tsx` |
| Create | `src/screens/team/JoinTeamScreen.tsx` |
| Modify | `src/navigation/index.tsx` |

---

### Task 1 : Installer les packages

**Files:** aucun fichier modifié manuellement — Expo gère les configs

- [ ] **Étape 1 : Installer react-native-svg et react-native-qrcode-svg**

```bash
npx expo install react-native-svg
npm install react-native-qrcode-svg
```

- [ ] **Étape 2 : Installer expo-camera et expo-clipboard**

```bash
npx expo install expo-camera expo-clipboard
```

- [ ] **Étape 3 : Vérifier les installations**

```bash
npx tsc --noEmit 2>&1 | head -5
```

Sortie attendue : pas d'erreur liée aux nouveaux packages.

- [ ] **Étape 4 : Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: installer react-native-qrcode-svg, expo-camera, expo-clipboard"
```

---

### Task 2 : Migration SQL Supabase

**Files:** SQL à exécuter dans Supabase Dashboard → SQL Editor

- [ ] **Étape 1 : Ouvrir Supabase Dashboard → SQL Editor et exécuter**

```sql
ALTER TABLE teams ADD COLUMN invite_code VARCHAR(6) UNIQUE;
```

- [ ] **Étape 2 : Vérifier dans Supabase Table Editor**

Aller dans Table Editor → `teams` → vérifier que la colonne `invite_code` apparaît avec type `varchar(6)` et contrainte UNIQUE.

- [ ] **Étape 3 : Pas de commit** — modification DB uniquement.

---

### Task 3 : Mettre à jour les types et constantes

**Files:**
- Modify: `src/types/index.ts`
- Modify: `src/utils/constants.ts`

- [ ] **Étape 1 : Ajouter `invite_code` au type `Team` dans `src/types/index.ts`**

Localiser l'interface `Team` et ajouter le champ :

```ts
export interface Team {
  id: string;
  captain_id: string;
  team_name: string;
  team_level?: TeamLevel;
  avatar_url?: string;
  tournaments_played: number;
  tournaments_won: number;
  tournaments_podium: number;
  invite_code?: string;   // ← ajouter cette ligne
  created_at: string;
  // Relations
  team_members?: TeamMember[];
}
```

- [ ] **Étape 2 : Ajouter `JOIN_TEAM` dans `SCREEN_NAMES` dans `src/utils/constants.ts`**

```ts
export const SCREEN_NAMES = {
  // Auth
  LOGIN: 'Login',
  REGISTER: 'Register',

  // Main Tabs
  HOME: 'Home',
  MY_TOURNAMENTS: 'MyTournaments',
  PROFILE: 'Profile',
  JOIN_TEAM: 'JoinTeam',   // ← ajouter cette ligne

  // Tournaments
  TOURNAMENT_DETAIL: 'TournamentDetail',
  CREATE_TOURNAMENT: 'CreateTournament',

  // Teams
  CREATE_TEAM: 'CreateTeam',
  TEAM_DETAIL: 'TeamDetail',
} as const;
```

- [ ] **Étape 3 : Vérifier TypeScript**

```bash
npx tsc --noEmit 2>&1 | grep -E "types|constants"
```

Sortie attendue : aucune erreur sur ces fichiers.

- [ ] **Étape 4 : Commit**

```bash
git add src/types/index.ts src/utils/constants.ts
git commit -m "feat: ajouter invite_code au type Team et JOIN_TEAM aux SCREEN_NAMES"
```

---

### Task 4 : Ajouter les méthodes dans teamsService

**Files:**
- Modify: `src/services/teams.ts`

- [ ] **Étape 1 : Ajouter la fonction helper `generateRandomCode` en haut du fichier**

Après les imports (ligne 4), ajouter :

```ts
function generateRandomCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from({ length: 6 }, () =>
    chars[Math.floor(Math.random() * chars.length)]
  ).join('');
}
```

- [ ] **Étape 2 : Remplacer la méthode `addMember` (placeholder) par les 3 nouvelles méthodes**

Remplacer le bloc `addMember` (lignes 149-154) par :

```ts
  async generateInviteCode(teamId: string): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const code = generateRandomCode();
      const { error } = await supabase
        .from('teams')
        .update({ invite_code: code })
        .eq('id', teamId);
      if (!error) return code;
      if (!error.message.includes('unique')) throw error;
    }
    throw new Error('Impossible de générer un code unique');
  },

  async joinTeamByCode(code: string): Promise<{ team: Team; alreadyMember: boolean }> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non connecté');

    const { data: team, error: teamError } = await supabase
      .from('teams')
      .select('*')
      .ilike('invite_code', code.trim())
      .single();

    if (teamError || !team) throw new Error('Code invalide ou équipe introuvable');

    const { data: existing } = await supabase
      .from('team_members')
      .select('id')
      .eq('team_id', team.id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) return { team, alreadyMember: true };

    const { error: insertError } = await supabase
      .from('team_members')
      .insert({ team_id: team.id, user_id: user.id, role: 'player', is_active: true });

    if (insertError) throw insertError;
    return { team, alreadyMember: false };
  },

  async getTeamWithMembers(teamId: string): Promise<{
    players: any[];
    members: TeamMember[];
  }> {
    const [playersResult, membersResult] = await Promise.all([
      supabase.from('team_players').select('*').eq('team_id', teamId),
      supabase
        .from('team_members')
        .select('*, profiles(first_name, last_name, avatar_url)')
        .eq('team_id', teamId)
        .eq('is_active', true),
    ]);
    return {
      players: playersResult.data ?? [],
      members: membersResult.data ?? [],
    };
  },
```

- [ ] **Étape 3 : Vérifier TypeScript**

```bash
npx tsc --noEmit 2>&1 | grep "teams.ts"
```

Sortie attendue : aucune erreur.

- [ ] **Étape 4 : Commit**

```bash
git add src/services/teams.ts
git commit -m "feat: generateInviteCode, joinTeamByCode, getTeamWithMembers dans teamsService"
```

---

### Task 5 : Auto-générer le code à la création d'équipe

**Files:**
- Modify: `src/screens/team/CreateTeamScreen.tsx`

- [ ] **Étape 1 : Localiser `handleCreateTeam` dans `src/screens/team/CreateTeamScreen.tsx`**

Après la ligne `addTeam(team);` (ligne ~89), ajouter l'appel à `generateInviteCode` :

```ts
      const team = await teamsService.createTeam({
        team_name: teamName,
        team_level: teamLevel,
        members: validMembers,
      });

      addTeam(team);

      // Générer le code d'invitation automatiquement
      await teamsService.generateInviteCode(team.id);
```

- [ ] **Étape 2 : Vérifier TypeScript**

```bash
npx tsc --noEmit 2>&1 | grep "CreateTeamScreen"
```

Sortie attendue : aucune erreur.

- [ ] **Étape 3 : Commit**

```bash
git add src/screens/team/CreateTeamScreen.tsx
git commit -m "feat: auto-générer invite_code à la création d'équipe"
```

---

### Task 6 : Mettre à jour TeamDetailScreen

**Files:**
- Modify: `src/screens/team/TeamDetailScreen.tsx`

- [ ] **Étape 1 : Ajouter les imports nécessaires**

En haut du fichier, ajouter après les imports existants :

```ts
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';
import { teamsService } from '@/services/teams';
```

- [ ] **Étape 2 : Ajouter les states `currentUserId`, `inviteCode`, `appMembers`**

Dans le composant, après `const [matches, setMatches] = useState<any[]>([]);` :

```ts
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [appMembers, setAppMembers] = useState<any[]>([]);
```

- [ ] **Étape 3 : Charger les nouvelles données dans `loadTeamDetails`**

Remplacer le bloc `// 1. Charger l'équipe` par :

```ts
      // 1. Charger l'équipe + user courant + membres app
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setCurrentUserId(user.id);

      const { data: teamData, error: teamError } = await supabase
        .from('teams')
        .select('*')
        .eq('id', teamId)
        .single();

      if (teamError) throw teamError;
      setTeam(teamData);
      if (teamData.invite_code) setInviteCode(teamData.invite_code);

      const { members } = await teamsService.getTeamWithMembers(teamId);
      setAppMembers(members);
```

- [ ] **Étape 4 : Ajouter les handlers de partage/copie**

Après la fonction `getLevelColor`, ajouter :

```ts
  const handleCopyCode = async () => {
    if (!inviteCode) return;
    await Clipboard.setStringAsync(inviteCode);
    Toast.show({ type: 'success', text1: 'Code copié !', position: 'bottom' });
  };

  const handleShareCode = async () => {
    if (!inviteCode) return;
    await Share.share({
      message: `Rejoins mon équipe "${team?.team_name}" sur FlyHigh avec le code : ${inviteCode}`,
    });
  };

  const handleGenerateCode = async () => {
    if (!team) return;
    try {
      const code = await teamsService.generateInviteCode(team.id);
      setInviteCode(code);
      Toast.show({ type: 'success', text1: 'Code généré !', position: 'bottom' });
    } catch {
      Toast.show({ type: 'error', text1: 'Erreur lors de la génération', position: 'bottom' });
    }
  };
```

- [ ] **Étape 5 : Ajouter le bloc "Code équipe" dans le JSX**

Dans le `<ScrollView>`, après le bloc `{/* Tournoi */}` (section `{tournament && ...}`), ajouter :

```tsx
        {/* Code équipe — visible uniquement pour le capitaine */}
        {currentUserId && team && currentUserId === team.captain_id && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>🔑 Code équipe</Text>
            {inviteCode ? (
              <View style={styles.codeCard}>
                <View style={styles.qrContainer}>
                  <QRCode value={inviteCode} size={160} />
                </View>
                <Text style={styles.codeText}>{inviteCode}</Text>
                <View style={styles.codeActions}>
                  <TouchableOpacity style={styles.codeBtn} onPress={handleCopyCode}>
                    <Text style={styles.codeBtnText}>📋 Copier</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.codeBtn, styles.codeBtnPrimary]} onPress={handleShareCode}>
                    <Text style={[styles.codeBtnText, styles.codeBtnPrimaryText]}>🔗 Partager</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity style={styles.generateBtn} onPress={handleGenerateCode}>
                <Text style={styles.generateBtnText}>Générer un code d'invitation</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
```

- [ ] **Étape 6 : Mettre à jour la section "Joueurs" pour afficher le mix membres**

Remplacer le bloc `{/* Membres */}` entier par :

```tsx
        {/* Membres */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            👥 Joueurs ({members.length + appMembers.length})
          </Text>
          {(members.length > 0 || appMembers.length > 0) ? (
            <View style={styles.membersCard}>
              {/* Membres avec compte app */}
              {appMembers.map((member: any) => (
                <View key={`app-${member.id}`} style={styles.memberItem}>
                  <View style={[styles.memberAvatar, { backgroundColor: theme.colors.primary + '20' }]}>
                    <Text style={styles.memberAvatarText}>
                      {member.profiles?.first_name?.charAt(0)?.toUpperCase() ?? '?'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>
                      {member.profiles?.first_name} {member.profiles?.last_name}
                    </Text>
                    <Text style={styles.memberSub}>Membre app</Text>
                  </View>
                </View>
              ))}
              {/* Joueurs noms texte */}
              {members.map((member, index) => (
                <View key={`player-${member.id}`} style={styles.memberItem}>
                  <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>{index + appMembers.length + 1}</Text>
                  </View>
                  <Text style={styles.memberName}>{member.player_name}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Aucun joueur enregistré</Text>
            </View>
          )}
        </View>
```

- [ ] **Étape 7 : Ajouter les styles**

Dans `StyleSheet.create({...})`, après `errorText:` :

```ts
  codeCard: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    padding: theme.spacing.lg,
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  qrContainer: {
    padding: theme.spacing.md,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[100],
  },
  codeText: {
    fontSize: 28,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    letterSpacing: 6,
  },
  codeActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    width: '100%',
  },
  codeBtn: {
    flex: 1,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[300],
    alignItems: 'center',
  },
  codeBtnPrimary: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  codeBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  codeBtnPrimaryText: {
    color: theme.colors.white,
  },
  generateBtn: {
    backgroundColor: theme.colors.primary + '15',
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.primary + '30',
  },
  generateBtnText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  memberSub: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semibold,
  },
```

- [ ] **Étape 8 : Ajouter l'import Toast**

En haut du fichier, ajouter :

```ts
import Toast from 'react-native-toast-message';
```

- [ ] **Étape 9 : Vérifier TypeScript**

```bash
npx tsc --noEmit 2>&1 | grep "TeamDetailScreen"
```

Sortie attendue : aucune erreur.

- [ ] **Étape 10 : Commit**

```bash
git add src/screens/team/TeamDetailScreen.tsx
git commit -m "feat: section code équipe + QR + mix membres dans TeamDetailScreen"
```

---

### Task 7 : Créer JoinTeamScreen

**Files:**
- Create: `src/screens/team/JoinTeamScreen.tsx`

- [ ] **Étape 1 : Créer le fichier `src/screens/team/JoinTeamScreen.tsx`**

```tsx
// src/screens/team/JoinTeamScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ArrowLeft, QrCode, X } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { teamsService } from '@/services/teams';
import { Team } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function JoinTeamScreen({ navigation }: any) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [preview, setPreview] = useState<Team | null>(null);
  const [alreadyMember, setAlreadyMember] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();

  const handleValidateCode = async (rawCode: string) => {
    const trimmed = rawCode.trim().toUpperCase();
    if (trimmed.length !== 6) {
      Toast.show({ type: 'error', text1: 'Le code doit contenir 6 caractères', position: 'bottom' });
      return;
    }
    setLoading(true);
    try {
      const { team, alreadyMember: isMember } = await teamsService.joinTeamByCode(trimmed);
      setPreview(team);
      setAlreadyMember(isMember);
    } catch (e: any) {
      Toast.show({ type: 'error', text1: e.message || 'Code invalide', position: 'bottom' });
    } finally {
      setLoading(false);
    }
  };

  const handleScanQR = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Toast.show({ type: 'error', text1: 'Permission caméra refusée', position: 'bottom' });
        return;
      }
    }
    setScanning(true);
  };

  const handleBarCodeScanned = ({ data }: { data: string }) => {
    setScanning(false);
    setCode(data.toUpperCase());
    handleValidateCode(data);
  };

  const handleConfirmJoin = () => {
    if (!preview) return;
    if (alreadyMember) {
      navigation.navigate('TeamDetail', { teamId: preview.id });
      return;
    }
    Toast.show({ type: 'success', text1: `Bienvenue dans "${preview.team_name}" ! 🎉`, position: 'bottom' });
    navigation.navigate('TeamDetail', { teamId: preview.id });
  };

  const getLevelLabel = (level?: string) => {
    switch (level) {
      case 'beginner': return 'Débutant';
      case 'intermediate': return 'Intermédiaire';
      case 'advanced': return 'Avancé';
      default: return '';
    }
  };

  if (scanning) {
    return (
      <View style={styles.scanContainer}>
        <CameraView
          style={StyleSheet.absoluteFillObject}
          facing="back"
          onBarcodeScanned={handleBarCodeScanned}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        />
        <View style={styles.scanOverlay}>
          <View style={styles.scanFrame} />
          <Text style={styles.scanHint}>Placez le QR code dans le cadre</Text>
        </View>
        <TouchableOpacity style={styles.scanCloseBtn} onPress={() => setScanning(false)}>
          <X size={28} color="#fff" />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={commonStyles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Rejoindre une équipe</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.content}>
          <Text style={styles.subtitle}>Entre le code reçu de ton capitaine</Text>

          <TextInput
            style={styles.codeInput}
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase())}
            placeholder="EX: VB2K4X"
            placeholderTextColor={theme.colors.gray[400]}
            maxLength={6}
            autoCapitalize="characters"
            autoCorrect={false}
          />

          <TouchableOpacity
            style={[styles.primaryBtn, (!code.trim() || loading) && styles.btnDisabled]}
            onPress={() => handleValidateCode(code)}
            disabled={!code.trim() || loading}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.primaryBtnText}>Valider le code</Text>
            }
          </TouchableOpacity>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>ou</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity style={styles.scanBtn} onPress={handleScanQR}>
            <QrCode size={20} color={theme.colors.primary} />
            <Text style={styles.scanBtnText}>Scanner un QR code</Text>
          </TouchableOpacity>

          {/* Aperçu équipe */}
          {preview && (
            <View style={styles.previewCard}>
              <Text style={styles.previewName}>{preview.team_name}</Text>
              {preview.team_level && (
                <Text style={styles.previewLevel}>{getLevelLabel(preview.team_level)}</Text>
              )}
              {alreadyMember && (
                <Text style={styles.alreadyMemberText}>✓ Vous êtes déjà dans cette équipe</Text>
              )}
              <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmJoin}>
                <Text style={styles.confirmBtnText}>
                  {alreadyMember ? 'Voir l\'équipe' : 'Rejoindre l\'équipe'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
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
  content: {
    flex: 1,
    padding: theme.spacing.lg,
    alignItems: 'center',
    paddingTop: theme.spacing.xl,
  },
  subtitle: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[600],
    marginBottom: theme.spacing.xl,
    textAlign: 'center',
  },
  codeInput: {
    width: '100%',
    backgroundColor: theme.colors.white,
    borderWidth: 2,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    fontSize: 28,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    textAlign: 'center',
    letterSpacing: 8,
    marginBottom: theme.spacing.md,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  btnDisabled: { opacity: 0.5 },
  primaryBtnText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: theme.colors.gray[200] },
  dividerText: { fontSize: theme.fontSize.sm, color: theme.colors.gray[400] },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.xl,
    marginBottom: theme.spacing.xl,
  },
  scanBtnText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  previewCard: {
    width: '100%',
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    padding: theme.spacing.lg,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  previewName: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  previewLevel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
  },
  alreadyMemberText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.success,
    fontWeight: theme.fontWeight.semibold,
  },
  confirmBtn: {
    width: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    marginTop: theme.spacing.sm,
  },
  confirmBtnText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },

  // Scanner
  scanContainer: { flex: 1, backgroundColor: '#000' },
  scanOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanFrame: {
    width: 240,
    height: 240,
    borderWidth: 3,
    borderColor: '#fff',
    borderRadius: theme.borderRadius.lg,
    backgroundColor: 'transparent',
  },
  scanHint: {
    color: '#fff',
    fontSize: theme.fontSize.md,
    marginTop: theme.spacing.lg,
    textAlign: 'center',
  },
  scanCloseBtn: {
    position: 'absolute',
    top: 60,
    right: 20,
    padding: theme.spacing.sm,
  },
});
```

- [ ] **Étape 2 : Vérifier TypeScript**

```bash
npx tsc --noEmit 2>&1 | grep "JoinTeamScreen"
```

Sortie attendue : aucune erreur.

- [ ] **Étape 3 : Commit**

```bash
git add src/screens/team/JoinTeamScreen.tsx
git commit -m "feat: créer JoinTeamScreen avec saisie manuelle et scan QR"
```

---

### Task 8 : Mettre à jour la navigation

**Files:**
- Modify: `src/navigation/index.tsx`

- [ ] **Étape 1 : Ajouter l'import de `JoinTeamScreen` et `QrCode`**

En haut de `src/navigation/index.tsx`, après les imports existants :

```ts
import JoinTeamScreen from '@/screens/team/JoinTeamScreen';
```

Dans les imports lucide (même ligne que `Home`, `Trophy`, `User`) :

```ts
import { Home, Trophy, User, QrCode } from 'lucide-react-native';
```

- [ ] **Étape 2 : Ajouter le 4ème onglet dans `MainTabs`**

Après le tab `MY_TOURNAMENTS` et avant le tab `PROFILE` dans `MainTabs` :

```tsx
      <Tab.Screen
        name={SCREEN_NAMES.JOIN_TEAM}
        component={JoinTeamScreen}
        options={{
          tabBarIcon: ({ color, size }) => <QrCode color={color} size={size} />,
        }}
      />
```

- [ ] **Étape 3 : Vérifier TypeScript**

```bash
npx tsc --noEmit 2>&1 | grep "navigation"
```

Sortie attendue : aucune erreur.

- [ ] **Étape 4 : Commit final**

```bash
git add src/navigation/index.tsx
git commit -m "feat: ajouter onglet Rejoindre (QR) dans la navigation joueur"
```
