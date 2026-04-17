# Affichage Poules Joueurs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Afficher le numéro de poule de chaque équipe dans `TournamentDetailScreen` — un bandeau pour l'équipe connectée et un badge sur chaque équipe inscrite.

**Architecture:** Changement du nommage (lettres → chiffres) dans `matchesService`, ajout d'une méthode `getTeamPoolAssignments`, puis consommation dans `TournamentDetailScreen` via un state `poolAssignments`.

**Tech Stack:** React Native, Supabase, TypeScript

---

## File Map

| Fichier | Rôle |
|---|---|
| `src/services/matches.ts` | Changer `getPoolName` + ajouter `getTeamPoolAssignments` |
| `src/screens/tournament/TournamentDetailScreen.tsx` | Nouveau state, chargement, bandeau, badges |

---

### Task 1 : Changer le nommage des poules (lettres → chiffres)

**Files:**
- Modify: `src/services/matches.ts:6`

- [ ] **Étape 1 : Ouvrir `src/services/matches.ts` et localiser `getPoolName`**

La fonction est à la ligne 5-7 :
```ts
function getPoolName(index: number): string {
  return String.fromCharCode(65 + index); // A, B, C...
}
```

- [ ] **Étape 2 : Remplacer par des chiffres**

```ts
function getPoolName(index: number): string {
  return String(index + 1); // 1, 2, 3...
}
```

- [ ] **Étape 3 : Vérifier visuellement**

Dans `TournamentMatchesScreen`, le titre affichera désormais "Phase 1 — Poule 1" au lieu de "Phase 1 — Poule A". Pas de build cassé attendu.

- [ ] **Étape 4 : Commit**

```bash
git add src/services/matches.ts
git commit -m "feat: nommage des poules en chiffres (1, 2, 3...)"
```

---

### Task 2 : Ajouter `getTeamPoolAssignments` dans matchesService

**Files:**
- Modify: `src/services/matches.ts`

- [ ] **Étape 1 : Localiser la fin de l'objet `matchesService` dans `src/services/matches.ts`**

Chercher la dernière méthode de l'objet avant le `}` de fermeture.

- [ ] **Étape 2 : Ajouter la méthode**

Insérer avant le `};` de fermeture de `matchesService` :

```ts
  async getTeamPoolAssignments(tournamentId: string): Promise<Record<string, string>> {
    const { data: pools, error: poolsError } = await supabase
      .from('pools')
      .select('id, pool_name')
      .eq('tournament_id', tournamentId)
      .eq('phase', 1);

    if (poolsError || !pools || pools.length === 0) return {};

    const assignments: Record<string, string> = {};

    for (const pool of pools) {
      const { data: ptRows, error: ptError } = await supabase
        .from('pool_teams')
        .select('team_id')
        .eq('pool_id', pool.id);

      if (ptError || !ptRows) continue;

      for (const row of ptRows) {
        assignments[row.team_id] = pool.pool_name;
      }
    }

    return assignments;
  },
```

- [ ] **Étape 3 : Vérifier que TypeScript ne remonte pas d'erreur**

```bash
npx tsc --noEmit
```

Sortie attendue : aucune erreur liée à ce fichier.

- [ ] **Étape 4 : Commit**

```bash
git add src/services/matches.ts
git commit -m "feat: ajouter getTeamPoolAssignments dans matchesService"
```

---

### Task 3 : Consommer `poolAssignments` dans `TournamentDetailScreen`

**Files:**
- Modify: `src/screens/tournament/TournamentDetailScreen.tsx`

- [ ] **Étape 1 : Ajouter l'import de `matchesService`**

En haut du fichier, après l'import de `tournamentsService` (ligne ~27) :

```ts
import { matchesService } from '@/services/matches';
```

- [ ] **Étape 2 : Ajouter le state `poolAssignments`**

Après le state `userTeamId` (ligne ~36) :

```ts
const [poolAssignments, setPoolAssignments] = useState<Record<string, string>>({});
```

- [ ] **Étape 3 : Charger les assignations en parallèle dans `loadTournament`**

Remplacer le début de `loadTournament` :

```ts
const loadTournament = async () => {
  try {
    const [data, assignments] = await Promise.all([
      tournamentsService.getTournamentById(tournamentId),
      matchesService.getTeamPoolAssignments(tournamentId),
    ]);
    setTournament(data);
    setPoolAssignments(assignments);
```

Le reste de la fonction (`supabase.auth.getUser()` etc.) reste identique.

