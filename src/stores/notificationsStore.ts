// src/stores/notificationsStore.ts
import { create } from 'zustand';
import { notificationsService } from '@/services/notifications';
import { Notification } from '@/types';

interface NotificationsState {
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  fetch: (userId: string) => Promise<void>;
  markAllRead: (userId: string) => Promise<void>;
  reset: () => void;
}

const countUnread = (notifications: Notification[]) => notifications.filter((n) => !n.is_read).length;

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  loading: false,

  fetch: async (userId) => {
    set({ loading: true });
    try {
      const notifications = await notificationsService.getMine(userId);
      set({ notifications, unreadCount: countUnread(notifications) });
    } finally {
      set({ loading: false });
    }
  },

  // Les notifications gardent leur repère « non lue » à l'écran jusqu'au prochain chargement
  markAllRead: async (userId) => {
    if (get().unreadCount === 0) return;
    await notificationsService.markAllRead(userId);
    set({ unreadCount: 0 });
  },

  reset: () => set({ notifications: [], unreadCount: 0, loading: false }),
}));
