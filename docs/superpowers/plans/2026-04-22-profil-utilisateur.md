# Profil Utilisateur — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enrichir le ProfileScreen avec avatar modifiable, édition du profil (prénom/nom/niveau), statistiques réelles depuis Supabase, et historique des tournois.

**Architecture:** Deux écrans (ProfileScreen refonte + EditProfileScreen nouveau) reliés par une navigation push dans le stack existant. Un nouveau `profileService` centralise tous les appels Supabase liés au profil. Les stats sont agrégées depuis `team_members` → `teams`.

**Tech Stack:** Expo/React Native, Supabase JS SDK, expo-image-picker, base64-arraybuffer, TypeScript, lucide-react-native, react-native-toast-message.

---

## Fichiers touchés

| Fichier | Action |
|---------|--------|
| `src/types/index.ts` | Modifier — ajouter `SkillLevel`, `PlayerStats`, `TournamentHistoryEntry` |
| `src/utils/constants.ts` | Modifier — ajouter `EDIT_PROFILE` dans `SCREEN_NAMES` |
| `src/services/profileService.ts` | Créer |
| `src/navigation/index.tsx` | Modifier — ajouter `EditProfileScreen` dans le stack |
| `src/screens/profile/EditProfileScreen.tsx` | Créer |
| `src/screens/profile/ProfileScreen.tsx` | Modifier — refonte complète |

---

## Task 1 — Migration Supabase (action manuelle)

> Cette tâche est manuelle dans le dashboard Supabase. Pas de commit.

- [ ] **Étape 1 : Ajouter la colonne `skill_level` sur la table `profiles`**

Dans le dashboard Supabase → SQL Editor, exécuter :

```sql
ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS skill_level TEXT
CHECK (skill_level IN ('beginner', 'intermediate', 'advanced', 'expert'));
```

- [ ] **Étape 2 : Créer le bucket Storage `avatars`**

Dans le dashboard Supabase → Storage → New Bucket :
- Name : `avatars`
- Public bucket : ✅ (coché)

Puis dans Policies → New Policy → For full customization :

```sql
-- Lecture publique
CREATE POLICY "Public read avatars"
ON storage.objects FOR SELECT
USING (bucket_id = 'avatars');

-- Upload uniquement pour l'utilisateur authentifié
CREATE POLICY "Users upload own avatar"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Update/delete uniquement pour l'utilisateur authentifié
CREATE POLICY "Users update own avatar"
ON storage.objects FOR UPDATE
USING (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);
```

---

## Task 2 — Types TypeScript + constante de navigation

**Fichiers :**
- Modifier : `src/types/index.ts`
- Modifier : `src/utils/constants.ts`

- [ ] **Étape 1 : Ajouter les nouveaux types dans `src/types/index.ts`**

Ajouter à la fin du fichier (après `CreateRegistrationData`) :

```typescript
// ─── Profil utilisateur enrichi ───────────────────────────────────────────────
export type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export interface PlayerStats {
  tournamentsPlayed: number;
  victories: number;
  podiums: number;
}

export interface TournamentHistoryEntry {
  registrationId: string;
  tournamentId: string;
  tournamentName: string;
  tournamentDate: string;
  teamName: string;
}
```

Et modifier l'interface `Profile` (lignes 13–23) pour ajouter `skill_level` :

```typescript
export interface Profile {
  id: string;
  email: string;
  user_type: UserType;
  first_name?: string;
  last_name?: string;
  phone?: string;
  avatar_url?: string;
  skill_level?: SkillLevel;
  created_at: string;
  updated_at: string;
}
```

- [ ] **Étape 2 : Ajouter `EDIT_PROFILE` dans `src/utils/constants.ts`**

Dans `SCREEN_NAMES` (ligne 41), ajouter après `TEAM_DETAIL` :

```typescript
  EDIT_PROFILE: 'EditProfile',
```

- [ ] **Étape 3 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Attendu : aucune erreur.

- [ ] **Étape 4 : Commit**

```bash
git add src/types/index.ts src/utils/constants.ts
git commit -m "feat: types SkillLevel/PlayerStats/TournamentHistoryEntry + constante EditProfile"
```

---

## Task 3 — Installer les packages nécessaires

**Packages :** `expo-image-picker`, `base64-arraybuffer`

- [ ] **Étape 1 : Installer expo-image-picker**

```bash
npx expo install expo-image-picker
```

- [ ] **Étape 2 : Installer base64-arraybuffer**

```bash
npm install base64-arraybuffer
```

- [ ] **Étape 3 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Attendu : aucune erreur.

