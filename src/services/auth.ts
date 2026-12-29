// src/services/auth.ts
import type { User } from '@supabase/supabase-js';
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
    
    if (userType === 'club') {
      const { data: sameName, error: nameError } = await supabase
        .from('clubs')
        .select('id')
        .eq('club_name', firstName)
        .limit(1);

      if (nameError) throw nameError;
      if (sameName && sameName.length > 0) throw new Error('Ce nom de club est déjà utilisé');
    }

    // Créer l'utilisateur dans Auth (le trigger crée automatiquement le profil).
    // La fiche du club est créée par isClubAccount(), appelé dès l'ouverture de la session.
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

    return authData;
  },

  /**
   * Indique si le compte est un club, en créant sa fiche si elle n'existe pas encore
   * (première connexion, ou création échouée lors de l'inscription).
   */
  async isClubAccount(user: User): Promise<boolean> {
    const { first_name, last_name, user_type } = user.user_metadata ?? {};

    const { data: clubs, error } = await supabase
      .from('clubs')
      .select('id')
      .eq('user_id', user.id)
      .limit(1);

    // Pas de réseau : se fier au type choisi à l'inscription
    if (error) return user_type === 'club';
    if (clubs && clubs.length > 0) return true;
    if (user_type !== 'club') return false;

    const { error: clubError } = await supabase
      .from('clubs')
      .insert({
        user_id: user.id,
        club_name: first_name,
        description: 'Nouveau club',
        address: 'À définir', // L'user pourra modifier ça plus tard
        city: last_name,
        postal_code: null,
        latitude: 43.6108, // Coordonnées par défaut (Montpellier)
        longitude: 3.8767,
        contact_email: user.email,
        contact_phone: null,
        social_links: {},
        is_verified: false,
      });

    if (clubError) console.error('Erreur création club:', clubError);
    return true;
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