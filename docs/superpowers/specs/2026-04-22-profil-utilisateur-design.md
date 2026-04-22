# Design Spec — Profil Utilisateur (Semaine 6, Étape 2)

**Date :** 2026-04-22
**Statut :** Approuvé

---

## Contexte

Le `ProfileScreen` actuel affiche des infos basiques (nom, email, date d'inscription) avec des stats hardcodées à 0 et un avatar générique. Cette étape ajoute : avatar modifiable, édition du profil, vraies statistiques Supabase, et historique des tournois.

---

## Architecture

Deux écrans :

1. **`ProfileScreen`** (existant, refonte) — vue en lecture seule
2. **`EditProfileScreen`** (nouveau) — formulaire d'édition plein écran

Navigation : `ProfileScreen` → bouton "Modifier le profil" → `EditProfileScreen` (push dans le stack existant).

---

## ProfileScreen (refonte)

### Avatar
- Si `profile.avatar_url` est défini : afficher la photo via `<Image>`
- Sinon : cercle coloré avec les initiales (ex. `"AM"` pour Alec Martin), couleur dérivée du nom

### En-tête
- Nom complet (prénom + nom)
- Badge rôle : `👤 Joueur` ou `🏢 Club`
- Badge niveau de jeu (joueurs uniquement) : Débutant / Intermédiaire / Avancé / Expert — visible seulement si défini
- Bouton `✏️ Modifier le profil` → navigue vers `EditProfileScreen`

### Section Statistiques (joueurs uniquement)
Trois chiffres affichés en grille horizontale, données réelles depuis Supabase :

| Stat | Source |
|------|--------|
| Tournois joués | `registrations` où `user_id` via `team_members`, statut confirmé |
| Victoires (🥇) | `standings` rang = 1 sur tournois terminés |
| Podiums (top 3) | `standings` rang ≤ 3 sur tournois terminés |

### Section Historique des tournois (joueurs uniquement)
- 5 derniers tournois auxquels l'utilisateur a participé
- Chaque ligne : nom du tournoi, date, nom de l'équipe, médaille (🥇🥈🥉) ou classement ("4e")
- Cliquable → navigue vers `TournamentDetailScreen` avec le `tournamentId`
- Si aucun tournoi : message vide "Aucun tournoi pour l'instant"

### Bouton déconnexion
- Conservé en bas de l'écran, style actuel inchangé

---

## EditProfileScreen (nouveau)

### Layout
Écran plein avec header de navigation (← Modifier le profil), scrollable, bouton "Enregistrer" fixe en bas.

### Section avatar
- Cercle avatar en haut (même rendu que ProfileScreen)
- Icône 📷 superposée en bas à droite
- Tap → `expo-image-picker` → sélection galerie → upload vers Supabase Storage bucket `avatars`
- Chemin fichier : `avatars/{user_id}.jpg`
- Mise à jour de `profiles.avatar_url` après upload
- Affichage d'un ActivityIndicator pendant l'upload

### Formulaire
Champs éditables :

| Champ | Type | Validation |
|-------|------|-----------|
| Prénom | TextInput | Requis, non vide |
| Nom | TextInput | Requis, non vide |
| Niveau de jeu | Sélecteur 4 boutons | Optionnel (joueurs uniquement) |

Sélecteur niveau : rangée de 4 boutons-toggle — `Débutant`, `Intermédiaire`, `Avancé`, `Expert`. Un seul actif à la fois, style filled/outlined.

### Enregistrement
- Bouton "Enregistrer les modifications" fixe en bas
- `UPDATE profiles SET first_name, last_name, skill_level WHERE id = user_id`
- Toast succès / erreur
- Retour automatique vers ProfileScreen après succès
- Bouton désactivé si aucune modification détectée

---

## Migration Supabase

### Colonne `skill_level` sur `profiles`
```sql
ALTER TABLE profiles
ADD COLUMN skill_level TEXT CHECK (skill_level IN ('beginner', 'intermediate', 'advanced', 'expert'));
```

### Bucket Storage `avatars`
- Créer le bucket `avatars` dans Supabase Storage
- Policy lecture publique : `SELECT` pour tous
- Policy écriture : `INSERT` / `UPDATE` uniquement pour `auth.uid() = owner`
- (Action manuelle dans le dashboard Supabase)

---

## Nouveaux types TypeScript

```typescript
// Ajout dans src/types/index.ts
type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

// Extension de Profile (champ existant avatar_url déjà présent)
interface Profile {
  // ... champs existants ...
  skill_level?: SkillLevel;
}

interface TournamentHistoryEntry {
  tournament_id: string;
  tournament_name: string;
  tournament_date: string;
  team_name: string;
  rank: number; // classement final
}

interface PlayerStats {
  tournamentsPlayed: number;
  victories: number;
  podiums: number;
}
```

---

## Nouveaux fichiers et modifications

| Fichier | Action |
|---------|--------|
| `src/screens/profile/ProfileScreen.tsx` | Refonte (stats réelles, historique, avatar, bouton édition) |
| `src/screens/profile/EditProfileScreen.tsx` | Nouveau |
| `src/services/profileService.ts` | Nouveau (updateProfile, uploadAvatar, getPlayerStats, getTournamentHistory) |
| `src/navigation/index.tsx` | Ajouter `EditProfile` dans `RootStackParamList` et le stack |
| `src/types/index.ts` | Ajouter `SkillLevel`, `TournamentHistoryEntry`, `PlayerStats` |

---

## Ce qui est hors scope

- Bio / description libre
- Partage de profil
- Statistiques Club (non demandées)
- Notifications push liées au profil
- Édition de l'email (géré par Supabase Auth)
