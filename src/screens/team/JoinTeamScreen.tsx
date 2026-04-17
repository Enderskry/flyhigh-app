// src/screens/team/JoinTeamScreen.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ArrowLeft, QrCode, X, Users, Trophy } from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { teamsService } from '@/services/teams';
import { Team } from '@/types';
import { theme } from '@/styles/theme';

interface PreviewState {
  team: Team;
  alreadyMember: boolean;
}

export default function JoinTeamScreen({ navigation }: any) {
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [permission, requestPermission] = useCameraPermissions();

  const handleCodeChange = (text: string) => {
    setCode(text.toUpperCase());
    setError(null);
    setPreview(null);
  };

  const handleValider = async () => {
    const trimmed = code.trim();
    if (trimmed.length !== 6) {
      setError('Le code doit contenir exactement 6 caractères');
      return;
    }

    setLoading(true);
    setError(null);
    setPreview(null);

    try {
      const result = await teamsService.joinTeamByCode(trimmed);
      setPreview(result);
      if (!result.alreadyMember) {
        // Join already happened — toast shown when user taps Rejoindre
      }
    } catch (err: any) {
      const msg = err.message || 'Code invalide ou équipe introuvable';
      setError(msg);
      Toast.show({
        type: 'error',
        text1: 'Erreur',
        text2: msg,
        position: 'top',
        visibilityTime: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleRejoindre = () => {
    Toast.show({
      type: 'success',
      text1: 'Équipe rejointe !',
      text2: `Vous avez rejoint ${preview?.team.team_name}`,
      position: 'top',
      visibilityTime: 2500,
    });
    navigation.goBack();
  };

  const handleScanPress = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Toast.show({
          type: 'error',
          text1: 'Permission refusée',
          text2: 'Autorisez l\'accès à la caméra pour scanner un QR code',
          position: 'top',
          visibilityTime: 3000,
        });
        return;
      }
    }
    setScanning(true);
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    setScanning(false);
    const scannedCode = data.toUpperCase().trim();
    setCode(scannedCode);
    setError(null);
    setPreview(null);
    // Auto-validate after scanning
    setTimeout(() => handleValidateCode(scannedCode), 100);
  };

  const handleValidateCode = async (codeToValidate: string) => {
    if (codeToValidate.length !== 6) {
      setError('Le code scanné n\'est pas valide');
      return;
    }

    setLoading(true);
    setError(null);
    setPreview(null);

    try {
      const result = await teamsService.joinTeamByCode(codeToValidate);
      setPreview(result);
    } catch (err: any) {
      const msg = err.message || 'Code invalide ou équipe introuvable';
      setError(msg);
      Toast.show({
        type: 'error',
        text1: 'Erreur',
        text2: msg,
        position: 'top',
        visibilityTime: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  const getLevelLabel = (level?: string) => {
    switch (level) {
      case 'beginner': return 'Débutant';
      case 'intermediate': return 'Intermédiaire';
      case 'advanced': return 'Avancé';
      default: return level ?? 'Non défini';
    }
  };

  // Full-screen QR scanner
  if (scanning) {
    return (
      <View style={styles.scannerContainer}>
        <CameraView
          style={StyleSheet.absoluteFillObject}
          facing="back"
          onBarcodeScanned={handleBarcodeScanned}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        />
        <SafeAreaView style={styles.scannerOverlay}>
          <TouchableOpacity
            style={styles.scannerCloseButton}
            onPress={() => setScanning(false)}
          >
            <X size={28} color="#fff" />
          </TouchableOpacity>
          <View style={styles.scannerFrame}>
            <View style={styles.scannerCornerTL} />
            <View style={styles.scannerCornerTR} />
            <View style={styles.scannerCornerBL} />
            <View style={styles.scannerCornerBR} />
          </View>
          <Text style={styles.scannerHint}>
            Pointez la caméra vers le QR code de l'équipe
          </Text>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Rejoindre une Équipe</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Code entry section */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Entrer un code d'invitation</Text>
            <Text style={styles.helperText}>
              Saisissez le code à 6 caractères partagé par le capitaine de l'équipe
            </Text>

            <View style={styles.inputRow}>
              <TextInput
                style={[styles.codeInput, error ? styles.codeInputError : null]}
                value={code}
                onChangeText={handleCodeChange}
                placeholder="ABC123"
                placeholderTextColor={theme.colors.gray[400]}
                maxLength={6}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
              />
              <TouchableOpacity
                style={[
                  styles.validerButton,
                  (loading || code.trim().length === 0) && styles.validerButtonDisabled,
                ]}
                onPress={handleValider}
                disabled={loading || code.trim().length === 0}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.validerButtonText}>Valider</Text>
                )}
              </TouchableOpacity>
            </View>

            {error && (
              <Text style={styles.errorText}>{error}</Text>
            )}
          </View>

          {/* QR Scanner button */}
          <TouchableOpacity style={styles.qrButton} onPress={handleScanPress}>
            <QrCode size={22} color={theme.colors.primary} />
            <Text style={styles.qrButtonText}>Scanner un QR code</Text>
          </TouchableOpacity>

          {/* Preview card */}
          {preview && (
            <View style={styles.previewCard}>
              <View style={styles.previewHeader}>
                <View style={styles.previewAvatar}>
                  <Text style={styles.previewAvatarText}>
                    {preview.team.team_name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.previewInfo}>
                  <Text style={styles.previewTeamName}>{preview.team.team_name}</Text>
                  <View style={styles.previewBadge}>
                    <Text style={styles.previewBadgeText}>
                      {getLevelLabel(preview.team.team_level)}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.previewStats}>
                <View style={styles.previewStat}>
                  <Users size={16} color={theme.colors.gray[500]} />
                  <Text style={styles.previewStatText}>
                    {preview.team.team_members?.length ?? '—'} membres
                  </Text>
                </View>
                <View style={styles.previewStat}>
                  <Trophy size={16} color={theme.colors.gray[500]} />
                  <Text style={styles.previewStatText}>
                    {preview.team.tournaments_played} tournoi{preview.team.tournaments_played !== 1 ? 's' : ''}
                  </Text>
                </View>
              </View>

              {preview.alreadyMember ? (
                <View style={styles.alreadyMemberBanner}>
                  <Text style={styles.alreadyMemberText}>
                    Vous êtes déjà dans cette équipe
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.rejoindreButton}
                  onPress={handleRejoindre}
                >
                  <Text style={styles.rejoindreButtonText}>Rejoindre l'équipe</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const CORNER_SIZE = 24;
const CORNER_THICKNESS = 3;
const FRAME_SIZE = 220;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },

  // Header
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

  // Content
  content: {
    padding: theme.spacing.lg,
  },

  // Card
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: theme.spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: '700',
    color: theme.colors.gray[900],
    marginBottom: theme.spacing.xs,
  },
  helperText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[500],
    marginBottom: theme.spacing.lg,
    lineHeight: 20,
  },

  // Code input row
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  codeInput: {
    flex: 1,
    height: 52,
    borderWidth: 1.5,
    borderColor: theme.colors.gray[300],
    borderRadius: 12,
    paddingHorizontal: theme.spacing.md,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 6,
    color: theme.colors.gray[900],
    backgroundColor: theme.colors.white,
    textAlign: 'center',
  },
  codeInputError: {
    borderColor: theme.colors.error,
  },
  validerButton: {
    height: 52,
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.primary,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 90,
  },
  validerButtonDisabled: {
    opacity: 0.5,
  },
  validerButtonText: {
    color: '#fff',
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },
  errorText: {
    marginTop: theme.spacing.sm,
    fontSize: theme.fontSize.sm,
    color: theme.colors.error,
  },

  // QR button
  qrButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    marginBottom: theme.spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  qrButtonText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.md,
    fontWeight: '600',
  },

  // Preview card
  previewCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: theme.spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  previewAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: `${theme.colors.primary}20`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewAvatarText: {
    fontSize: 24,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  previewInfo: {
    flex: 1,
    gap: 6,
  },
  previewTeamName: {
    fontSize: theme.fontSize.lg,
    fontWeight: '700',
    color: theme.colors.gray[900],
  },
  previewBadge: {
    alignSelf: 'flex-start',
    backgroundColor: `${theme.colors.primary}15`,
    borderRadius: 8,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 3,
  },
  previewBadgeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  previewStats: {
    flexDirection: 'row',
    gap: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray[100],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray[100],
    marginBottom: theme.spacing.md,
  },
  previewStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  previewStatText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.gray[600],
  },

  // Already member
  alreadyMemberBanner: {
    backgroundColor: `${theme.colors.warning ?? '#f59e0b'}15`,
    borderRadius: 10,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
  },
  alreadyMemberText: {
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.warning ?? '#b45309',
  },

  // Rejoindre button
  rejoindreButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: 12,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
  },
  rejoindreButtonText: {
    color: '#fff',
    fontSize: theme.fontSize.md,
    fontWeight: '700',
  },

  // Scanner
  scannerContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  scannerOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 60,
  },
  scannerCloseButton: {
    alignSelf: 'flex-end',
    marginRight: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannerFrame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    position: 'relative',
  },
  scannerCornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderColor: '#fff',
    borderTopLeftRadius: 4,
  },
  scannerCornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderColor: '#fff',
    borderTopRightRadius: 4,
  },
  scannerCornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderColor: '#fff',
    borderBottomLeftRadius: 4,
  },
  scannerCornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderColor: '#fff',
    borderBottomRightRadius: 4,
  },
  scannerHint: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
    paddingHorizontal: 40,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
