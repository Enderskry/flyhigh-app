// App.tsx
import './src/polyfills'; // DOIT être le premier import — polyfills Hermes/React Native
import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppNavigation } from './src/navigation';
import { useAuthStore } from './src/stores/authStore';
import { authService } from './src/services/auth';
import { notificationsService } from './src/services/notifications';
import { useNotificationsStore } from './src/stores/notificationsStore';
import Toast from 'react-native-toast-message';
import { CheckCircle, XCircle, Info } from 'lucide-react-native';
import { View, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';


const toastConfig = {
  success: ({ text1, text2 }: any) => (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#FFFFFF',
      paddingVertical: 16,
      paddingHorizontal: 20,
      borderRadius: 16,
      marginHorizontal: 20,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 12,
      elevation: 8,
      borderLeftWidth: 4,
      borderLeftColor: '#10B981',
    }}>
      <CheckCircle size={28} color="#10B981" style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{
          color: '#1F2937',
          fontWeight: '700',
          fontSize: 16,
          marginBottom: 2,
        }}>
          {text1}
        </Text>
        {text2 && (
          <Text style={{ color: '#6B7280', fontSize: 14 }}>
            {text2}
          </Text>
        )}
      </View>
    </View>
  ),

  error: ({ text1, text2 }: any) => (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#FFFFFF',
      paddingVertical: 16,
      paddingHorizontal: 20,
      borderRadius: 16,
      marginHorizontal: 20,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 12,
      elevation: 8,
      borderLeftWidth: 4,
      borderLeftColor: '#EF4444',
    }}>
      <XCircle size={28} color="#EF4444" style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{
          color: '#1F2937',
          fontWeight: '700',
          fontSize: 16,
          marginBottom: 2,
        }}>
          {text1}
        </Text>
        {text2 && (
          <Text style={{ color: '#6B7280', fontSize: 14 }}>
            {text2}
          </Text>
        )}
      </View>
    </View>
  ),

  info: ({ text1, text2 }: any) => (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#FFFFFF',
      paddingVertical: 16,
      paddingHorizontal: 20,
      borderRadius: 16,
      marginHorizontal: 20,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 12,
      elevation: 8,
      borderLeftWidth: 4,
      borderLeftColor: '#3B82F6',
    }}>
      <Info size={28} color="#3B82F6" style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{
          color: '#1F2937',
          fontWeight: '700',
          fontSize: 16,
          marginBottom: 2,
        }}>
          {text1}
        </Text>
        {text2 && (
          <Text style={{ color: '#6B7280', fontSize: 14 }}>
            {text2}
          </Text>
        )}
      </View>
    </View>
  ),
};


export default function App() {
  const { setSession, setProfile, setLoading } = useAuthStore();
  const userId = useAuthStore((state) => state.user?.id);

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

  // Notifications en direct, tant qu'un compte est connecté
  useEffect(() => {
    if (!userId) return;
    const { fetch, reset } = useNotificationsStore.getState();
    const refresh = () => fetch(userId).catch((error) => console.error('Erreur notifications :', error));

    refresh();
    const unsubscribe = notificationsService.subscribe(userId, (added) => {
      refresh();
      if (added) Toast.show({ type: 'info', text1: added.title, text2: added.message });
    });

    return () => {
      unsubscribe();
      reset();
    };
  }, [userId]);

  return (
    <>
      <StatusBar style="auto" />
      <AppNavigation />
      <Toast config={toastConfig} />
      {/* {process.env.NODE_ENV === "development" && <Agentation endpoint="http://localhost:8081"
        onSessionCreated={(sessionId) => {
          console.log("Session started:", sessionId);
        }} />} */}

    </>
  );
}