- [ ] **Étape 4 : Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: installer expo-image-picker et base64-arraybuffer pour l'avatar"
```

---

## Task 4 — profileService

**Fichiers :**
- Créer : `src/services/profileService.ts`

- [ ] **Étape 1 : Créer `src/services/profileService.ts`**

```typescript
// src/services/profileService.ts
import * as ImagePicker from 'expo-image-picker';
import { decode } from 'base64-arraybuffer';
import { supabase } from './supabase';
import type { PlayerStats, SkillLevel, TournamentHistoryEntry } from '@/types';

export const profileService = {
  async updateProfile(userId: string, data: {
    first_name: string;
    last_name: string;
    skill_level?: SkillLevel;
  }): Promise<void> {
    const { error } = await supabase
      .from('profiles')
      .update(data)
      .eq('id', userId);
    if (error) throw error;
  },

  async uploadAvatar(userId: string): Promise<string | null> {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return null;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });

    if (result.canceled || !result.assets[0]?.base64) return null;

    const base64 = result.assets[0].base64;
    const filePath = `${userId}/${userId}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, decode(base64), {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ avatar_url: data.publicUrl })
      .eq('id', userId);

    if (updateError) throw updateError;

    return data.publicUrl;
  },

  async getPlayerStats(userId: string): Promise<PlayerStats> {
    const { data: memberships, error } = await supabase
      .from('team_members')
      .select('teams(tournaments_played, tournaments_won, tournaments_podium)')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (error) throw error;

    return (memberships ?? []).reduce<PlayerStats>(
      (acc, m) => {
        const team = m.teams as any;
        return {
          tournamentsPlayed: acc.tournamentsPlayed + (team?.tournaments_played ?? 0),
          victories: acc.victories + (team?.tournaments_won ?? 0),
          podiums: acc.podiums + (team?.tournaments_podium ?? 0),
        };
      },
      { tournamentsPlayed: 0, victories: 0, podiums: 0 }
    );
  },

  async getTournamentHistory(userId: string): Promise<TournamentHistoryEntry[]> {
    const { data: memberships, error: memberError } = await supabase
      .from('team_members')
      .select('team_id, teams(team_name)')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (memberError) throw memberError;
    if (!memberships || memberships.length === 0) return [];

    const teamIds = memberships.map(m => m.team_id);

    const { data: registrations, error: regError } = await supabase
      .from('registrations')
      .select('id, tournament_id, team_id, tournaments(title, tournament_date), teams(team_name)')
      .in('team_id', teamIds)
      .eq('is_confirmed', true)
      .order('registered_at', { ascending: false })
      .limit(5);

    if (regError) throw regError;

    return (registrations ?? []).map(r => {
      const tournament = r.tournaments as any;
      const team = r.teams as any;
      return {
        registrationId: r.id,
        tournamentId: r.tournament_id,
        tournamentName: tournament?.title ?? 'Tournoi',
        tournamentDate: tournament?.tournament_date ?? '',
        teamName: team?.team_name ?? '',
      };
    });
  },
};
```

- [ ] **Étape 2 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Attendu : aucune erreur.

- [ ] **Étape 3 : Commit**

```bash
git add src/services/profileService.ts
git commit -m "feat: profileService — updateProfile, uploadAvatar, getPlayerStats, getTournamentHistory"
```

---

## Task 5 — Navigation : ajouter EditProfileScreen

**Fichiers :**
- Modifier : `src/navigation/index.tsx`

- [ ] **Étape 1 : Importer EditProfileScreen dans `src/navigation/index.tsx`**

Après la ligne 29 (`import TournamentMatchesScreen ...`), ajouter :

```typescript
import EditProfileScreen from '@/screens/profile/EditProfileScreen';
```

- [ ] **Étape 2 : Étendre RootStackParamList**

Remplacer le `RootStackParamList` actuel (lignes 35–38) par :

```typescript
export type RootStackParamList = {
  ClubMatchManagement: { tournamentId: string };
  TournamentMatches: { tournamentId: string; teamId: string };
  EditProfile: undefined;
};
```

- [ ] **Étape 3 : Ajouter le Stack.Screen dans AppNavigation**

Après la ligne `<Stack.Screen name="TournamentMatches" ...` (ligne 159), ajouter :

```typescript
            <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ headerShown: false, presentation: 'card' }} />
```

- [ ] **Étape 4 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Attendu : aucune erreur (EditProfileScreen n'existe pas encore → attendre Task 6 si erreur d'import).

- [ ] **Étape 5 : Commit**

```bash
git add src/navigation/index.tsx
git commit -m "feat: navigation — ajouter EditProfile dans le stack"
```

---

