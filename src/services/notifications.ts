// src/services/notifications.ts
import { supabase } from './supabase';
import { Notification } from '@/types';

export const notificationsService = {
  /** Dernières notifications de l'utilisateur connecté. */
  async getMine(userId: string): Promise<Notification[]> {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;
    return (data ?? []) as Notification[];
  },

  async markAllRead(userId: string): Promise<void> {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) throw error;
  },

  /** Écoute les changements ; renvoie la fonction qui arrête l'écoute. */
  subscribe(userId: string, onChange: (added: Notification | null) => void): () => void {
    const channel = supabase
      .channel(`notifications_${userId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}`,
      }, (payload) => onChange(payload.new as Notification))
      .subscribe((status) => {
        // Après une coupure, on relit ce qui a pu être manqué
        if (status === 'SUBSCRIBED') onChange(null);
      });
    return () => { supabase.removeChannel(channel); };
  },
};
