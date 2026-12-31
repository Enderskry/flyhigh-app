// src/utils/refereeStorage.ts
// Score de l'arbitre gardé sur le téléphone tant que le serveur ne l'a pas reçu.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SetScore } from '@/types';

const key = (matchId: string) => `referee_${matchId}`;

export const refereeStorage = {
  async get(matchId: string): Promise<SetScore[] | null> {
    const stored = await AsyncStorage.getItem(key(matchId));
    return stored ? JSON.parse(stored) : null;
  },
  set: (matchId: string, sets: SetScore[]) => AsyncStorage.setItem(key(matchId), JSON.stringify(sets)),
  clear: (matchId: string) => AsyncStorage.removeItem(key(matchId)),
};