## Task 6 — EditProfileScreen

**Fichiers :**
- Créer : `src/screens/profile/EditProfileScreen.tsx`

- [ ] **Étape 1 : Créer `src/screens/profile/EditProfileScreen.tsx`**

```typescript
// src/screens/profile/EditProfileScreen.tsx
import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ActivityIndicator, ScrollView, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Camera } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { supabase } from '@/services/supabase';
import { profileService } from '@/services/profileService';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import type { SkillLevel } from '@/types';

const SKILL_LEVELS: { value: SkillLevel; label: string }[] = [
  { value: 'beginner', label: 'Débutant' },
  { value: 'intermediate', label: 'Interméd.' },
  { value: 'advanced', label: 'Avancé' },
  { value: 'expert', label: 'Expert' },
];

export default function EditProfileScreen({ navigation }: any) {
  const [userId, setUserId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel | undefined>(undefined);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [userType, setUserType] = useState<string>('player');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [initialData, setInitialData] = useState({ firstName: '', lastName: '', skillLevel: undefined as SkillLevel | undefined });

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const { data: profile } = await supabase
        .from('profiles')
        .select('first_name, last_name, skill_level, avatar_url, user_type')
        .eq('id', user.id)
        .single();

      if (profile) {
        setFirstName(profile.first_name ?? '');
        setLastName(profile.last_name ?? '');
        setSkillLevel(profile.skill_level ?? undefined);
        setAvatarUrl(profile.avatar_url ?? undefined);
        setUserType(profile.user_type ?? 'player');
        setInitialData({
          firstName: profile.first_name ?? '',
          lastName: profile.last_name ?? '',
          skillLevel: profile.skill_level ?? undefined,
        });
      }
    } catch (error: any) {
      Toast.show({ type: 'error', text1: 'Erreur de chargement', text2: error.message });
    } finally {
      setLoading(false);
    }
  };

  const hasChanges =
    firstName !== initialData.firstName ||
    lastName !== initialData.lastName ||
    skillLevel !== initialData.skillLevel;

  const handleSave = async () => {
    if (!userId || !firstName.trim() || !lastName.trim()) {
      Toast.show({ type: 'error', text1: 'Champs requis', text2: 'Prénom et nom sont obligatoires.' });
      return;
    }
    setSaving(true);
    try {
      await profileService.updateProfile(userId, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        skill_level: skillLevel,
      });
      Toast.show({ type: 'success', text1: 'Profil mis à jour' });
      navigation.goBack();
    } catch (error: any) {
      Toast.show({ type: 'error', text1: 'Erreur', text2: error.message });
    } finally {
      setSaving(false);
    }
  };

  const handlePickAvatar = async () => {
    if (!userId) return;
    setUploadingAvatar(true);
    try {
      const url = await profileService.uploadAvatar(userId);
      if (url) {
        setAvatarUrl(url);
        Toast.show({ type: 'success', text1: 'Photo mise à jour' });
      }
    } catch (error: any) {
      Toast.show({ type: 'error', text1: 'Erreur upload', text2: error.message });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const getInitials = () => {
    const f = firstName.trim()[0] ?? '';
    const l = lastName.trim()[0] ?? '';
    return (f + l).toUpperCase() || '?';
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
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Modifier le profil</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {/* Avatar */}
        <View style={styles.avatarContainer}>
          <TouchableOpacity style={styles.avatarWrapper} onPress={handlePickAvatar} disabled={uploadingAvatar}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarInitials}>
                <Text style={styles.initialsText}>{getInitials()}</Text>
              </View>
            )}
            <View style={styles.cameraOverlay}>
              {uploadingAvatar
                ? <ActivityIndicator size="small" color={theme.colors.white} />
                : <Camera size={14} color={theme.colors.white} />
              }
            </View>
          </TouchableOpacity>
          <Text style={styles.changePhotoLabel}>Changer la photo</Text>
        </View>

        {/* Formulaire */}
        <View style={styles.formSection}>
          <Text style={styles.fieldLabel}>PRÉNOM</Text>
          <TextInput
            style={styles.input}
            value={firstName}
            onChangeText={setFirstName}
            placeholder="Ton prénom"
            placeholderTextColor={theme.colors.gray[400]}
          />

          <Text style={styles.fieldLabel}>NOM</Text>
          <TextInput
            style={styles.input}
            value={lastName}
            onChangeText={setLastName}
            placeholder="Ton nom"
            placeholderTextColor={theme.colors.gray[400]}
          />
        </View>

        {/* Niveau (joueurs uniquement) */}
        {userType === 'player' && (
          <View style={styles.formSection}>
            <Text style={styles.fieldLabel}>NIVEAU DE JEU</Text>
            <View style={styles.levelRow}>
              {SKILL_LEVELS.map(({ value, label }) => (
                <TouchableOpacity
                  key={value}
                  style={[styles.levelButton, skillLevel === value && styles.levelButtonActive]}
                  onPress={() => setSkillLevel(prev => prev === value ? undefined : value)}
                >
                  <Text style={[styles.levelButtonText, skillLevel === value && styles.levelButtonTextActive]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bouton enregistrer fixe */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.saveButton, (!hasChanges || saving) && styles.saveButtonDisabled]}
          onPress={handleSave}
          disabled={!hasChanges || saving}
        >
          {saving
            ? <ActivityIndicator size="small" color={theme.colors.white} />
            : <Text style={styles.saveButtonText}>Enregistrer les modifications</Text>
          }
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
  },
  headerTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  scroll: { flex: 1 },
  scrollContent: { padding: theme.spacing.lg, paddingBottom: 100 },
  avatarContainer: {
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: theme.spacing.sm,
  },
  avatarImage: {
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  avatarInitials: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  initialsText: {
    fontSize: 36,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
  cameraOverlay: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.gray[700],
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.white,
  },
  changePhotoLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semibold,
  },
  formSection: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    ...commonStyles.shadowSm,
  },
  fieldLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[500],
    letterSpacing: 0.8,
    marginBottom: theme.spacing.xs,
    marginTop: theme.spacing.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  levelRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    marginTop: theme.spacing.xs,
  },
  levelButton: {
    flex: 1,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    alignItems: 'center',
  },
  levelButtonActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary + '15',
  },
  levelButtonText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.gray[600],
    fontWeight: theme.fontWeight.medium,
  },
  levelButtonTextActive: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  footer: {
    padding: theme.spacing.lg,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  saveButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    backgroundColor: theme.colors.gray[300],
  },
  saveButtonText: {
    color: theme.colors.white,
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
  },
});
```

