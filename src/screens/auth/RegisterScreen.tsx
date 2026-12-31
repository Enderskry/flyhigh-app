// src/screens/auth/RegisterScreen.tsx
import React, { useState } from 'react';
import {
  Image,
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { authService } from '@/services/auth';
import { COLORS } from '@/utils/constants';
import { UserType } from '@/types';

export default function RegisterScreen({ navigation }: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  
  // Champs joueur
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  
  // Champs club
  const [clubName, setClubName] = useState('');
  const [city, setCity] = useState('');
  
  const [userType, setUserType] = useState<UserType>('player');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    // Validation commune
    if (!email || !password) {
      Alert.alert('Erreur', 'Email et mot de passe sont obligatoires');
      return;
    }

    if (password.length < 6) {
      Alert.alert('Erreur', 'Le mot de passe doit contenir au moins 6 caractères');
      return;
    }

    // Validation selon le type
    if (userType === 'player') {
      if (!firstName || !lastName) {
        Alert.alert('Erreur', 'Prénom et nom sont obligatoires');
        return;
      }
    } else {
      if (!clubName || !city) {
        Alert.alert('Erreur', 'Nom du club et ville sont obligatoires');
        return;
      }
    }

    setLoading(true);
    try {
      await authService.signUp({
        email,
        password,
        firstName: userType === 'player' ? firstName : clubName, // Nom du club dans firstName si club
        lastName: userType === 'player' ? lastName : city, // Ville dans lastName si club
        userType,
      });
      Alert.alert('Succès', 'Compte créé avec succès !');
    } catch (error: any) {
      Alert.alert('Erreur', error.message || 'Une erreur est survenue');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            <Image source={require('../../../assets/icon.png')} style={styles.logo} accessible={false} />
            <Text style={styles.title}>Créer un compte</Text>
            <Text style={styles.subtitle}>
              {userType === 'player' 
                ? 'Rejoignez la communauté FlyHigh' 
                : 'Organisez vos tournois'}
            </Text>
          </View>

          <View style={styles.form}>
            {/* Type d'utilisateur */}
            <View style={styles.userTypeContainer}>
              <Text style={styles.label}>Type de compte</Text>
              <View style={styles.userTypeButtons}>
                <TouchableOpacity
                  style={[
                    styles.userTypeButton,
                    userType === 'player' && styles.userTypeButtonActive,
                  ]}
                  onPress={() => setUserType('player')}
                >
                  <Text
                    style={[
                      styles.userTypeText,
                      userType === 'player' && styles.userTypeTextActive,
                    ]}
                  >
                    👤 Joueur
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.userTypeButton,
                    userType === 'club' && styles.userTypeButtonActive,
                  ]}
                  onPress={() => setUserType('club')}
                >
                  <Text
                    style={[
                      styles.userTypeText,
                      userType === 'club' && styles.userTypeTextActive,
                    ]}
                  >
                    🏢 Club
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Champs conditionnels selon le type */}
            {userType === 'player' ? (
              <>
                <Input
                  label="Prénom"
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="John"
                />

                <Input
                  label="Nom"
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Doe"
                />
              </>
            ) : (
              <>
                <Input
                  label="Nom du club"
                  value={clubName}
                  onChangeText={setClubName}
                  placeholder="Montpellier Volley Club"
                />

                <Input
                  label="Ville"
                  value={city}
                  onChangeText={setCity}
                  placeholder="Montpellier"
                />
              </>
            )}

            <Input
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="votre@email.com"
              keyboardType="email-address"
            />

            <Input
              label="Mot de passe"
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry
            />

            <Button
              title={userType === 'player' ? 'Créer mon compte' : 'Créer mon club'}
              onPress={handleRegister}
              loading={loading}
            />

            <Button
              title="J'ai déjà un compte"
              onPress={() => navigation.goBack()}
              variant="outline"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Styles identiques (pas de changement)
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
  },
  header: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 30,
  },
  logo: {
    width: 60,
    height: 60,
    borderRadius: 13,
    marginBottom: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.gray[900],
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.gray[600],
  },
  form: {
    gap: 12,
  },
  userTypeContainer: {
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.gray[700],
    marginBottom: 8,
  },
  userTypeButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  userTypeButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: COLORS.gray[200],
    alignItems: 'center',
    backgroundColor: COLORS.white,
  },
  userTypeButtonActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  userTypeText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.gray[700],
  },
  userTypeTextActive: {
    color: COLORS.white,
  },
});