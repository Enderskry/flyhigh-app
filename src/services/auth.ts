// src/services/auth.ts
import { supabase } from './supabase';

export interface SignUpData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  userType: 'player' | 'club';
}

export interface SignInData {
  email: string;
  password: string;
}

export const authService = {
  // Inscription
  async signUp(data: SignUpData) {
    const { email, password, firstName, lastName, userType } = data;
    
    // 1. Créer l'utilisateur dans Auth
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName,
          last_name: lastName,
          user_type: userType,
        },
      },
    });

    if (authError) throw authError;

    // 2. Créer le profil
    if (authData.user) {
      const { error: profileError } = await supabase
        .from('profiles')
        .insert({
          id: authData.user.id,
          email,
          user_type: userType,
          first_name: firstName,
          last_name: lastName,
        });

      if (profileError) throw profileError;
    }

    return authData;
  },

  // Connexion
  async signIn(data: SignInData) {
    const { email, password } = data;
    
    const { data: authData, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) throw error;
    return authData;
  },

  // Déconnexion
  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  // Récupérer le profil
  async getProfile(userId: string) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) throw error;
    return data;
  },

  // Écouter les changements d'auth
  onAuthStateChange(callback: (session: any) => void) {
    return supabase.auth.onAuthStateChange((_event, session) => {
      callback(session);
    });
  },
};