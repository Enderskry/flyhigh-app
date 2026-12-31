// src/screens/notifications/NotificationsScreen.tsx
import React, { useCallback } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { AlarmClock, ArrowLeft, Bell, CalendarClock, ClipboardCheck, Swords, Trophy, UserMinus, UserPlus, Users } from 'lucide-react-native';
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import Toast from 'react-native-toast-message';
import { useAuthStore } from '@/stores/authStore';
import { useNotificationsStore } from '@/stores/notificationsStore';
import { openNotification } from '@/navigation/openNotification';
import { Notification, NotificationType } from '@/types';
import { theme } from '@/styles/theme';
import { commonStyles } from '@/styles/commonStyles';

const ICONS: Partial<Record<NotificationType, typeof Bell>> = {
  schedule: CalendarClock,
  next_match: Swords,
  result: Trophy,
  team_search: UserPlus,
  match_soon: AlarmClock,
  registration: UserPlus,
  tournament_full: Users,
  withdrawal: UserMinus,
  referee_score: ClipboardCheck,
};

export default function NotificationsScreen({ navigation }: any) {
  const userId = useAuthStore((state) => state.user?.id);
  const isClub = useAuthStore((state) => state.user?.user_metadata?.user_type === 'club');
  const { notifications, loading, fetch, markAllRead } = useNotificationsStore();

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      await fetch(userId);
      await markAllRead(userId);
    } catch (error) {
      console.error('Erreur notifications :', error);
      Toast.show({ type: 'error', text1: 'Erreur de chargement', position: 'bottom' });
    }
  }, [userId, fetch, markAllRead]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = ({ metadata, notification_type }: Notification) =>
    openNotification(navigation.navigate, { ...metadata, type: notification_type });

  return (
    <SafeAreaView style={commonStyles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel="Retour">
          <ArrowLeft size={24} color={theme.colors.gray[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading && notifications.length > 0} onRefresh={load} />}
        renderItem={({ item }) => {
          const Icon = ICONS[item.notification_type] ?? Bell;
          return (
            <TouchableOpacity style={[styles.item, !item.is_read && styles.itemUnread]} onPress={() => open(item)}>
              <Icon size={22} color={theme.colors.primary} />
              <View style={styles.itemBody}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.message}>{item.message}</Text>
                <Text style={styles.date}>
                  {formatDistanceToNow(new Date(item.created_at), { addSuffix: true, locale: fr })}
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={loading
          ? <ActivityIndicator size="large" color={theme.colors.primary} style={styles.empty} />
          : (
            <View style={styles.empty}>
              <Bell size={40} color={theme.colors.gray[400]} />
              <Text style={styles.emptyTitle}>Rien de nouveau</Text>
              <Text style={styles.emptyText}>
                {isClub
                  ? 'Tu seras prévenu ici des inscriptions à tes tournois et des scores envoyés par les arbitres.'
                  : 'Tu seras prévenu ici pour tes horaires, tes adversaires et tes résultats.'}
              </Text>
            </View>
          )}
      />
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
  headerTitle: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  list: { padding: theme.spacing.lg, gap: theme.spacing.sm },
  item: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.gray[200],
    backgroundColor: theme.colors.white,
  },
  itemUnread: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '10' },
  itemBody: { flex: 1, gap: 2 },
  title: { fontSize: theme.fontSize.md, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  message: { fontSize: theme.fontSize.sm, color: theme.colors.gray[700] },
  date: { fontSize: theme.fontSize.xs, color: theme.colors.gray[600] },
  empty: { alignItems: 'center', gap: theme.spacing.sm, paddingTop: 80 },
  emptyTitle: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  emptyText: { fontSize: theme.fontSize.sm, color: theme.colors.gray[600], textAlign: 'center' },
});
