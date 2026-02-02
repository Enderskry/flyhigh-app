import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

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
});