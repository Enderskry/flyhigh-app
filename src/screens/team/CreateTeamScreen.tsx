// src/screens/team/CreateTeamScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Plus, X } from 'lucide-react-native'; // ← Changé X en ArrowLeft
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import LevelSelector from '@/components/team/LevelSelector';
import { teamsService } from '@/services/teams';
import { useTeamsStore } from '@/stores/teamsStore';
import { TeamLevel } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import { supabase } from '@/services/supabase';
import Toast from 'react-native-toast-message';

export default function CreateTeamScreen({ navigation, route }: any) {
  const { addTeam } = useTeamsStore();

  const tournamentId = route.params?.tournamentId;
  const tournamentName = route.params?.tournamentName;
  const cameFromTournament = !!tournamentId;

  const [teamName, setTeamName] = useState('');
  const [teamLevel, setTeamLevel] = useState<TeamLevel>('intermediate');
  const [members, setMembers] = useState(['', '', '', '']);
  const [loading, setLoading] = useState(false);

  const handleAddMember = () => {
    if (members.length < 10) {
      setMembers([...members, '']);
    }
  };

  const handleRemoveMember = (index: number) => {
    if (members.length > 1) {
      setMembers(members.filter((_, i) => i !== index));
    }
  };

  const updateMember = (index: number, value: string) => {
    const newMembers = [...members];
    newMembers[index] = value;
    setMembers(newMembers);
  };

  const validateForm = () => {
    if (!teamName.trim()) {
      Alert.alert('Erreur', 'Veuillez entrer un nom d\'équipe');
      return false;
    }

    if (teamName.length < 3) {
      Alert.alert('Erreur', 'Le nom doit contenir au moins 3 caractères');
      return false;
    }

    const validMembers = members.filter(m => m.trim());
    if (validMembers.length === 0) {
      Alert.alert('Erreur', 'Ajoutez au moins 1 joueur');
      return false;
    }

    return true;
  };

  const handleCreateTeam = async () => {
    if (!validateForm()) return;

    setLoading(true);
    try {
      const validMembers = members.filter(m => m.trim());

      const team = await teamsService.createTeam({
        team_name: teamName,
        team_level: teamLevel,
        members: validMembers,
      });

      addTeam(team);

      // Générer le code d'invitation automatiquement
      await teamsService.generateInviteCode(team.id);

      if (cameFromTournament) {
        const { error: regError } = await supabase
          .from('registrations')
          .insert({
            tournament_id: tournamentId,
            team_id: team.id,
            payment_status: 'pending',
            is_confirmed: true,
          });

        if (regError) throw regError;

        await supabase.rpc('increment_tournament_teams', {
          tournament_id: tournamentId,
        });

        Toast.show({
          type: 'success',
          text1: 'Équipe créée ! 🎉',
          text2: `"${teamName}" inscrite à ${tournamentName || 'le tournoi'}`,
          position: 'bottom',
          visibilityTime: 80000,
          bottomOffset: 60,
        });

        // Navigation
        navigation.reset({
          index: 0,
          routes: [
            {
              name: 'Tabs',
              state: {
                routes: [
                  { name: 'Home' },
                  { name: 'MyTournaments' },
                ],
                index: 1,
              },
            },
          ],
        });
      } else {
        // Toast pour création simple
        Toast.show({
          type: 'success',
          text1: 'Équipe créée ! ✅',
          text2: `"${teamName}" a été créée avec succès`,
          position: 'top',
          visibilityTime: 2000,
        });

        navigation.goBack();
      }
    } catch (error: any) {
      // Toast pour erreur
      Toast.show({
        type: 'error',
        text1: 'Erreur',
        text2: error.message || 'Impossible de créer l\'équipe',
        position: 'top',
        visibilityTime: 4000,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Créer une Équipe</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Banner */}
      {cameFromTournament && tournamentName && (
        <View style={styles.tournamentBanner}>
          <Text style={styles.tournamentBannerText}>
            🏐 Inscription à : <Text style={styles.tournamentBannerTitle}>{tournamentName}</Text>
          </Text>
        </View>
      )}

      {/* Tout le contenu dans le ScrollView */}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Nom de l'équipe */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Informations</Text>
          <Input
            label="Nom de l'équipe *"
            value={teamName}
            onChangeText={setTeamName}
            placeholder="Les Smasher"
          />
        </View>

        {/* Niveau */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Niveau</Text>
          <LevelSelector
            selectedLevel={teamLevel}
            onSelect={setTeamLevel}
          />
        </View>

        {/* Membres */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              Joueurs ({members.filter(m => m.trim()).length})
            </Text>
            <TouchableOpacity
              onPress={handleAddMember}
              style={styles.addButton}
            >
              <Plus size={20} color={theme.colors.primary} />
              <Text style={styles.addButtonText}>Ajouter</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.helperText}>
            Vous pouvez ajouter le nom de vos coéquipiers
          </Text>

          {members.map((member, index) => (
            <View key={index} style={styles.memberRow}>
              <View style={{ flex: 1 }}>
                <Input
                  value={member}
                  onChangeText={(text) => updateMember(index, text)}
                  placeholder={`Joueur ${index + 1}`}
                />
              </View>
              {members.length > 1 && (
                <TouchableOpacity
                  onPress={() => handleRemoveMember(index)}
                  style={styles.removeButton}
                >
                  <X size={20} color={theme.colors.error} />
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>

        {/* Bouton dans le ScrollView (pas fixe) */}
        <View style={styles.buttonContainer}>
          <Button
            title={cameFromTournament ? "Créer et S'inscrire" : "Créer l'équipe"}
            onPress={handleCreateTeam}
            loading={loading}
          />
        </View>

        {/* Spacer pour la safe area en bas */}
        <View style={{ height: 40 }} />
      </ScrollView>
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
    backgroundColor: theme.colors.white,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
  },
  backButton: {
    padding: 4,
    width: 40,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: theme.colors.gray[900],
  },
  tournamentBanner: {
    backgroundColor: `${theme.colors.primary}12`, // ← Template literal
    borderBottomWidth: 1,
    borderBottomColor: `${theme.colors.primary}30`, // ← Template literal
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  tournamentBannerText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
  },
  tournamentBannerTitle: {
    fontWeight: theme.fontWeight.bold,
  },
  content: {
    padding: theme.spacing.lg,
  },
  section: {
    marginBottom: theme.spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  helperText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginBottom: theme.spacing.md,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  addButtonText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  buttonContainer: {
    marginTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  removeButton: {
    padding: theme.spacing.sm,
  },
});