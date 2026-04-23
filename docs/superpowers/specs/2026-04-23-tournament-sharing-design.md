# Design — Partage de tournois (Deep Linking)
*Semaine 6 — Étape 3 | flyhigh-app*

## Objectif

Permettre à un joueur de partager un tournoi via la feuille de partage native iOS/Android. Le destinataire ouvre un lien qui, si l'app est installée, ouvre directement la page du tournoi dans FlyHigh ; sinon, affiche une page web avec les infos du tournoi et un lien de téléchargement.

---

## Architecture

```
[TournamentDetailScreen]
    ↓ Share.share()
[Native share sheet iOS/Android]
    ↓ lien partagé
[Supabase Edge Function /functions/v1/tournament?id=xxx]
    ↓ HTML page → window.location = 'flyhigh://tournament/xxx'
[App — NavigationContainer linking config]
    ↓ route match
[TournamentDetailScreen avec le bon tournamentId]
```

### Composants impliqués

| Fichier | Changement |
|---|---|
| `app.json` | Ajout `scheme: "flyhigh"` + intent filters Android |
| `src/navigation/index.tsx` | Config `linking` dans `NavigationContainer` |
| `src/screens/tournament/TournamentDetailScreen.tsx` | Bouton partage + `Share.share()` |
| `supabase/functions/tournament/index.ts` | Nouvelle Edge Function (HTML page) |

**Nouvelles dépendances npm :** aucune. `Share` vient de React Native core, `expo-linking` est inclus dans Expo SDK 54.

---

## Section 1 — Configuration deep link

### `app.json`

```json
{
  "expo": {
    "scheme": "flyhigh",
    "android": {
      "intentFilters": [
        {
          "action": "VIEW",
          "data": [{ "scheme": "flyhigh" }],
          "category": ["BROWSABLE", "DEFAULT"]
        }
      ]
    }
  }
}
```

### `src/navigation/index.tsx`

```ts
const linking = {
  prefixes: ['flyhigh://'],
  config: {
    screens: {
      TournamentDetail: 'tournament/:tournamentId',
    },
  },
};

<NavigationContainer linking={linking}>
```

Quand l'OS reçoit `flyhigh://tournament/abc123`, React Navigation intercepte, extrait `tournamentId = "abc123"` et navigue vers `TournamentDetailScreen` sans code custom dans les screens.

---

## Section 2 — Bouton partage (`TournamentDetailScreen`)

Icône `Share2` de `lucide-react-native` placée dans la barre de titre, à droite du bouton retour. Visible uniquement quand `tournament` est chargé.

```ts
import { Share } from 'react-native';
import { Share2 } from 'lucide-react-native';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

const handleShare = async () => {
  const url = `${SUPABASE_URL}/functions/v1/tournament?id=${tournamentId}`;
  await Share.share({
    message: `Rejoins le tournoi "${tournament?.title}" sur FlyHigh ! ${url}`,
    url, // iOS affiche l'URL séparément du message
  });
};
```

---

## Section 3 — Supabase Edge Function

**Chemin :** `supabase/functions/tournament/index.ts`

**Comportement :**
1. Reçoit `?id=<tournamentId>` en query param
2. Lit le tournoi dans la table `tournaments` via Supabase client
3. Si tournoi introuvable → retourne une page 404 simple
4. Sinon → retourne une page HTML avec :
   - Les infos du tournoi (titre, date, lieu, format, type)
   - Un script JS qui tente `window.location = 'flyhigh://tournament/<id>'` immédiatement
   - Après 2 secondes, affiche un bloc fallback avec :
     - Bouton "Ouvrir dans FlyHigh" (lien `flyhigh://tournament/<id>`)
     - Liens App Store / Google Play (placeholders jusqu'à publication)

**Variables d'environnement** (disponibles nativement dans Supabase Edge Functions) :
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

**Layout de la page web :**
```
┌────────────────────────────────┐
│  🏐 FlyHigh                    │
│                                │
│  [Nom du tournoi]              │
│  📅 [Date]  📍 [Lieu]          │
│  👥 [Format]  🏆 [Type]        │
│                                │
│  [Bouton: Ouvrir dans FlyHigh] │
│                                │
│  Pas encore l'app ?            │
│  App Store · Google Play       │
└────────────────────────────────┘
```

---

## Flux complet

1. Joueur ouvre `TournamentDetailScreen` pour le tournoi `abc123`
2. Tape le bouton partage → share sheet native avec le message + lien `https://[projet].supabase.co/functions/v1/tournament?id=abc123`
3. Destinataire **avec l'app** : ouvre le lien → navigateur → Edge Function → JS redirect vers `flyhigh://tournament/abc123` → app s'ouvre sur le bon tournoi
4. Destinataire **sans l'app** : ouvre le lien → navigateur → Edge Function → page avec infos + lien téléchargement affiché après 2s

---

## Hors périmètre

- Universal Links iOS / App Links Android (nécessite un domaine)
- Partage depuis `ClubTournamentDetailScreen`
- Statistiques de partage
- Shortening d'URL