- [ ] **Étape 4 : Commit intermédiaire**

```bash
git add src/screens/tournament/TournamentDetailScreen.tsx
git commit -m "feat: charger poolAssignments dans TournamentDetailScreen"
```

---

### Task 4 : Afficher le bandeau "Vous êtes en Poule N"

**Files:**
- Modify: `src/screens/tournament/TournamentDetailScreen.tsx`

- [ ] **Étape 1 : Ajouter le bandeau dans le JSX**

Dans le `<ScrollView>`, après le bloc `{tournament.description && ...}` (section description, vers ligne ~198) et **avant** le bloc `{/* Infos principales */}`, insérer :

```tsx
{/* Bandeau Ma Poule */}
{userTeamId && poolAssignments[userTeamId] && (
  <View style={styles.myPoolBanner}>
    <Text style={styles.myPoolText}>
      🏐 Vous êtes en{' '}
      <Text style={styles.myPoolBold}>Poule {poolAssignments[userTeamId]}</Text>
    </Text>
  </View>
)}
```

- [ ] **Étape 2 : Ajouter les styles**

Dans `StyleSheet.create({...})`, après `description:` :

```ts
myPoolBanner: {
  marginHorizontal: theme.spacing.lg,
  marginBottom: theme.spacing.lg,
  backgroundColor: theme.colors.primary + '15',
  borderRadius: theme.borderRadius.lg,
  paddingVertical: theme.spacing.md,
  paddingHorizontal: theme.spacing.lg,
  borderWidth: 1,
  borderColor: theme.colors.primary + '30',
},
myPoolText: {
  fontSize: theme.fontSize.md,
  color: theme.colors.primary,
},
myPoolBold: {
  fontWeight: theme.fontWeight.bold,
  color: theme.colors.primary,
},
```

- [ ] **Étape 3 : Tester manuellement**

- Ouvrir un tournoi où les poules sont générées et où l'équipe connectée est inscrite → bandeau visible
- Ouvrir un tournoi sans poules générées → bandeau absent
- Ouvrir un tournoi où l'équipe n'est pas inscrite → bandeau absent

- [ ] **Étape 4 : Commit**

```bash
git add src/screens/tournament/TournamentDetailScreen.tsx
git commit -m "feat: bandeau 'Vous êtes en Poule N' dans TournamentDetailScreen"
```

---

### Task 5 : Afficher les badges de poule dans la liste des équipes

**Files:**
- Modify: `src/screens/tournament/TournamentDetailScreen.tsx`

- [ ] **Étape 1 : Modifier le rendu de chaque équipe inscrite**

Localiser le `tournament.registrations.map((reg) => ...)` (vers ligne ~343). Remplacer le contenu du `<View key={reg.id} style={styles.teamItem}>` par :

```tsx
<View key={reg.id} style={styles.teamItem}>
  <Text style={styles.teamName}>{reg.teams?.team_name || 'Équipe sans nom'}</Text>
  <View style={styles.teamBadges}>
    {reg.teams?.team_level && (
      <View style={styles.levelBadge}>
        <Text style={styles.levelText}>{getLevelLabel(reg.teams.team_level)}</Text>
      </View>
    )}
    {poolAssignments[reg.team_id] && (
      <View style={styles.poolBadge}>
        <Text style={styles.poolBadgeText}>Poule {poolAssignments[reg.team_id]}</Text>
      </View>
    )}
  </View>
</View>
```

- [ ] **Étape 2 : Ajouter les styles**

Dans `StyleSheet.create({...})`, après `levelText:` :

```ts
teamBadges: {
  flexDirection: 'row',
  gap: theme.spacing.xs,
  alignItems: 'center',
},
poolBadge: {
  backgroundColor: theme.colors.primary + '15',
  paddingHorizontal: theme.spacing.sm,
  paddingVertical: 4,
  borderRadius: theme.borderRadius.sm,
},
poolBadgeText: {
  fontSize: theme.fontSize.xs,
  fontWeight: theme.fontWeight.semibold,
  color: theme.colors.primary,
},
```

- [ ] **Étape 3 : Tester manuellement**

- Tournoi avec poules générées → badges "Poule 1", "Poule 2" visibles à côté des noms d'équipes
- Tournoi sans poules → liste identique à avant, aucun badge

- [ ] **Étape 4 : Commit final**

```bash
git add src/screens/tournament/TournamentDetailScreen.tsx
git commit -m "feat: badges de poule dans la liste des équipes inscrites"
```
