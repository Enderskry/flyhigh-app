# Tournament Sharing (Deep Linking) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre de partager un tournoi via la share sheet native ; le lien ouvre l'app directement sur la page du tournoi, ou une page web de fallback si l'app n'est pas installée.

**Architecture:** Scheme custom `flyhigh://` configuré dans app.json + config `linking` dans le NavigationContainer pour router `flyhigh://tournament/:tournamentId` vers `TournamentDetailScreen`. Le lien partagé pointe vers une Supabase Edge Function qui sert une page HTML avec redirect JS vers le scheme custom.

**Tech Stack:** React Native `Share` API, `expo-linking` (inclus SDK 54), Supabase Edge Functions (Deno), Supabase CLI

---

## File Map

| Fichier | Action | Responsabilité |
|---|---|---|
| `app.json` | Modifier | Scheme `flyhigh` + intent filters Android |
| `src/navigation/index.tsx` | Modifier | Config `linking` dans `NavigationContainer` |
| `src/screens/tournament/TournamentDetailScreen.tsx` | Modifier | Bouton Share2 dans le header + handler `Share.share()` |
| `supabase/functions/tournament/index.ts` | Créer | Edge Function : lit le tournoi, sert la page HTML de fallback |

---

## Task 1 : Scheme `flyhigh` dans app.json

**Files:**
- Modify: `app.json`

- [ ] **Step 1 : Ajouter le scheme et les intent filters**

Remplacer le contenu de `app.json` par :

```json
{
  "expo": {
    "name": "flyhigh-app",
    "slug": "flyhigh-app",
    "version": "1.0.0",
    "scheme": "flyhigh",
    "orientation": "portrait",
    "icon": "./assets/icon.png",
    "userInterfaceStyle": "light",
    "newArchEnabled": true,
    "splash": {
      "image": "./assets/splash-icon.png",
      "resizeMode": "contain",
      "backgroundColor": "#ffffff"
    },
    "ios": {
      "supportsTablet": true
    },
    "android": {
      "adaptiveIcon": {
        "foregroundImage": "./assets/adaptive-icon.png",
        "backgroundColor": "#ffffff"
      },
      "edgeToEdgeEnabled": true,
      "predictiveBackGestureEnabled": false,
      "intentFilters": [
        {
          "action": "VIEW",
          "data": [{ "scheme": "flyhigh" }],
          "category": ["BROWSABLE", "DEFAULT"]
        }
      ]
    },
    "web": {
      "favicon": "./assets/favicon.png"
    }
  }
}
```

- [ ] **Step 2 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Expected : aucune erreur (app.json n'est pas typechecké, étape de sanity check).

- [ ] **Step 3 : Commit**

```bash
git add app.json
git commit -m "feat: ajouter scheme flyhigh et intent filters Android"
```

---

## Task 2 : Config `linking` dans NavigationContainer

**Files:**
- Modify: `src/navigation/index.tsx`

- [ ] **Step 1 : Ajouter la config linking avant le composant**

Dans `src/navigation/index.tsx`, ajouter après les imports (avant le premier composant) :

```ts
import { LinkingOptions } from '@react-navigation/native';

const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['flyhigh://'],
  config: {
    screens: {
      TournamentDetail: 'tournament/:tournamentId',
    },
  },
};
```

- [ ] **Step 2 : Passer `linking` au NavigationContainer**

Trouver la ligne :
```tsx
<NavigationContainer>
```

La remplacer par :
```tsx
<NavigationContainer linking={linking}>
```

- [ ] **Step 3 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Expected : aucune erreur nouvelle. `LinkingOptions<RootStackParamList>` typage les screens disponibles — TypeScript confirme que `TournamentDetail` est bien dans `RootStackParamList`.

- [ ] **Step 4 : Commit**

```bash
git add src/navigation/index.tsx
git commit -m "feat: config deep linking flyhigh://tournament/:tournamentId"
```

---

## Task 3 : Bouton partage dans TournamentDetailScreen

**Files:**
- Modify: `src/screens/tournament/TournamentDetailScreen.tsx`

- [ ] **Step 1 : Ajouter les imports**

En haut du fichier, ajouter `Share` dans les imports React Native existants :

```ts
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Share,
} from 'react-native';
```

Ajouter `Share2` dans les imports lucide existants :

```ts
import {
  ArrowLeft,
  Calendar,
  MapPin,
  DollarSign,
  Clock,
  Trophy,
  Info,
  Phone,
  Mail,
  List,
  Share2,
} from 'lucide-react-native';
```

- [ ] **Step 2 : Ajouter le handler `handleShare`**

Dans le composant, après `loadTournament`, ajouter :

```ts
const handleShare = async () => {
  const url = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/tournament?id=${tournamentId}`;
  await Share.share({
    message: `Rejoins le tournoi "${tournament?.title}" sur FlyHigh ! ${url}`,
    url,
  });
};
```

- [ ] **Step 3 : Remplacer le spacer du header par le bouton Share2**

Trouver dans le JSX :
```tsx
<View style={{ width: 40 }} />
```
(c'est le spacer à droite du titre dans la `View style={styles.header}`)

Le remplacer par :
```tsx
<TouchableOpacity
  onPress={handleShare}
  style={styles.backButton}
  disabled={!tournament}
