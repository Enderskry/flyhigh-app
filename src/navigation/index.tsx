// src/navigation/index.tsx
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Home, Trophy, User } from 'lucide-react-native';
import { Platform } from 'react-native';
import { COLORS, SCREEN_NAMES } from '@/utils/constants';

// Screens
import LoginScreen from '@/screens/auth/LoginScreen';
import RegisterScreen from '@/screens/auth/RegisterScreen';
import HomeScreen from '@/screens/home/HomeScreen';
import MyTournamentsScreen from '@/screens/tournament/MyTournamentsScreen';
import ProfileScreen from '@/screens/profile/ProfileScreen';
import CreateTeamScreen from '@/screens/team/CreateTeamScreen';
import TeamDetailScreen from '@/screens/team/TeamDetailScreen';
import TournamentDetailScreen from '@/screens/tournament/TournamentDetailScreen';

import { useAuthStore } from '@/stores/authStore';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// Bottom Tabs (3 tabs uniquement)
function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.gray[400],
        headerShown: false,
        tabBarStyle: {
          borderTopWidth: 1,
          borderTopColor: COLORS.gray[200],
          paddingTop: 8,
          paddingBottom: Platform.OS === 'android' ? 12 : 8, // ← Plus d'espace sur Android
          height: Platform.OS === 'android' ? 70 : 60, // ← Tab bar plus haute sur Android
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name={SCREEN_NAMES.HOME}
        component={HomeScreen}
        options={{
          title: 'Accueil',
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name={SCREEN_NAMES.MY_TOURNAMENTS}
        component={MyTournamentsScreen}
        options={{
          title: 'Mes Tournois',
          tabBarIcon: ({ color, size }) => <Trophy color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name={SCREEN_NAMES.PROFILE}
        component={ProfileScreen}
        options={{
          title: 'Profil',
          tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}

// Navigation principale
export function AppNavigation() {
  const { session } = useAuthStore();

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!session ? (
          // Non connecté : Auth screens
          <>
            <Stack.Screen name={SCREEN_NAMES.LOGIN} component={LoginScreen} />
            <Stack.Screen name={SCREEN_NAMES.REGISTER} component={RegisterScreen} />
          </>
        ) : (
          // Connecté : App screens
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} />

            {/* TournamentDetail avec header React Navigation désactivé */}
            <Stack.Screen
              name="TournamentDetail"
              component={TournamentDetailScreen}
              options={{
                headerShown: false, // ← Désactivé car TournamentDetailScreen a son propre header
                presentation: 'card',
              }}
            />

            {/* CreateTeam avec header React Navigation désactivé */}
            <Stack.Screen
              name="CreateTeam"
              component={CreateTeamScreen}
              options={{
                headerShown: false, // ← Désactivé car CreateTeamScreen a son propre header
                presentation: 'card',
              }}
            />

            {/* TeamDetail avec header React Navigation désactivé */}
            <Stack.Screen
              name="TeamDetail"
              component={TeamDetailScreen}
              options={{
                headerShown: false, // ← Désactivé si TeamDetailScreen a son propre header
                presentation: 'card',
              }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}