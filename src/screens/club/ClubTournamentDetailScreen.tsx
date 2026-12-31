// src/screens/club/ClubTournamentDetailScreen.tsx
import React, { useEffect, useState, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
    ArrowLeft,
    Calendar,
    MapPin,
    Users,
    DollarSign,
    CheckCircle,
    Play,
} from 'lucide-react-native';
import { supabase } from '@/services/supabase';
import { teamSearchService } from '@/services/teamSearch';
import SoloPlayersPanel from '@/components/team/SoloPlayersPanel';
import { PlayerSearch, Tournament } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';
import { RefreshControl } from 'react-native';

export default function ClubTournamentDetailScreen({ route, navigation }: any) {
    const { tournamentId } = route.params;

    const [tournament, setTournament] = useState<Tournament | null>(null);
    const [registrations, setRegistrations] = useState<any[]>([]);
    const [soloPlayers, setSoloPlayers] = useState<PlayerSearch[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);


    useFocusEffect(
        useCallback(() => {
            loadTournamentDetails();
        }, [])
    );

    const loadTournamentDetails = async () => {
        try {
            // 1. Charger le tournoi
            const { data: tournamentData, error: tournamentError } = await supabase
                .from('tournaments')
                .select('*')
                .eq('id', tournamentId)
                .single();

            if (tournamentError) throw tournamentError;
            setTournament(tournamentData);

            // 2. Charger les inscriptions (toutes confirmées automatiquement)
            const { data: registrationsData, error: registrationsError } = await supabase
                .from('registrations')
                .select(`
          *,
          teams(id, team_name, team_level)
        `)
                .eq('tournament_id', tournamentId)
                .eq('is_confirmed', true) // ← Seulement les confirmées
                .order('registered_at', { ascending: false });

            if (registrationsError) throw registrationsError;
            setRegistrations(registrationsData || []);
            setSoloPlayers(await teamSearchService.getPlayers(tournamentId));
        } catch (error) {
            console.error('Erreur chargement détails:', error);
            Alert.alert('Erreur', 'Impossible de charger le tournoi');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const onRefresh = () => {
        setRefreshing(true);
        loadTournamentDetails();
    };

    const getLevelLabel = (level?: string) => {
        switch (level) {
            case 'beginner':
                return 'Débutant';
            case 'intermediate':
                return 'Intermédiaire';
            case 'advanced':
                return 'Avancé';
            default:
                return '';
        }
    };

    if (loading) {
        return (
            <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
            </SafeAreaView>
        );
    }

    if (!tournament) {
        return (
            <SafeAreaView style={[commonStyles.container, commonStyles.center]}>
                <Text style={styles.errorText}>Tournoi introuvable</Text>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={commonStyles.container}>
            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    onPress={() => navigation.goBack()}
                    style={styles.backButton}
                >
                    <ArrowLeft size={24} color={theme.colors.gray[900]} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Détail du tournoi</Text>
                <View style={{ width: 40 }} />
            </View>

            <ScrollView showsVerticalScrollIndicator={false} refreshControl= {<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
                {/* Infos tournoi */}
                <View style={styles.heroSection}>
                    <Text style={styles.title}>{tournament.title}</Text>

                    <View style={styles.infoRow}>
                        <Calendar size={20} color={theme.colors.primary} />
                        <Text style={styles.infoValue}>
                            {new Date(tournament.tournament_date).toLocaleDateString(
                                'fr-FR',
                                {
                                    weekday: 'long',
                                    day: 'numeric',
                                    month: 'long',
                                    year: 'numeric',
                                }
                            )}
                        </Text>
                    </View>

                    <View style={styles.infoRow}>
                        <Calendar size={20} color={theme.colors.primary} />
                        <Text style={styles.infoValue}>
                            {tournament.start_time.slice(0, 5)}
                            {tournament.end_time
                                ? ` - ${tournament.end_time.slice(0, 5)}`
                                : ''}
                        </Text>
                    </View>

                    <View style={styles.infoRow}>
                        <MapPin size={20} color={theme.colors.primary} />
                        <Text style={styles.infoValue}>{tournament.venue_name}</Text>
                    </View>

                    <View style={styles.statsRow}>
                        <View style={styles.statBox}>
                            <Users size={24} color={theme.colors.primary} />
                            <Text style={styles.statValue}>
                                {tournament.current_teams}/{tournament.max_teams}
                            </Text>
                            <Text style={styles.statLabel}>Équipes</Text>
                        </View>

                        <View style={styles.statBox}>
                            <DollarSign size={24} color={theme.colors.success} />
                            <Text style={styles.statValue}>{tournament.price}€</Text>
                            <Text style={styles.statLabel}>Prix</Text>
                        </View>

                        <View style={styles.statBox}>
                            <CheckCircle size={24} color={theme.colors.success} />
                            <Text style={styles.statValue}>{registrations.length}</Text>
                            <Text style={styles.statLabel}>Inscrits</Text>
                        </View>
                    </View>
                </View>

                {soloPlayers.length > 0 && ['open', 'full'].includes(tournament.status) && (
                    <SoloPlayersPanel
                        tournamentId={tournamentId}
                        format={tournament.format}
                        players={soloPlayers}
                        isFull={tournament.current_teams >= tournament.max_teams}
                        onChange={loadTournamentDetails}
                    />
                )}

                {/* Équipes inscrites */}
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>
                        🏐 Équipes inscrites ({registrations.length})
                    </Text>
                    {registrations.length > 0 ? (
                        registrations.map((reg) => (
                            <View key={reg.id} style={styles.teamCard}>
                                <View style={styles.teamBadge}>
                                    <Text style={styles.teamBadgeText}>
                                        {reg.teams?.team_name?.charAt(0).toUpperCase()}
                                    </Text>
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.teamName}>{reg.teams?.team_name}</Text>
                                    {reg.teams?.team_level && (
                                        <Text style={styles.teamLevel}>
                                            {getLevelLabel(reg.teams.team_level)}
                                        </Text>
                                    )}
                                    <Text style={styles.registrationDate}>
                                        Inscrit le{' '}
                                        {new Date(reg.registered_at).toLocaleDateString('fr-FR')}
                                    </Text>
                                </View>
                                <CheckCircle size={20} color={theme.colors.success} />
                            </View>
                        ))
                    ) : (
                        <View style={styles.emptyCard}>
                            <Text style={styles.emptyEmoji}>🏐</Text>
                            <Text style={styles.emptyText}>Aucune équipe inscrite</Text>
                        </View>
                    )}
                </View>

                <View style={{ height: 80 }} />
            </ScrollView>

            {/* Bouton fixe en bas */}
            <View style={styles.bottomBar}>
                <TouchableOpacity
                    style={styles.matchesBtn}
                    onPress={() => navigation.navigate('ClubMatchManagement', { tournamentId })}
                >
                    <Play size={20} color={theme.colors.white} />
                    <Text style={styles.matchesBtnText}>Gérer les matchs</Text>
                </TouchableOpacity>
            </View>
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
    backButton: {
        padding: 4,
        width: 40,
    },
    headerTitle: {
        fontSize: theme.fontSize.lg,
        fontWeight: theme.fontWeight.bold,
        color: theme.colors.gray[900],
    },
    heroSection: {
        padding: theme.spacing.lg,
        backgroundColor: theme.colors.white,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.gray[100],
    },
    title: {
        fontSize: theme.fontSize.xxl,
        fontWeight: theme.fontWeight.bold,
        color: theme.colors.gray[900],
        marginBottom: theme.spacing.md,
    },
    infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        marginBottom: theme.spacing.xs,
    },
    infoValue: {
        fontSize: theme.fontSize.md,
        color: theme.colors.gray[700],
    },
    statsRow: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        marginTop: theme.spacing.lg,
        paddingTop: theme.spacing.lg,
        borderTopWidth: 1,
        borderTopColor: theme.colors.gray[100],
    },
    statBox: {
        alignItems: 'center',
    },
    statValue: {
        fontSize: theme.fontSize.xl,
        fontWeight: theme.fontWeight.bold,
        color: theme.colors.gray[900],
        marginTop: theme.spacing.xs,
    },
    statLabel: {
        fontSize: theme.fontSize.sm,
        color: theme.colors.gray[600],
    },
    section: {
        padding: theme.spacing.lg,
    },
    sectionTitle: {
        fontSize: theme.fontSize.md,
        fontWeight: theme.fontWeight.bold,
        color: theme.colors.gray[900],
        marginBottom: theme.spacing.sm,
    },
    teamCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.white,
        borderRadius: theme.borderRadius.lg,
        padding: theme.spacing.md,
        marginBottom: theme.spacing.sm,
        borderWidth: 1,
        borderColor: theme.colors.gray[200],
        gap: theme.spacing.md,
    },
    teamBadge: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: theme.colors.primary,
        justifyContent: 'center',
        alignItems: 'center',
    },
    teamBadgeText: {
        fontSize: theme.fontSize.lg,
        fontWeight: theme.fontWeight.bold,
        color: theme.colors.white,
    },
    teamName: {
        fontSize: theme.fontSize.md,
        fontWeight: theme.fontWeight.bold,
        color: theme.colors.gray[900],
        marginBottom: 2,
    },
    teamLevel: {
        fontSize: theme.fontSize.sm,
        color: theme.colors.gray[600],
        marginBottom: 2,
    },
    registrationDate: {
        fontSize: theme.fontSize.xs,
        color: theme.colors.gray[500],
    },
    emptyCard: {
        backgroundColor: theme.colors.gray[100],
        borderRadius: theme.borderRadius.lg,
        padding: theme.spacing.xl,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: theme.colors.gray[200],
    },
    emptyEmoji: {
        fontSize: 48,
        marginBottom: theme.spacing.sm,
    },
    emptyText: {
        fontSize: theme.fontSize.md,
        color: theme.colors.gray[500],
    },
    errorText: {
        fontSize: theme.fontSize.md,
        color: theme.colors.gray[600],
    },
    bottomBar: {
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        borderTopWidth: 1,
        borderTopColor: theme.colors.gray[200],
        backgroundColor: theme.colors.white,
    },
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
});