- [ ] **Étape 2 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Attendu : aucune erreur.

- [ ] **Étape 3 : Commit**

```bash
git add src/screens/profile/EditProfileScreen.tsx
git commit -m "feat: EditProfileScreen — avatar, prénom/nom, niveau de jeu"
```

---

## Task 7 — ProfileScreen refonte

**Fichiers :**
- Modifier : `src/screens/profile/ProfileScreen.tsx`

- [ ] **Étape 1 : Remplacer entièrement `src/screens/profile/ProfileScreen.tsx`**

```typescript
// src/screens/profile/ProfileScreen.tsx
import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Alert, ActivityIndicator, ScrollView, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { LogOut, Edit2, ChevronRight, Trophy } from 'lucide-react-native';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { authService } from '@/services/auth';
import { profileService } from '@/services/profileService';
import { supabase } from '@/services/supabase';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import { SCREEN_NAMES } from '@/utils/constants';
import type { Profile, PlayerStats, TournamentHistoryEntry } from '@/types';

const SKILL_LEVEL_LABELS: Record<string, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Avancé',
  expert: 'Expert',
};

function getInitials(firstName?: string, lastName?: string): string {
  const f = firstName?.trim()[0] ?? '';
  const l = lastName?.trim()[0] ?? '';
  return (f + l).toUpperCase() || '?';
}

export default function ProfileScreen({ navigation }: any) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<PlayerStats>({ tournamentsPlayed: 0, victories: 0, podiums: 0 });
  const [history, setHistory] = useState<TournamentHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [profileData, statsData, historyData] = await Promise.all([
        authService.getProfile(user.id),
        profileService.getPlayerStats(user.id),
        profileService.getTournamentHistory(user.id),
      ]);

      setProfile(profileData);
      if (profileData?.user_type === 'player') {
        setStats(statsData);
        setHistory(historyData);
      }
    } catch (error: any) {
      console.error('Erreur chargement profil:', error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(loadAll);

  const handleLogout = async () => {
    try {
      await authService.signOut();
    } catch (error: any) {
      Alert.alert('Erreur', error.message);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  const isPlayer = profile?.user_type === 'player';

  return (
    <SafeAreaView style={commonStyles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Avatar + nom */}
        <View style={styles.heroSection}>
          {profile?.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarInitials}>
              <Text style={styles.initialsText}>
                {getInitials(profile?.first_name, profile?.last_name)}
              </Text>
            </View>
          )}

          <Text style={styles.name}>
            {profile?.first_name} {profile?.last_name}
          </Text>

          <View style={styles.badgeRow}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {profile?.user_type === 'player' ? '👤 Joueur' : '🏢 Club'}
              </Text>
            </View>
            {profile?.skill_level && (
              <View style={[styles.badge, styles.badgeLevel]}>
                <Text style={[styles.badgeText, styles.badgeLevelText]}>
                  {SKILL_LEVEL_LABELS[profile.skill_level]}
                </Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={styles.editButton}
            onPress={() => navigation.navigate(SCREEN_NAMES.EDIT_PROFILE)}
          >
            <Edit2 size={16} color={theme.colors.primary} />
            <Text style={styles.editButtonText}>Modifier le profil</Text>
          </TouchableOpacity>
        </View>

        {/* Stats joueur */}
        {isPlayer && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Statistiques</Text>
            <View style={styles.statsGrid}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.tournamentsPlayed}</Text>
                <Text style={styles.statLabel}>Tournois</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.victories}</Text>
                <Text style={styles.statLabel}>Victoires</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.podiums}</Text>
                <Text style={styles.statLabel}>Podiums</Text>
              </View>
            </View>
          </View>
        )}

        {/* Historique tournois joueur */}
        {isPlayer && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Historique des tournois</Text>
            {history.length === 0 ? (
              <View style={styles.emptyHistory}>
                <Trophy size={32} color={theme.colors.gray[300]} />
                <Text style={styles.emptyHistoryText}>Aucun tournoi pour l'instant</Text>
              </View>
            ) : (
              history.map(entry => (
                <TouchableOpacity
                  key={entry.registrationId}
                  style={styles.historyItem}
                  onPress={() => navigation.navigate('TournamentDetail', { tournamentId: entry.tournamentId })}
                >
                  <View style={styles.historyInfo}>
                    <Text style={styles.historyName} numberOfLines={1}>{entry.tournamentName}</Text>
                    <Text style={styles.historyMeta}>
                      {entry.teamName} • {format(new Date(entry.tournamentDate), 'd MMM yyyy', { locale: fr })}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={theme.colors.gray[400]} />
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {/* Infos compte */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Compte</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Email</Text>
            <Text style={styles.infoValue}>{profile?.email}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Membre depuis</Text>
            <Text style={styles.infoValue}>
              {profile?.created_at
                ? format(new Date(profile.created_at), 'MMMM yyyy', { locale: fr })
                : '—'}
            </Text>
          </View>
        </View>

        {/* Déconnexion */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <LogOut size={20} color={theme.colors.error} />
          <Text style={styles.logoutText}>Se déconnecter</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: theme.spacing.lg,
    paddingBottom: 100,
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  avatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: theme.spacing.md,
  },
  avatarInitials: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  initialsText: {
    fontSize: 38,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.white,
  },
  name: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  badge: {
    backgroundColor: theme.colors.primary + '20',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.full,
  },
  badgeText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  badgeLevel: {
    backgroundColor: theme.colors.secondary + '20',
  },
  badgeLevelText: {
    color: theme.colors.secondary,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  editButtonText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primary,
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    ...commonStyles.shadowSm,
  },
  cardTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  statsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: theme.colors.gray[200],
  },
  statValue: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  statLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginTop: 2,
  },
  emptyHistory: {
    alignItems: 'center',
    paddingVertical: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  emptyHistoryText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[400],
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  historyInfo: {
    flex: 1,
  },
  historyName: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[900],
  },
  historyMeta: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginTop: 2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
  },
  infoLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
  },
  infoValue: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[800],
    maxWidth: '60%',
    textAlign: 'right',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.white,
    borderWidth: 2,
    borderColor: theme.colors.error,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.md,
    marginTop: theme.spacing.sm,
    ...commonStyles.shadowSm,
  },
  logoutText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.error,
  },
});
```

- [ ] **Étape 2 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Attendu : aucune erreur.

- [ ] **Étape 3 : Tester manuellement**

- Lancer `npm run start:lan` et ouvrir l'app sur le téléphone
- Vérifier l'onglet Profil : avatar avec initiales, stats à 0 (normal si pas de tournois), section historique vide
- Taper "Modifier le profil" → EditProfileScreen s'ouvre
- Modifier prénom/nom, sélectionner un niveau, taper Enregistrer → retour au profil avec les nouvelles infos
- Taper sur la photo → galerie s'ouvre → choisir une image → vérifier que l'avatar se met à jour

- [ ] **Étape 4 : Commit**

```bash
git add src/screens/profile/ProfileScreen.tsx
git commit -m "feat: ProfileScreen refonte — avatar initiales, stats réelles, historique tournois, édition profil"
```

- [ ] **Étape 5 : Push**

```bash
git push origin main
```
