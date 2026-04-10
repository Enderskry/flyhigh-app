# Semaine 5 — Matchs & Brackets

**Date :** 2026-04-10  
**Projet :** FlyHigh — React Native / Expo / Supabase

---

## Contexte

FlyHigh permet aux clubs de créer et gérer des tournois de volley amateur. La Semaine 5 introduit la gestion des matchs avec un format **poules → reclassement** (2 phases), courant dans les tournois amateurs.

---

## Format de tournoi

### Phase 1 — Poules initiales
- Les équipes inscrites sont réparties en poules (groupes)
- Répartition automatique par défaut (peut être ajustée manuellement par le club)
- Chaque poule joue en round-robin (chaque équipe affronte toutes les autres de sa poule)
- 1 set par match, format **21 points sec** (premier à 21 gagne)

### Phase 2 — Reclassement
- Une fois tous les matchs Phase 1 terminés, le club génère la Phase 2
- Les équipes sont regroupées selon leur classement général Phase 1 :
  - Poule 1 : rangs 1 à N (les meilleures équipes)
  - Poule 2 : rangs N+1 à 2N, etc.
- Format de score selon l'importance de la poule :
  - Poules hautes (classement final) : **25 points avec écart de 2**
  - Poules basses : **25 points sec**
- Le club configure le `score_format` par poule lors de la génération

### Classement dans une poule
1. Victoires (décroissant)
2. En cas d'égalité → points totaux gagnés (décroissant)

---

## Base de données

### Nouvelle table `pools`
| Colonne | Type | Description |
|---|---|---|
| `id` | uuid | Clé primaire |
| `tournament_id` | uuid | FK → tournaments |
| `phase` | int (1\|2) | Phase du tournoi |
| `pool_name` | text | Nom de la poule (ex: "A", "B", "C") |
| `pool_rank_start` | int | Rang de départ (ex: 1, 6, 11) |
| `score_format` | text | `'21_sec'` \| `'25_sec'` \| `'25_advantage'` |
| `created_at` | timestamp | — |

### Table `matches` — colonnes ajoutées
| Colonne | Type | Description |
|---|---|---|
| `pool_id` | uuid | FK → pools |
| `score_format` | text | `'21_sec'` \| `'25_sec'` \| `'25_advantage'` |

> Les colonnes existantes (`match_type`, `round_number`, etc.) sont conservées.

### Table `match_teams` — usage
- `score_set1` : score du set unique
- `final_score` = `score_set1`
- `is_winner` : calculé lors de la sauvegarde du score
- `score_set2` et `score_set3` non utilisés (1 set par match)

---

## Types TypeScript (`src/types/index.ts`)

```ts
export type ScoreFormat = '21_sec' | '25_sec' | '25_advantage';

export interface Pool {
  id: string;
  tournament_id: string;
  phase: 1 | 2;
  pool_name: string;
  pool_rank_start: number;
  score_format: ScoreFormat;
  created_at: string;
}

// Ajouts sur Match (existant) :
// + pool_id?: string
// + score_format?: ScoreFormat
```

---

## Couche données (`src/services/matches.ts`)

Nouveau service avec les fonctions suivantes :

| Fonction | Description |
|---|---|
| `generatePools(tournamentId, phase, teams[])` | Crée les poules et répartit les équipes |
| `generateMatches(poolId)` | Génère les matchs round-robin d'une poule |
| `saveScore(matchId, scoreA, scoreB)` | Sauvegarde le score, calcule `is_winner` |
| `getPoolStandings(poolId)` | Classement d'une poule (victoires → points) |
| `getGeneralStandings(tournamentId)` | Classement général après Phase 1 |
| `generatePhase2(tournamentId)` | Crée les poules Phase 2 selon classement général |

**Pas de nouveau store Zustand** — données chargées localement dans les écrans via `useState` + `useEffect`, cohérent avec le pattern existant du projet.

---

## Écrans

### Côté Club

#### `ClubMatchManagementScreen`
- **Accès** : bouton "Gérer les matchs" dans `ClubTournamentDetailScreen`
- **Navigation params** : `{ tournamentId }`
- **Onglets internes** : Phase 1 / Phase 2
- **Contenu par phase** :
  - Liste des poules
  - Par poule : liste des matchs + classement en temps réel
  - Bouton "Générer les matchs" (round-robin auto ou ajout manuel)
- **Modal `ScoreEntryModal`** : tap sur un match → saisie du score des 2 équipes → validation
  - Le classement se recalcule automatiquement après chaque sauvegarde
  - Correction possible (re-tap sur le match)
- **Bouton "Générer Phase 2"** : visible uniquement quand tous les matchs Phase 1 ont un score

### Côté Joueur

#### `TournamentMatchesScreen`
- **Accès** : bouton "Voir les matchs" dans `TournamentDetailScreen`
- **Navigation params** : `{ tournamentId, teamId }`
- **Affichage selon l'état du tournoi** :
  - Phase 1 en cours : ses matchs dans sa poule + classement de sa poule
  - Phase 1 terminée : classement général (tous les participants, rang 1 à N)
  - Phase 2 disponible : ses matchs Phase 2 + classement de sa nouvelle poule

---

## Navigation (`src/navigation/index.tsx`)

Deux nouvelles routes à ajouter :

```ts
ClubMatchManagement: { tournamentId: string }
TournamentMatches: { tournamentId: string; teamId: string }
```

---

## Ce qui n'est pas dans le scope

- Notifications push lors de la publication des matchs
- Export PDF du tableau de résultats
- Gestion des forfaits
- Plus de 2 phases
