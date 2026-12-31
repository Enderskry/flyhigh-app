// src/components/ui/NotificationBell.tsx
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Bell } from 'lucide-react-native';
import { useNotificationsStore } from '@/stores/notificationsStore';
import { SCREEN_NAMES } from '@/utils/constants';
import { theme } from '@/styles/theme';

export default function NotificationBell() {
  const navigation = useNavigation<any>();
  const unreadCount = useNotificationsStore((state) => state.unreadCount);

  return (
    <TouchableOpacity
      style={styles.button}
      onPress={() => navigation.navigate(SCREEN_NAMES.NOTIFICATIONS)}
      accessibilityRole="button"
      accessibilityLabel={unreadCount > 0 ? `Notifications, ${unreadCount} non lues` : 'Notifications'}
    >
      <Bell size={24} color={theme.colors.gray[800]} />
      {unreadCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#c62828',
  },
  badgeText: { color: theme.colors.white, fontSize: theme.fontSize.xs, fontWeight: theme.fontWeight.bold },
});
