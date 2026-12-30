// src/screens/club/CreateTournamentScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Calendar, MapPin, Users, DollarSign } from 'lucide-react-native';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { supabase } from '@/services/supabase';
import { TournamentType, TournamentFormat, TournamentGender } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import DateTimePicker from '@react-native-community/datetimepicker';
import Toast from 'react-native-toast-message';

export default function CreateTournamentScreen({ navigation }: any) {
  // États du formulaire
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tournamentType, setTournamentType] = useState<TournamentType>('beach');
  const [format, setFormat] = useState<TournamentFormat>('4x4');
  const [gender, setGender] = useState<TournamentGender>('mixed');
  const [tournamentDate, setTournamentDate] = useState('');
  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [price, setPrice] = useState('');
  const [maxTeams, setMaxTeams] = useState('16');
  const [loading, setLoading] = useState(false);

  // États - garde les Date objects séparés des strings
  const [date, setDate] = useState(new Date());
  const [startTimeObj, setStartTimeObj] = useState(new Date());
  const [endTimeObj, setEndTimeObj] = useState(new Date());

  // Garde aussi les strings pour l'affichage et l'envoi
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [showEndTimePicker, setShowEndTimePicker] = useState(false);

  // Handlers corrigés
  const onDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (selectedDate) {
      setDate(selectedDate);
      setTournamentDate(selectedDate.toISOString().split('T')[0]); // Format: 2026-03-15
    }
  };

  const onStartTimeChange = (event: any, selectedTime?: Date) => {
    setShowStartTimePicker(false);
    if (selectedTime) {
      setStartTimeObj(selectedTime);
      const timeString = selectedTime.toTimeString().slice(0, 5);
      setStartTime(timeString);
    }
  };

  const onEndTimeChange = (event: any, selectedTime?: Date) => {
    setShowEndTimePicker(false);
    if (selectedTime) {
      setEndTimeObj(selectedTime);
      const timeString = selectedTime.toTimeString().slice(0, 5);
      setEndTime(timeString);
    }
  };

  const validateForm = () => {
    if (!title.trim()) {
      Alert.alert('Erreur', 'Le titre est obligatoire');
      return false;
    }
    if (!tournamentDate) {
      Alert.alert('Erreur', 'La date est obligatoire');
      return false;
    }
    if (!venueName.trim() || !venueAddress.trim()) {
      Alert.alert('Erreur', 'Le lieu est obligatoire');
      return false;
    }
    if (!price || isNaN(Number(price))) {
      Alert.alert('Erreur', 'Le prix doit être un nombre');
      return false;
    }
    if (!maxTeams || isNaN(Number(maxTeams))) {
      Alert.alert('Erreur', "Le nombre d'équipes doit être un nombre");
      return false;
    }
    return true;
  };

  const handleCreate = async () => {
    if (!validateForm()) return;

    setLoading(true);
    try {
      // 1. Récupérer le club de l'utilisateur
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Non authentifié');

      const { data: club, error: clubError } = await supabase
        .from('clubs')
        .select('id, latitude, longitude')
        .eq('user_id', user.id)
        .single();

      if (clubError || !club) throw new Error('Aucun club trouvé');

      // 2. Créer le tournoi
      const { data: tournament, error: tournamentError } = await supabase
        .from('tournaments')
        .insert({
          club_id: club.id,
          title,
          description: description || null,
          tournament_type: tournamentType,
          format,
          gender,
          tournament_date: tournamentDate,
          start_time: startTime + ':00',
          end_time: endTime + ':00',
          venue_name: venueName,
          venue_address: venueAddress,
          latitude: club.latitude,
          longitude: club.longitude,
          price: Number(price),
          max_teams: Number(maxTeams),
          current_teams: 0,
          status: 'open',
          payment_method: 'onsite',
        })
        .select()
        .single();

      if (tournamentError) throw tournamentError;

      // Alert.alert('Succès !', `Tournoi "${title}" créé avec succès !`, [
      //   {
      //     text: 'OK',
      //     onPress: () => navigation.navigate('ClubHome'),
      //   },
      // ]);
      Toast.show({
        type: 'success',
        text1: `"${title}" créé avec succès !`,
        position: 'bottom',
        visibilityTime: 4000,
        swipeable: true,
        bottomOffset: 100,

      });
      
      navigation.reset({
          index: 0,
          routes: [
            {
              name: 'Tabs',
              state: {
                routes: [
                  { name: 'ClubHome' },
                ],
                index: 0,
              },
            },
          ],
        });
    } catch (error: any) {
      console.error('Erreur création tournoi:', error);
      Alert.alert('Erreur', error.message || 'Impossible de créer le tournoi');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Créer un Tournoi</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Informations de base */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📋 Informations de base</Text>

          <Input
            label="Titre du tournoi *"
            value={title}
            onChangeText={setTitle}
            placeholder="Tournoi Beach de Palavas"
          />

          <Input
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="Tournoi de beach volley sur la plage..."
            multiline
            numberOfLines={3}
          />
        </View>

        {/* Type de tournoi */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🏐 Type de tournoi</Text>

          <View style={styles.optionsRow}>
            {(['beach', 'green', 'indoor'] as TournamentType[]).map((type) => (
              <TouchableOpacity
                key={type}
                style={[
                  styles.optionButton,
                  tournamentType === type && styles.optionButtonActive,
                ]}
                onPress={() => setTournamentType(type)}
              >
                <Text
                  style={[
                    styles.optionText,
                    tournamentType === type && styles.optionTextActive,
                  ]}
                >
                  {type === 'beach'
                    ? '🏖️ Beach'
                    : type === 'green'
                      ? '🌱 Green'
                      : '🏢 Salle'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Format */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>👥 Format</Text>

          <View style={styles.optionsRow}>
            {(['2x2', '4x4', '6x6'] as TournamentFormat[]).map((fmt) => (
              <TouchableOpacity
                key={fmt}
                style={[
                  styles.optionButton,
                  format === fmt && styles.optionButtonActive,
                ]}
                onPress={() => setFormat(fmt)}
              >
                <Text
                  style={[
                    styles.optionText,
                    format === fmt && styles.optionTextActive,
                  ]}
                >
                  {fmt}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Genre */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>⚧ Genre</Text>

          <View style={styles.optionsRow}>
            {(['male', 'female', 'mixed'] as TournamentGender[]).map((g) => (
              <TouchableOpacity
                key={g}
                style={[
                  styles.optionButton,
                  gender === g && styles.optionButtonActive,
                ]}
                onPress={() => setGender(g)}
              >
                <Text
                  style={[
                    styles.optionText,
                    gender === g && styles.optionTextActive,
                  ]}
                >
                  {g === 'male' ? 'Masculin' : g === 'female' ? 'Féminin' : 'Mixte'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Date et horaires */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📅 Date et horaires</Text>

          {/* Date */}
          <View>
            <Text style={styles.inputLabel}>Date *</Text>
            <TouchableOpacity
              style={styles.dateButton}
              onPress={() => setShowDatePicker(true)}
            >
              <Calendar size={20} color={theme.colors.gray[600]} />
              <Text style={styles.dateButtonText}>
                {tournamentDate || 'Choisir une date'}
              </Text>
            </TouchableOpacity>
          </View>

          {showDatePicker && (
            <DateTimePicker
              value={date}
              mode="date"
              display="default"
              onChange={onDateChange}
              minimumDate={new Date()}
            />
          )}

          <View style={styles.row}>
            {/* Heure début */}
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Heure début *</Text>
              <TouchableOpacity
                style={styles.dateButton}
                onPress={() => setShowStartTimePicker(true)}
              >
                <Calendar size={20} color={theme.colors.gray[600]} />
                <Text style={styles.dateButtonText}>{startTime || '09:00'}</Text>
              </TouchableOpacity>
            </View>

            {/* Heure fin */}
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Heure fin</Text>
              <TouchableOpacity
                style={styles.dateButton}
                onPress={() => setShowEndTimePicker(true)}
              >
                <Calendar size={20} color={theme.colors.gray[600]} />
                <Text style={styles.dateButtonText}>{endTime || '18:00'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {showStartTimePicker && (
            <DateTimePicker
              value={startTimeObj}
              mode="time"
              display="default"
              onChange={onStartTimeChange}
            />
          )}

          {showEndTimePicker && (
            <DateTimePicker
              value={endTimeObj}
              mode="time"
              display="default"
              onChange={onEndTimeChange}
            />
          )}
        </View>

        {/* Lieu */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📍 Lieu</Text>

          <Input
            label="Nom du lieu *"
            value={venueName}
            onChangeText={setVenueName}
            placeholder="Plage de Palavas"
          />

          <Input
            label="Adresse *"
            value={venueAddress}
            onChangeText={setVenueAddress}
            placeholder="Boulevard Joffre, 34250 Palavas-les-Flots"
          />
        </View>

        {/* Prix et équipes */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>💰 Prix et places</Text>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Input
                label="Prix par équipe (€) *"
                value={price}
                onChangeText={setPrice}
                placeholder="25"
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Nombre max d'équipes *"
                value={maxTeams}
                onChangeText={setMaxTeams}
                placeholder="16"
                keyboardType="numeric"
              />
            </View>
          </View>
        </View>

        {/* Bouton créer */}
        <View style={styles.buttonContainer}>
          <Button
            title="Créer le tournoi"
            onPress={handleCreate}
            loading={loading}
          />
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  headerTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    textAlign: 'center',
  },
  content: {
    padding: theme.spacing.lg,
  },
  section: {
    marginBottom: theme.spacing.xl,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.md,
  },
  row: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  optionsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
  },
  optionButton: {
    flex: 1,
    minWidth: 100,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 2,
    borderColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
    alignItems: 'center',
  },
  optionButtonActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary + '10',
  },
  optionText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
  },
  optionTextActive: {
    color: theme.colors.primary,
  },
  buttonContainer: {
    marginTop: theme.spacing.xl,
  },
  inputLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.gray[700],
    marginBottom: theme.spacing.xs,
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.white,
    borderWidth: 2,
    borderColor: theme.colors.gray[200],
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  dateButtonText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.gray[900],
  },
});