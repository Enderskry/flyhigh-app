// src/components/ui/LoadError.tsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WifiOff } from 'lucide-react-native';
import Button from '@/components/ui/Button';
import { theme } from '@/styles/theme';

export default function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.container}>
      <WifiOff size={40} color={theme.colors.gray[400]} />
      <Text style={styles.title}>Chargement impossible</Text>
      <Text style={styles.text}>Vérifie ta connexion, puis réessaie.</Text>
      <Button title="Réessayer" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.sm, padding: theme.spacing.lg },
  title: { fontSize: theme.fontSize.lg, fontWeight: theme.fontWeight.bold, color: theme.colors.gray[900] },
  text: { fontSize: theme.fontSize.md, color: theme.colors.gray[600], textAlign: 'center', marginBottom: theme.spacing.sm },
});