>
  <Share2 size={22} color={tournament ? theme.colors.gray[900] : theme.colors.gray[300]} />
</TouchableOpacity>
```

- [ ] **Step 4 : Vérifier TypeScript**

```bash
npx tsc --noEmit
```

Expected : aucune erreur nouvelle.

- [ ] **Step 5 : Vérifier visuellement**

Lancer `npm start`, ouvrir un tournoi. Le header doit afficher : `←` | `Détail du tournoi` | icône partage. Taper l'icône → share sheet native iOS/Android s'ouvre avec le message et le lien.

- [ ] **Step 6 : Commit**

```bash
git add src/screens/tournament/TournamentDetailScreen.tsx
git commit -m "feat: bouton partage dans TournamentDetailScreen"
```

---

## Task 4 : Supabase Edge Function

**Files:**
- Create: `supabase/functions/tournament/index.ts`

- [ ] **Step 1 : Créer la structure de dossiers**

```bash
mkdir -p supabase/functions/tournament
```

- [ ] **Step 2 : Créer la Edge Function**

Créer `supabase/functions/tournament/index.ts` :

```ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const tournamentId = url.searchParams.get('id');

  if (!tournamentId) {
    return new Response(page404(), {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: tournament, error } = await supabase
    .from('tournaments')
    .select('title, tournament_date, location, format, tournament_type, gender')
    .eq('id', tournamentId)
    .single();

  if (error || !tournament) {
    return new Response(page404(), {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const deepLink = `flyhigh://tournament/${tournamentId}`;
  const dateLabel = tournament.tournament_date
    ? new Date(tournament.tournament_date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  return new Response(pageTournament({ tournament, deepLink, dateLabel }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
});

function pageTournament({ tournament, deepLink, dateLabel }: {
  tournament: { title: string; location?: string; format: string; tournament_type: string; gender: string };
  deepLink: string;
  dateLabel: string;
}) {
  const typeEmoji: Record<string, string> = { beach: '🏖️', green: '🌱', indoor: '🏢' };
  const emoji = typeEmoji[tournament.tournament_type] ?? '🏐';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${tournament.title} — FlyHigh</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f8fafc; color: #1a1a2e; display: flex; justify-content: center; align-items: flex-start; min-height: 100vh; padding: 40px 16px; }
    .card { background: white; border-radius: 16px; padding: 32px 24px; max-width: 400px; width: 100%; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .brand { font-size: 18px; font-weight: 700; color: #6366f1; margin-bottom: 24px; }
    .emoji { font-size: 32px; margin-bottom: 8px; }
    h1 { font-size: 22px; font-weight: 700; margin-bottom: 16px; line-height: 1.3; }
    .meta { display: flex; flex-direction: column; gap: 6px; margin-bottom: 28px; color: #64748b; font-size: 15px; }
    .meta span::before { margin-right: 6px; }
    .btn { display: block; background: #6366f1; color: white; text-align: center; padding: 14px; border-radius: 12px; font-size: 16px; font-weight: 600; text-decoration: none; margin-bottom: 12px; }
    .fallback { display: none; text-align: center; margin-top: 20px; }
    .fallback p { color: #94a3b8; font-size: 14px; margin-bottom: 12px; }
    .store-links { display: flex; justify-content: center; gap: 16px; }
    .store-links a { color: #6366f1; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">🏐 FlyHigh</div>
    <div class="emoji">${emoji}</div>
    <h1>${tournament.title}</h1>
    <div class="meta">
      ${dateLabel ? `<span>📅 ${dateLabel}</span>` : ''}
      ${tournament.location ? `<span>📍 ${tournament.location}</span>` : ''}
      <span>👥 ${tournament.format} · ${tournament.gender === 'mixed' ? 'Mixte' : tournament.gender === 'male' ? 'Masculin' : 'Féminin'}</span>
    </div>
    <a class="btn" href="${deepLink}">Ouvrir dans FlyHigh</a>
    <div class="fallback" id="fallback">
      <p>Pas encore l'application ?</p>
      <div class="store-links">
        <a href="#">App Store</a>
        <a href="#">Google Play</a>
      </div>
    </div>
  </div>
  <script>
    window.location = '${deepLink}';
    setTimeout(function() {
      document.getElementById('fallback').style.display = 'block';
    }, 2000);
  </script>
</body>
</html>`;
}

function page404() {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Tournoi introuvable</title></head><body style="font-family:sans-serif;text-align:center;padding:60px"><h1>🏐</h1><p>Tournoi introuvable.</p></body></html>`;
}
```

- [ ] **Step 3 : Commit**

```bash
git add supabase/functions/tournament/index.ts
git commit -m "feat: Supabase Edge Function tournament — page HTML deep link fallback"
```

---

## Task 5 : Déploiement de la Edge Function

**Prérequis :** Supabase CLI installé. Si ce n'est pas le cas :
```bash
npm install -g supabase
```
Puis se connecter :
```bash
supabase login
```

- [ ] **Step 1 : Initialiser le projet Supabase localement (si pas encore fait)**

```bash
supabase init
```

Si le dossier `supabase/` existait déjà depuis l'étape précédente, cette commande crée seulement le fichier `supabase/config.toml`. Répondre `n` si on te demande de remplacer des fichiers existants.

- [ ] **Step 2 : Lier le projet Supabase**

```bash
supabase link --project-ref exbvfobuwbbgxjulxryi
```

(Le ref est l'identifiant dans l'URL de ton projet Supabase : `https://supabase.com/dashboard/project/exbvfobuwbbgxjulxryi`)

- [ ] **Step 3 : Déployer la fonction**

```bash
supabase functions deploy tournament --no-verify-jwt
```

`--no-verify-jwt` permet d'appeler la fonction sans token d'authentification (lien public partageable).

Expected output :
```
Deployed Function tournament on project exbvfobuwbbgxjulxryi
```

- [ ] **Step 4 : Tester la Edge Function dans le navigateur**

Ouvrir dans un navigateur :
```
https://exbvfobuwbbgxjulxryi.supabase.co/functions/v1/tournament?id=<un-vrai-tournamentId>
```

(Récupérer un `id` réel depuis Supabase Dashboard → Table Editor → `tournaments`)

Expected : page HTML avec le nom du tournoi, date, lieu, bouton "Ouvrir dans FlyHigh".

- [ ] **Step 5 : Tester le deep link dans l'app**

Lancer l'app avec `npm start`. Dans un terminal séparé :

```bash
# iOS Simulator
npx uri-scheme open "flyhigh://tournament/<tournamentId>" --ios

# Android Emulator
npx uri-scheme open "flyhigh://tournament/<tournamentId>" --android
```

Expected : l'app s'ouvre directement sur `TournamentDetailScreen` avec le bon tournoi.

- [ ] **Step 6 : Commit final**

```bash
git add supabase/
git commit -m "feat: déploiement Edge Function tournament + config supabase"
```
