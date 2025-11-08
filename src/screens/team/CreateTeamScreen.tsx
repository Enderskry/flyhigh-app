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
import { X, Plus } from 'lucide-react-native';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import LevelSelector from '@/components/team/LevelSelector';
import { teamsService } from '@/services/teams';
import { useTeamsStore } from '@/stores/teamsStore';
import { TeamLevel } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

export default function CreateTeamScreen({ navigation }: any) {
  const { addTeam } = useTeamsStore();
  
  const [teamName, setTeamName] = useState('');
  const [teamLevel, setTeamLevel] = useState<TeamLevel>('intermediate');
  const [members, setMembers] = useState(['', '', '', '']); // 4 joueurs par défaut
  const [loading, setLoading] = useState(false);

  const handleAddMember = () => {
    if (members.length < 10) { // Max 10 joueurs
      setMembers([...members, '']);
    }
  };

  const handleRemoveMember = (index: number) => {
    if (members.length > 1) { // Min 1 joueur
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

    // Au moins 1 membre avec un nom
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
      Alert.alert('Succès', 'Équipe créée avec succès !', [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
    } catch (error: any) {
      Alert.alert('Erreur', error.message || 'Impossible de créer l\'équipe');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={commonStyles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <X size={24} color={theme.colors.gray[700]} />
          </TouchableOpacity>
          <Text style={commonStyles.title}>Créer une Équipe</Text>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView 
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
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
        </ScrollView>

        {/* Bouton Créer */}
        <View style={styles.footer}>
          <Button
            title="Créer l'équipe"
            onPress={handleCreateTeam}
            loading={loading}
          />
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
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  removeButton: {
    padding: theme.spacing.sm,
  },
  footer: {
    padding: theme.spacing.lg,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
});