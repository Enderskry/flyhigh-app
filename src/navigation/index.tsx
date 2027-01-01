// src/navigation/index.tsx
import React from 'react';
import { NavigationContainer, LinkingOptions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Home, Trophy, User, Building, PlusCircle, QrCode } from 'lucide-react-native';
import { Platform } from 'react-native';
import { COLORS, SCREEN_NAMES } from '@/utils/constants';
import { useState, useEffect, useRef } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { authService } from '@/services/auth';
import { PushData, onPushOpened, registerPush } from '@/services/push';
import { openNotification } from './openNotification';

// Screens  Joueur
import LoginScreen from '@/screens/auth/LoginScreen';
import RegisterScreen from '@/screens/auth/RegisterScreen';
import HomeScreen from '@/screens/home/HomeScreen';
import MyTournamentsScreen from '@/screens/tournament/MyTournamentsScreen';
import ProfileScreen from '@/screens/profile/ProfileScreen';
import CreateTeamScreen from '@/screens/team/CreateTeamScreen';
import JoinTeamScreen from '@/screens/team/JoinTeamScreen';
import TeamDetailScreen from '@/screens/team/TeamDetailScreen';
import TournamentDetailScreen from '@/screens/tournament/TournamentDetailScreen';

// Screens Club
import ClubHomeScreen from '@/screens/club/ClubHomeScreen';
import CreateTournamentScreen from '@/screens/club/CreateTournamentScreen';
import ClubTournamentDetailScreen from '@/screens/club/ClubTournamentDetailScreen';
import ClubMatchManagementScreen from '@/screens/club/ClubMatchManagementScreen';
import TournamentMatchesScreen from '@/screens/tournament/TournamentMatchesScreen';
import EditProfileScreen from '@/screens/profile/EditProfileScreen';
import TeamSearchScreen from '@/screens/tournament/TeamSearchScreen';
import RefereeScreen from '@/screens/referee/RefereeScreen';
import NotificationsScreen from '@/screens/notifications/NotificationsScreen';

import { useAuthStore } from '@/stores/authStore';

export type RootStackParamList = {
  TournamentDetail: { tournamentId: string };
  ClubMatchManagement: { tournamentId: string };
  TournamentMatches: { tournamentId: string; teamId: string };
  TeamSearch: { tournamentId: string };
  Referee: { matchId: string };
  EditProfile: undefined;
};

const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['flyhigh://'],
  config: {
    screens: {
      TournamentDetail: 'tournament/:tournamentId',
    },
  },
};

const navigationRef = createNavigationContainerRef<any>();

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();


// Bottom Tabs Joueur (4 tabs)
function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.gray[400],
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          position: 'absolute',
        },
        tabBarIconStyle: {
          height: '100%',
          width: '100%',
        },
      }}
    >
      <Tab.Screen
        name={SCREEN_NAMES.HOME}
        component={HomeScreen}
        options={{
          tabBarAccessibilityLabel: 'Accueil',
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name={SCREEN_NAMES.MY_TOURNAMENTS}
        component={MyTournamentsScreen}
        options={{
          tabBarAccessibilityLabel: 'Mes tournois',
          tabBarIcon: ({ color, size }) => <Trophy color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name={SCREEN_NAMES.JOIN_TEAM}
        component={JoinTeamScreen}
        options={{
          tabBarAccessibilityLabel: 'Rejoindre une équipe',
          tabBarIcon: ({ color, size }) => <QrCode color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name={SCREEN_NAMES.PROFILE}
        component={ProfileScreen}
        options={{
          tabBarAccessibilityLabel: 'Profil',
          tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}

// Navigation principale
export function AppNavigation() {
  const { session } = useAuthStore();
  const user = session?.user;
  // Résultat gardé avec l'id du compte : il ne vaut que pour ce compte
  const [checked, setChecked] = useState<{ userId: string; isClub: boolean } | null>(null);

  useEffect(() => {
    if (!user) {
      setChecked(null);
      return;
    }

    let cancelled = false;
    authService
      .isClubAccount(user)
      .catch((error) => {
        console.error('Erreur check club:', error);
        return user.user_metadata?.user_type === 'club';
      })
      .then((isClub) => {
        if (!cancelled) setChecked({ userId: user.id, isClub });
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const loading = !!user && checked?.userId !== user.id;
  const isClub = !!checked?.isClub;

  // Notification touchée : gardée jusqu'à ce que les écrans du compte soient prêts
  const opened = useRef<PushData | null>(null);
  const ready = !!user && !loading;
  const openPending = () => {
    if (!opened.current || !ready || !navigationRef.isReady()) return;
    openNotification(navigationRef.navigate as any, opened.current);
    opened.current = null;
  };
  const latestOpenPending = useRef(openPending);
  latestOpenPending.current = openPending;

  useEffect(() => onPushOpened((data) => {
    opened.current = data;
    latestOpenPending.current();
  }), []);

  useEffect(() => {
    if (!ready) return;
    latestOpenPending.current();
    registerPush().catch((error) => console.error('Erreur notifications du téléphone :', error));
  }, [ready, user?.id]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer ref={navigationRef} linking={linking} onReady={openPending}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!session ? (
          <>
            <Stack.Screen name={SCREEN_NAMES.LOGIN} component={LoginScreen} />
            <Stack.Screen name={SCREEN_NAMES.REGISTER} component={RegisterScreen} />
          </>
        ) : (
          <>
            {/* Club → ClubTabs, Joueur → MainTabs */}
            <Stack.Screen
              name="Tabs"
              component={isClub ? ClubTabs : MainTabs}
            />

            <Stack.Screen name="TournamentDetail" component={TournamentDetailScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="CreateTeam" component={CreateTeamScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="TeamDetail" component={TeamDetailScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="ClubTournamentDetail" component={ClubTournamentDetailScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="ClubMatchManagement" component={ClubMatchManagementScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="TournamentMatches" component={TournamentMatchesScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="TeamSearch" component={TeamSearchScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="Referee" component={RefereeScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name={SCREEN_NAMES.NOTIFICATIONS} component={NotificationsScreen} options={{ headerShown: false, presentation: 'card' }} />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ headerShown: false, presentation: 'card' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
// Bottom Tabs CLUB (nouveau)
function ClubTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.gray[400],
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          position: 'absolute',
        },
        tabBarIconStyle: {
          height: '100%',
          width: '100%',
        },
      }}
    >
      <Tab.Screen
        name="ClubHome"
        component={ClubHomeScreen}
        options={{
          tabBarAccessibilityLabel: 'Mes tournois',
          tabBarIcon: ({ color, size }) => <Building color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name="CreateTournament"
        component={CreateTournamentScreen}
        options={{
          tabBarAccessibilityLabel: 'Créer un tournoi',
          tabBarIcon: ({ color, size }) => <PlusCircle color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name="ClubProfile"
        component={ProfileScreen}
        options={{
          tabBarAccessibilityLabel: 'Profil',
          tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}

