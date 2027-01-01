import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createFetch } from './fetchWithTimeout';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
// 🔍 DEBUG : Afficher les variables
console.log('Supabase URL:', supabaseUrl);
console.log('Supabase Key exists:', !!supabaseAnonKey);

// ⚠️ Vérifier qu'elles ne sont pas undefined
if (!supabaseUrl || !supabaseAnonKey) {
  console.error('❌ ERREUR: Variables Supabase manquantes !');
  console.error('URL:', supabaseUrl);
  console.error('Key:', supabaseAnonKey ? 'Existe' : 'Manquante');
}
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: { fetch: createFetch() },
});

// En arrière-plan, Android peut couper un renouvellement de session en cours : on le met en pause
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Compte connecté, lu sur le téléphone. La base vérifie de toute façon chaque requête. */
export async function getCurrentUser() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user ?? null;
}
