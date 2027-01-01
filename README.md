# 🏐 FlyHigh

[![CI](https://github.com/Enderskry/flyhigh-app/actions/workflows/ci.yml/badge.svg)](https://github.com/Enderskry/flyhigh-app/actions/workflows/ci.yml)

Application mobile de gestion de tournois de volley (beach, green et salle).
Les **clubs** créent et pilotent leurs tournois ; les **joueurs** s'inscrivent en équipe et suivent leurs matchs.

<p>
  <img src="docs/screenshots/accueil.png" width="200" alt="Liste des tournois" />
  <img src="docs/screenshots/detail.png" width="200" alt="Détail d'un tournoi" />
  <img src="docs/screenshots/inscription.png" width="200" alt="Inscription d'une équipe" />
  <img src="docs/screenshots/poules.png" width="200" alt="Poules, scores et classements" />
</p>

*Captures de la version web, avec des données de démonstration.*

## Essayer l'application

📱 **[Télécharger l'APK Android](https://github.com/Enderskry/flyhigh-app/releases/latest/download/flyhigh.apk)**

Ouvrir le lien sur un téléphone Android, autoriser l'installation depuis cette source, puis créer un compte joueur ou club dans l'application.

## Fonctionnalités

**Joueurs**
- Recherche de tournois, filtres par type et par catégorie
- Inscription avec une équipe existante ou nouvelle
- Invitation des coéquipiers par code ou QR code
- Suivi des poules et des matchs, avec actualisation en temps réel
- Profil avec statistiques et historique des tournois

**Clubs**
- Création de tournois
- Génération de poules équilibrées et du calendrier des matchs
- Matchs en 1 set ou en 2 sets gagnants, scores et classements
- Tableau final de 4, 8 ou 16 équipes avec consolante, ou poules de reclassement
- Planning par terrain, avec arbitrage réparti entre les équipes et gestion des retards
- Classement final
- Tableau de score géant pour l'équipe qui arbitre, avec score en direct, même après une coupure réseau
- Recherche d'équipe par tournoi : joueurs seuls, équipes incomplètes, regroupement par le club
- Notifications dans l'application : horaires, adversaires et résultats pour les joueurs, inscriptions et scores des arbitres pour les clubs
- Notifications sur le téléphone, avec un rappel 15 minutes avant chaque match (Android)
- Désinscription d'une équipe par son capitaine, tant que les poules ne sont pas faites
- Partage d'un tournoi par lien, avec ouverture dans l'application

## Stack technique

| Domaine | Technologies |
|---|---|
| Application | React Native 0.81, Expo 54, React 19, TypeScript |
| Navigation | React Navigation 7 |
| État | Zustand |
| Backend | Supabase : PostgreSQL, Auth, Storage, Realtime, Edge Functions |

## Points techniques

- **Génération des matchs** : chaque équipe affronte toutes celles de sa poule, avec un ordre qui évite autant que possible plus de deux matchs consécutifs par équipe ([`matches.ts`](src/services/matches.ts)).
- **Tableau final** : têtes de série, équipes d'une même poule séparées au premier tour, passage automatique au tour suivant dans une seule transaction SQL ([`bracket.ts`](src/services/bracket.ts)).
- **Finalisation relançable** : après une erreur, elle peut être relancée sans compter deux fois les statistiques.
- **Règles garanties par la base** : limite de places, champs protégés et codes d'invitation privés sont gérés par des triggers et des règles RLS ([`migrations`](supabase/migrations)).
- **Temps réel** : les abonnements Supabase Realtime actualisent les matchs et les membres d'une équipe.
- **Deux parcours** : la navigation s'adapte au compte, joueur ou club ([`navigation`](src/navigation/index.tsx)).

## Lancer le projet

Prérequis : Node.js, npm et un projet Supabase.

```bash
npm install
cp .env.example .env   # puis renseigner les deux variables
npm start
```

`npm run android`, `npm run ios` et `npm run web` ciblent directement une plateforme.

> Seules les dernières migrations sont versionnées dans `supabase/migrations`. Le schéma initial ne l'est pas encore : un projet Supabase vide ne suffit pas pour faire fonctionner l'application.

## Tests

```bash
npm run typecheck   # types
npm test            # tests unitaires
```

Les tests couvrent les poules, les sets, le tableau final, le planning, les classements, la finalisation, les inscriptions et les comptes club. Les fonctions SQL sont testées sur un Postgres embarqué (PGlite). La CI lance tout à chaque push et compile l'application pour Android et le web.

## Structure

```text
src/
├── components/   Composants réutilisables
├── navigation/   Onglets joueur et club, liens profonds
├── screens/      Écrans par domaine
├── services/     Accès à Supabase et logique métier
├── stores/       Stores Zustand
└── types/        Types partagés
supabase/functions/   Edge Function de partage
supabase/migrations/  Évolutions de la base
docs/                 Page web de partage (GitHub Pages)
```

## À venir

- Tests des écrans et déploiement continu
- Schéma initial de la base versionné
- Réinitialisation du mot de passe
- Amélioration de l'accessibilité
