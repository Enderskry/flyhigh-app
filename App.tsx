// App.tsx
import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppNavigation } from './src/navigation';
import { useAuthStore } from './src/stores/authStore';
import { authService } from './src/services/auth';
import Toast from 'react-native-toast-message';

export default function App() {
  const { setSession, setProfile, setLoading } = useAuthStore();

  useEffect(() => {
    // Écouter les changements d'authentification
    const { data: authListener } = authService.onAuthStateChange(
      async (session) => {
        setSession(session);
        
        if (session?.user) {
          try {
            const profile = await authService.getProfile(session.user.id);
            setProfile(profile);
          } catch (error) {
            console.error('Error fetching profile:', error);
          }
        } else {
          setProfile(null);
        }
        
        setLoading(false);
      }
    );

    return () => {
      authListener?.subscription.unsubscribe();
    };
  }, []);

  return (
    <>
      <StatusBar style="auto" />
      <AppNavigation />
      <Toast />
    </>
  );
}