# Design : Affichage des poules pour les joueurs

**Date :** 2026-04-17  
**Statut :** Approuvé

---

## Objectif

Les joueurs doivent pouvoir voir dans quelle poule ils sont assignés directement depuis l'écran de détail d'un tournoi, sans avoir à naviguer vers "Voir mes matchs".

---

## Changements

### 1. Nommage des poules — chiffres au lieu de lettres

**Fichier :** `src/services/matches.ts`

`getPoolName(i)` passe de `String.fromCharCode(65 + i)` (→ "A", "B"...) à `String(i + 1)` (→ "1", "2"...).

Impact : toutes les poules générées après ce changement utilisent des chiffres. `TournamentMatchesScreen` affichera "Phase 1 — Poule 1" au lieu de "Phase 1 — Poule A".

---

### 2. Nouvelle méthode de service

**Fichier :** `src/services/matches.ts`

```ts
getTeamPoolAssignments(tournamentId: string): Promise<Record<string, string>>
```

- Fetche les `pools` de phase 1 pour le tournoi
- Joint avec `pool_teams` pour mapper chaque `team_id` vers son `pool_name`
- Retourne `{}` si aucune poule n'est générée (pas d'erreur)

---

### 3. TournamentDetailScreen — state + chargement

**Fichier :** `src/screens/tournament/TournamentDetailScreen.tsx`

Nouveau state :
```ts
const [poolAssignments, setPoolAssignments] = useState<Record<string, string>>({});
```

Dans `loadTournament()`, appel en parallèle :
```ts
const [data, assignments] = await Promise.all([
  tournamentsService.getTournamentById(tournamentId),
  matchesService.getTeamPoolAssignments(tournamentId),
]);
setPoolAssignments(assignments);
```

---

### 4. TournamentDetailScreen — affichage

**Bandeau "Ma poule"** (conditionnel) :
- S'affiche entre la description et la section Informations
- Condition : `userTeamId && poolAssignments[userTeamId]`
- UI : fond `primary + '15'`, texte "Vous êtes en **Poule {N}**", icône 🏐

**Badges dans la liste des équipes inscrites** :
- À côté de chaque équipe, si `poolAssignments[reg.team_id]` existe, afficher un badge "Poule {N}"
- Style : fond `primary + '15'`, texte `primary`, même style que les badges de niveau existants

**Comportement si poules non générées :**  
`poolAssignments` est `{}` → ni bandeau ni badges n'apparaissent, l'écran est identique à aujourd'hui.

---

## Ce qui ne change pas

- `TournamentMatchesScreen` — déjà fonctionnel, juste le nom de poule passe en chiffre
- `ClubTournamentDetailScreen` — non concerné
- La logique de génération de poules — inchangée sauf le nommage
