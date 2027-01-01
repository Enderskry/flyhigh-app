// src/services/push.ts
// Notifications du téléphone. La base les envoie, l'appli donne seulement son adresse (jeton).
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { supabase } from './supabase';

export interface PushData {
  type?: string;
  tournament_id?: string;
  team_id?: string;
}

// Appli ouverte : le message s'affiche déjà en direct dans l'appli
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

let currentToken: string | null = null;

/** Demande l'autorisation si besoin, puis enregistre ce téléphone pour le compte connecté. */
export async function registerPush(): Promise<void> {
  // Android n'affiche la demande d'autorisation qu'une fois le canal créé
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Matchs, équipes et tournois',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (!granted && canAskAgain) ({ granted } = await Notifications.requestPermissionsAsync());
  if (!granted) return;

  const { data } = await Notifications.getExpoPushTokenAsync({
    projectId: Constants.expoConfig?.extra?.eas?.projectId,
  });
  const { error } = await supabase.rpc('register_push_token', { p_token: data });
  if (error) throw error;
  currentToken = data;
}

/** À appeler avant la déconnexion : ce téléphone ne reçoit plus rien pour ce compte. */
export async function unregisterPush(): Promise<void> {
  if (!currentToken) return;
  const { error } = await supabase.rpc('unregister_push_token', { p_token: currentToken });
  if (error) throw error;
  currentToken = null;
}

/** Notification touchée, y compris celle qui a ouvert l'appli. Renvoie la fonction qui arrête l'écoute. */
export function onPushOpened(open: (data: PushData) => void): () => void {
  const handle = (response: Notifications.NotificationResponse | null) => {
    if (!response) return;
    Notifications.clearLastNotificationResponse();
    open((response.notification.request.content.data ?? {}) as PushData);
  };
  handle(Notifications.getLastNotificationResponse());
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  return () => subscription.remove();
}
