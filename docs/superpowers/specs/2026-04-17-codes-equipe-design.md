# Design : Codes d'Équipe Partageables

**Date :** 2026-04-17  
**Statut :** Approuvé

---

## Objectif

Permettre à un capitaine de générer un code à 6 caractères pour son équipe. Les autres joueurs utilisent ce code (saisie manuelle ou scan QR) pour rejoindre l'équipe sans intervention manuelle du capitaine.

---

## Contraintes

- Pas de limite de membres — une équipe peut avoir plus ou moins de joueurs que le format du tournoi
- Un joueur peut rejoindre une équipe à n'importe quel moment (avant ou pendant le tournoi)
- Seuls les utilisateurs connectés peuvent rejoindre via code
- Le code est valide indéfiniment

---

## Base de Données

### Modification

```sql
ALTER TABLE teams ADD COLUMN invite_code VARCHAR(6) UNIQUE;
```

`team_members` existe déjà avec `id`, `team_id`, `user_id`, `role` (captain/player), `is_active`, `joined_at`. Aucune création nécessaire.

---

## Service — `src/services/teams.ts`

Nouveau fichier dédié aux opérations équipe (distinct de `tournaments.ts`).

### `generateInviteCode(teamId: string): Promise<string>`

Génère un code 6 chars alphanumériques majuscules aléatoire. Tente l'`UPDATE` sur `teams`. En cas de violation de contrainte UNIQUE, régénère et réessaie (max 5 tentatives). Retourne le code enregistré.

Probabilité de collision : < 0.0001% — les retries sont du code défensif, en pratique toujours 1 seule tentative.

### `joinTeamByCode(code: string): Promise<{ team: Team; alreadyMember: boolean }>`

1. Cherche `teams` par `invite_code` (insensible à la casse)
2. Vérifie si l'utilisateur est déjà dans `team_members` pour cette équipe
3. Si non : insère dans `team_members` avec `role: 'player'`, `is_active: true`
4. Retourne l'équipe + flag `alreadyMember`

### `getTeamWithMembers(teamId: string): Promise<{ players: TeamPlayer[]; members: TeamMemberWithProfile[] }>`

Fetche en parallèle :
- `team_players` (noms texte libres)
- `team_members` avec join sur `profiles` (`first_name`, `last_name`, `avatar_url`)

---

## Packages à installer

```bash
npx expo install react-native-svg react-native-qrcode-svg
npx expo install expo-camera
npx expo install expo-clipboard
npx expo install expo-sharing
```

---

## Écrans & Navigation

### `TeamDetailScreen` — modifications

Section "Code équipe" visible uniquement pour le capitaine (`team.captain_id === currentUserId`) :

- Si `invite_code` existe : affiche le code en grand + QR code (`react-native-qrcode-svg`) + bouton Copier + bouton Partager (share sheet natif via `expo-sharing`)
- Si pas encore de code : bouton "Générer un code"

Section "Joueurs" : affiche les deux listes fusionnées :
- `team_players` — nom texte avec icône neutre
- `team_members` — prénom/nom du profil avec badge "Membre app"

### `JoinTeamScreen` — nouvel écran

Flow :
1. Champ texte (auto-uppercase) pour saisir le code + bouton Valider
2. Bouton "Scanner un QR code" → ouvre `expo-camera` en mode scan plein écran
3. Après code valide → aperçu de l'équipe (nom, niveau, nombre de membres) + bouton "Rejoindre"
4. Si déjà membre → message "Vous êtes déjà dans cette équipe"
5. Toast succès/erreur

### Navigation

`MainTabs` (joueurs) passe de 3 à 4 onglets :

| Onglet | Icône | Écran |
|---|---|---|
| Accueil | `Home` | `HomeScreen` |
| Mes tournois | `Calendar` | `MyTournamentsScreen` |
| Rejoindre | `QrCode` | `JoinTeamScreen` |
| Profil | `User` | `ProfileScreen` |

`JoinTeamScreen` ajouté au stack principal dans `navigation/index.tsx`.

---

## Types TypeScript à ajouter (`src/types/index.ts`)

```ts
export interface TeamMemberWithProfile extends TeamMember {
  profiles: Pick<Profile, 'first_name' | 'last_name' | 'avatar_url'>;
}
```

`TeamMember` et `TeamPlayer` existent déjà.

---

## Ce qui ne change pas

- `CreateTeamScreen` — le code est généré après la création (pas pendant), via `generateInviteCode` appelé une fois l'équipe créée
- `team_players` — inchangé, les noms texte restent valides
- Vue Club — non concernée
