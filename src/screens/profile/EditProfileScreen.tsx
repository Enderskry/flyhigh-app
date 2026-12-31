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
import LevelPicker from '@/components/team/LevelPicker';
import { useAuthStore } from '@/stores/authStore';
import { FORMATS, playerLevel } from '@/utils/levels';
import type { Profile } from '@/types';

type Levels = NonNullable<Profile['format_levels']>;

export default function EditProfileScreen({ navigation }: any) {
  const [userId, setUserId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [levels, setLevels] = useState<Levels>({});
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [userType, setUserType] = useState<string>('player');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [initialData, setInitialData] = useState({
    firstName: '',
    lastName: '',
    levels: {} as Levels,
  });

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
        .select('first_name, last_name, skill_level, format_levels, avatar_url, user_type')
        .eq('id', user.id)
        .single();

      if (profile) {
        const fn = profile.first_name ?? '';
        const ln = profile.last_name ?? '';
        const known: Levels = {};
        FORMATS.forEach((f) => { known[f] = playerLevel(profile, f); });
        setFirstName(fn);
        setLastName(ln);
        setLevels(known);
        setAvatarUrl(profile.avatar_url ?? undefined);
        setUserType(profile.user_type ?? 'player');
        setInitialData({ firstName: fn, lastName: ln, levels: known });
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
    FORMATS.some((f) => levels[f] !== initialData.levels[f]);

  const handleSave = async () => {
    if (!userId || !firstName.trim() || !lastName.trim()) {
      Toast.show({ type: 'error', text1: 'Champs requis', text2: 'Prénom et nom sont obligatoires.' });
      return;
    }
    setSaving(true);
    try {
      const changes = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        // L'ancien niveau général est maintenant repris format par format
        ...(userType === 'player' ? { format_levels: levels, skill_level: null } : {}),
      };
      await profileService.updateProfile(userId, changes);
      const { profile, setProfile } = useAuthStore.getState();
      if (profile) setProfile({ ...profile, ...changes, skill_level: undefined });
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
            <Text style={styles.fieldLabel}>MES NIVEAUX</Text>
            <Text style={styles.levelHint}>Ils servent à te proposer des équipes et des joueurs de ton niveau.</Text>
            <View style={styles.levels}>
              {FORMATS.map((f) => (
                <LevelPicker
                  key={f}
                  label={`En ${f}`}
                  format={f}
                  value={levels[f] ?? null}
                  onChange={(level) => setLevels((prev) => ({ ...prev, [f]: level ?? undefined }))}
                  noneLabel="Je ne joue pas dans ce format"
                  placeholder="À renseigner"
                />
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
    fontSize: theme.fontSize.sm,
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
  levels: { gap: theme.spacing.md, marginTop: theme.spacing.sm },
  levelHint: { fontSize: theme.fontSize.sm, color: theme.colors.gray[600] },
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
