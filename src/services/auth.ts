// src/services/auth.ts
import { supabase } from './supabase';

export interface SignUpData {
  email: string;
  password: string;
  firstName: string; // ← Contient SOIT prénom (joueur) SOIT nom du club (club)
  lastName: string; // ← Contient SOIT nom (joueur) SOIT ville (club)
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
    
    // 1. Créer l'utilisateur dans Auth (le trigger crée automatiquement le profil)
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
    if (!authData.user) throw new Error('Erreur lors de la création du compte');

    // 2. Si c'est un club, créer une entrée dans la table clubs
    if (userType === 'club') {      
      const { error: clubError } = await supabase
        .from('clubs')
        .insert({
          user_id: authData.user.id,
          club_name: firstName,
          description: 'Nouveau club',
          address: 'À définir', // L'user pourra modifier ça plus tard
          city: lastName,
          postal_code: null,
          latitude: 43.6108, // Coordonnées par défaut (Montpellier)
          longitude: 3.8767,
          contact_email: email,
          contact_phone: null,
          social_links: {},
          is_verified: false,
        });

      if (clubError) {
        console.error('Erreur création club:', clubError);
        // On ne throw pas l'erreur pour ne pas bloquer l'inscription
        // L'user pourra réessayer de créer son club plus tard
      }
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