# Voyage dans flyhigh-app

*Rapport narratif technique — Histoire complète du projet*
*Période couverte : 10 avril 2026 → 22 avril 2026*
*Généré le 22 avril 2026*

---

## 1. Genèse du projet

L'histoire de **FlyHigh** ne commence pas vraiment le 10 avril 2026 — elle commence *avant*. Lorsque la première observation est enregistrée dans claude-mem à 22h36 ce soir-là (obs. #1 : *"FlyHigh App — Project Context & Architecture at Week 4"*), le projet est déjà à sa quatrième semaine de développement. Ce détail est révélateur : la mémoire persistante n'a pas capturé la naissance du projet, seulement le moment où elle-même a été mise en service. On entre dans l'histoire de FlyHigh comme on entre dans une pièce de théâtre au milieu du deuxième acte.

Ce que la timeline nous dit de ces origines, c'est que le projet avait déjà une architecture solide : 17 fichiers TSX, une séparation claire entre les rôles Joueur et Club, des services Supabase en place, et des stores Zustand opérationnels. Le problème fondamental que FlyHigh cherchait à résoudre était concret et bien défini : **gérer des tournois de sports de salle** (volley-ball, pétanque) depuis l'organisation jusqu'au score en temps réel, avec deux types d'utilisateurs radicalement différents dans leurs besoins — les clubs qui organisent, les joueurs qui participent.

Les premières décisions techniques avaient donc déjà été prises : Expo/React Native comme cible multiplateforme (iOS + Android + Web), Supabase comme backend-as-a-service avec authentification et temps-réel intégré, Zustand pour la gestion d'état légère, React Navigation en pile unique avec branchement selon le rôle. Ce sont des choix pragmatiques pour un projet mobile sans infrastructure dédiée.

La Semaine 5 marque le vrai point de départ de ce rapport : c'est là que tout s'accélère. La session d'ouverture du 10 avril est entièrement consacrée à la *conception* — un long moment de réflexion collective sur le format de tournoi à implémenter. La question centrale : quel format de poules convient le mieux au volley-ball amateur ? (obs. S3 : *"Tournament app design: pool-based reclassification format explanation"*). La réponse va structurer les 12 jours de développement qui suivent.

---

## 2. Évolution architecturale

### De la conception à l'implémentation (10 avril)

La soirée du 10 avril est une longue session de design (108 observations, 132 minutes). On y voit se cristalliser des décisions architecturales majeures qui vont peser sur toute la suite.

La première est le **format à deux phases** : une Phase 1 en poules (round-robin), suivie d'une Phase 2 de reclassement. Cette décision (obs. #12 : *"Tournament Format: Pool-Based Ranking System"*) implique immédiatement un modèle de données spécifique — les tables `pools`, `pool_teams`, `matches`, `match_teams` — et une logique de génération automatique des matchs dans le service `matchesService`. L'observation #13 (*"Pool Standings Must Auto-Refresh on Score Correction"*) ajoute une contrainte temps-réel dès la conception : les classements doivent se recalculer automatiquement quand un score est corrigé. Ce n'est pas une fonctionnalité secondaire — c'est une exigence centrale.

La deuxième grande décision architecturale concerne la **navigation**. L'observation #16 documente un choix de UI pour les clubs, et #14 marque l'adoption de l'option A pour l'interface de gestion. Mais c'est l'observation S8 qui révèle la vraie difficulté : trois approches de navigation différentes ont été évaluées pour les écrans de tournoi avant d'en choisir une. Le résultat final — un modal stack au-dessus des tabs, avec des écrans `ClubMatchManagementScreen` et `TournamentMatchesScreen` — sera source de complexité pendant plusieurs sessions.

La troisième décision, moins visible mais fondamentale, est l'absence délibérée de Zustand pour les données de matchs (obs. #335 : *"Semaine 5 — Architecture matchs & brackets: no Zustand, local state only"*). Les stores Zustand gèrent les teams et les tournois, mais les matchs sont gérés en état local dans chaque écran. Ce choix sera maintenu jusqu'à la fin — il simplifie la synchronisation, au prix d'une duplication de logique entre `ClubMatchManagementScreen` et `TeamDetailScreen`.

### Le pivot des FK Supabase (15-17 avril)

Un pivot architectural important émerge progressivement à partir du 15 avril : la découverte que les requêtes Supabase sur les matchs nécessitent des **hints de clé étrangère explicites**. L'observation #190 (*"RLS Policy Blocking Match Insert in handleGeneratePhase1"*) marque le premier choc, mais c'est l'obs. #491 (*"Fixed Supabase FK hints in TeamDetailScreen match queries"*) qui révèle que le problème était plus profond — les jointures ambiguës entre `match_teams` et `teams` (plusieurs FK entre les mêmes tables) causaient des erreurs silencieuses ou des données manquantes.

Cette découverte va obliger à retravailler plusieurs fonctions dans `matches.ts` et plusieurs écrans. Le CLAUDE.md finalement créé le 18 avril (obs. #518) documente explicitement cette contrainte : *"Matches queries require explicit FK joins because there are multiple foreign keys between tables — always specify the relation name in Supabase select() calls."*

---

## 3. Percées clés

### La génération de matchs sans conflit consécutif (16 avril)

L'observation #249 (*"Match Generation Constraint: Max 2 Consecutive Matches Per Team"*) marque un moment de sophistication algorithmique. L'algorithme round-robin simple (obs. #250) ne garantissait pas qu'une même équipe ne joue pas trois fois de suite. La solution : une fonction `schedulePairs()` avec un helper `wouldMake3InARow()` (obs. #252) qui réordonne les matchs générés pour respecter la contrainte. C'est un petit algorithme de scheduling discret, élégant dans sa simplicité, intégré dans `matches.ts`.

### La résolution du crash mobile (11 avril)

La saga du crash `pathname` est l'un des moments les plus révélateurs du projet. L'observation #150 identifie deux bugs simultanés : le logout web ne fonctionne pas, et le mobile crashe avec `TypeError: Cannot read property 'pathname' of undefined`. La cause du crash mobile, identifiée à 23h30 (obs. #155-156), est que le moteur JavaScript Hermes d'Android ne dispose pas de l'API `URL` globale utilisée par Supabase. La solution : `react-native-url-polyfill`.

Mais le plus intéressant est la **cascade** de bugs qui suit. Une fois le polyfill installé, un nouveau crash apparaît : `ReferenceError: document not defined` sur Android (obs. #169). Hermes ne connaît pas non plus `document`. La correction (obs. #170-172) mène à une refactorisation propre : extraction de tous les polyfills DOM dans `src/polyfills.ts`, importé en première ligne d'`App.tsx`. Cette architecture deviendra une contrainte documentée dans le CLAUDE.md final.

### L'écran JoinTeam et la découverte des RLS (17 avril)

Le 17 avril à 14h22, une observation surprenante : le QR code pour rejoindre une équipe est bloqué par une politique RLS Supabase (obs. #436 : *"QR Code Team Invite Blocked by Row-Level Security Policy"*). Ce n'est pas un bug de code — c'est une configuration de base de données manquante. La percée est ici conceptuelle : comprendre que Supabase RLS est une couche d'autorisation invisible qui peut silencieusement bloquer des opérations apparemment correctes, sans erreur descriptive.

L'observation #444 documente une autre percée : `TournamentDetailScreen` cherchait les équipes via un champ `user_id` qui n'existait pas — c'était `captain_id`. Un typo de colonne causant des requêtes vides, diagnostiqué via l'obs. #445 (*"Type Definitions Confirm Teams Use captain_id, Not user_id"*).

---

## 4. Rythme de travail

L'analyse des 8 sessions révèle un rythme de développement caractéristique.

**Session 1 — 10 avril, 20h36-22h48 (132 min, 108 obs.)** : Pure conception. Aucune ligne de code écrite, mais la spec complète de la Semaine 5 est rédigée et committée (obs. #20, #22). C'est une session de design disciplinée, avec des décisions architecturales formalisées en observations.

**Session 2 — 11 avril, 20h28-22h09 (101 min, 65 obs.)** : Sprint d'implémentation intense. On crée le worktree git, on ajoute les types TypeScript, on écrit `matchesService`, on crée `ScoreEntryModal`, `ClubMatchManagementScreen`, `TournamentMatchesScreen`. Puis le bug du logout, puis le crash pathname. Une session qui commence comme un sprint de features et finit comme une session de débogage d'urgence.

**Session 3 — 15 avril, 15h52-21h53 (362 min, 58 obs.)** : La session la plus longue en durée — presque 6 heures. C'est une session de polish et de débogage : le toast d'erreur prématuré, les politiques RLS, le rechargement complet au save de score, le score modal asynchrone, le color coding des scores. Six heures sur des détails d'UX, signe que la fonctionnalité de base était posée et qu'on travaillait l'expérience utilisateur.

**Session 4 — 16 avril, 13h35-15h26 (111 min, 62 obs.)** : Sprint de features UI : layout horizontal des matchs, suppression du nom de tournoi en doublon, navigation par swipe entre phases, bouton "Gérer les matchs" fixé en bas d'écran. Une session dense en observations visuelles.

**Session 5 — 17 avril, 08h33-17h19 (526 min, 209 obs.)** : Le marathon. Neuf heures de travail, 209 observations — la session la plus dense de tout le projet. C'est là que la feature complète des codes d'invitation d'équipe (`JoinTeamScreen`, QR codes, clipboard, partage) est conçue, planifiée et implémentée. C'est aussi le jour de la résolution des bugs RLS, du fix `captain_id`, et de l'ajout du temps-réel dans `TeamDetailScreen` et `MyTournamentsScreen`. Une journée héroïque.

**Sessions 6-8 — 18, 19, 22 avril (courtes, 4-51 min)** : Finalisation. La session du 18 (4 minutes !) est entièrement dédiée à la création du `CLAUDE.md` — un signe que le projet voulait capitaliser le contexte accumulé avant qu'il ne s'évapore. Les sessions du 19 et 22 corrigent les derniers bugs temps-réel et font le bilan de la Semaine 6.

---

## 5. Dette technique

### La dette des imports (dès le 11 avril)

L'observation #47 identifie un problème récurrent : `TournamentCard` importe depuis `@/types/tournament` qui n'existe pas. Ce bug TypeScript préexistant traverse *toutes* les sessions — il est mentionné dans les obs. #308, #363, #376 — sans jamais être corrigé dans le fil de la timeline. Ce n'est pas un bug critique (TypeScript le signale mais le bundler continue), mais c'est une dette technique visible à chaque session qui crée du bruit dans les sorties `tsc`.

### Les sous-agents dupliqués (11 avril)

L'obs. #75 note : *"Second Task 3 sub-agent confirmed work already done; redundant dispatch pattern continues"*. Le workflow à sous-agents parallèles utilisé pendant la Semaine 5 (obs. #53 : *"Semaine 5 uses a two-agent implement+review pattern per task"*) souffre d'un problème de coordination : plusieurs sous-agents se voient assigner la même tâche et produisent des commits en double (obs. #365 : *"Duplicate Package Install Commit — Two Commits for Same chore on main"*). La dette n'est pas dans le code mais dans le processus.

### Le fichier effacé (17 avril)

L'obs. #486 est brutale : *"MyTournamentsScreen.tsx accidentally wiped during TeamDetailScreen edit"*. Un sous-agent, en éditant `TeamDetailScreen`, a accidentellement écrasé le contenu de `MyTournamentsScreen.tsx`. La dette technique ici devient une dette de fiabilité du processus. Cet incident illustre les risques d'un workflow multi-agents parallèles sans mécanisme de verrouillage de fichiers.

### L'interface Team dupliquée (17 avril)

L'obs. #373 (*"Duplicate Team Interface Definition in src/types/index.ts"*) et #374 identifient deux déclarations de l'interface `Team` dans le même fichier — l'une avec les champs de base, l'autre avec les champs relationnels. TypeScript fusionne silencieusement ces déclarations (obs. #57), ce qui masque le problème. Cette duplication a été créée lors de l'ajout des types de la Semaine 5 et n'a été repayée que partiellement (obs. #59-63) par un refactoring des interfaces composites.

---

## 6. Défis et sagas de débogage

### La saga des polyfills (11-12 avril)

C'est la saga de débogage la plus longue et la plus instructive du projet. Elle commence innocemment avec un bug de logout web (obs. S20, 23h08 le 11 avril) et se termine deux heures plus tard avec une refactorisation architecturale complète.

**23h08 — Logout web cassé** : L'enquête révèle que `Alert.alert` ne fonctionne pas sur le web (obs. #148). Fix : supprimer la branche `Platform.select`. Simple.

**23h17 — Crash mobile pathname** : Un nouveau bug apparaît sur mobile : `TypeError: Cannot read property 'pathname' of undefined`. L'investigation (obs. #150-154) identifie que Hermes ne supporte pas l'API `URL`. Installation de `react-native-url-polyfill` (obs. #155-156).

**23h39 — Crash TypeScript** : Erreur de module manquant `@/types/tournament` découverte pendant la fix (obs. #165). Ignorée pour le moment.

**00h07 (12 avril) — Crash Android** : Un nouveau crash émerge : `ReferenceError: document not defined` sur Android/Hermes (obs. #169). La solution : un polyfill de `document` global (obs. #170).

**00h09 — Refactorisation** : Plutôt que d'accumuler des polyfills inline dans `App.tsx`, tout est extrait dans `src/polyfills.ts` (obs. #171-172). Cette décision architecturale propre transforme une accumulation de patches en un système pérenne.

Trois bugs différents, deux plateformes différentes, deux heures de débogage, une refactorisation architecturale. La leçon : dans Expo/React Native ciblant simultanément iOS, Android et Web, les différences de moteurs JavaScript (Hermes vs V8 vs JavaScriptCore) peuvent révéler des incompatibilités en cascade.

### La saga RLS + captain_id (17 avril, après-midi)

L'après-midi du 17 avril concentre une série de diagnostics imbriqués qui illustrent parfaitement comment les bugs de base de données peuvent se masquer les uns derrière les autres.

**14h14 — Bug "Équipe sans nom"** : Un nouveau compte voit son tournoi affiché avec l'équipe "Équipe sans nom" (obs. #428-438). Investigation initiale : la requête `getTournamentById` retourne toutes les équipes sans filtre utilisateur (obs. #440 : *"getTournamentById fetches ALL registrations regardless of confirmation status"*).

**14h38 — RLS dupliquées** : En auditant les politiques RLS sur la table `teams`, on découvre des politiques dupliquées et contradictoires (obs. #442). La source est probablement des sessions Supabase précédentes qui ont accumulé des règles.

**14h44 — Mauvais nom de colonne** : La requête dans `TournamentDetailScreen` cherche les équipes via `user_id`, mais le champ correct est `captain_id` (obs. #444-445). Ce bug silencieux retournait systématiquement zéro résultat pour tout utilisateur non-capitaine.

**14h49 — Filtre jointure inefficace** : `getMyRegistrations` utilise un filtre sur une table jointe (`.eq('teams.captain_id', userId)`) qui ne fonctionne pas comme attendu dans Supabase (obs. #451, #460). Fix : restructurer la requête pour filtrer en deux étapes.

**14h52 — Membres d'équipe exclus** : Les membres d'équipe (non-capitaines) ne pouvaient pas voir leurs matchs de tournoi car la détection de `userTeamId` ne cherchait que dans les équipes dont l'utilisateur était capitaine (obs. #453-455). Fix : inclure la table `team_members` dans la logique de détection.

Cinq bugs distincts, tous imbriqués dans la même chaîne fonctionnelle "voir ses matchs de tournoi". Aucun n'était visible de l'extérieur — ils produisaient tous le même symptôme : zéro donnée affichée.

### La saga temps-réel de TeamDetailScreen (17-19 avril)

L'implémentation du temps-réel dans `TeamDetailScreen` est une micro-saga à elle seule. L'obs. #481 ajoute un auto-refresh des matchs via `useFocusEffect`. Mais l'obs. #490-492 révèle que les requêtes échouent silencieusement à cause de hints FK manquants — les données n'arrivent pas du tout au premier chargement. Fix committé (#492).

Puis l'obs. #493 identifie un nouveau problème : les matchs apparaissent vides au premier chargement et ne se remplissent qu'après une refocuslisation de l'écran. Cause : `loadMatches` était appelé *dans* `loadTeamDetails` alors qu'il avait sa propre dépendance asynchrone (obs. #494-496). Fix : extraire `loadMatches` dans son propre `useFocusEffect`.

Le 19 avril, une subscription temps-réel sur `pool_teams` est ajoutée pour afficher automatiquement le nom de la poule (obs. #525-530). Mais l'obs. #541-543 révèle que la subscription ne met pas à jour l'affichage parce que `poolName` n'était pas rechargé lors des événements INSERT sur les matchs. La solution (obs. #544) est contre-intuitive : *supprimer* une subscription séparée et consolider le rechargement dans le hook existant.

---

## 7. Mémoire et continuité

Le système claude-mem a joué un rôle structurant dans ce projet, particulièrement visible dans les moments de transition entre sessions.

### La reprise du 11 avril au soir

L'obs. #109 (*"Session Resume — flyhigh-app Week 5 Match Tasks Incomplete from Previous Day"*) est le premier exemple concret d'utilisation de la mémoire persistante pour reprendre un travail interrompu. L'observation #110 (*"Git State Diverged from Memory — Branch is main, Not feat/semaine5-matchs"*) illustre exactement la valeur ajoutée : la mémoire avait enregistré que le travail était dans un git worktree sur une branche spécifique, permettant de retrouver immédiatement le bon contexte sans explorer manuellement l'état du repo.

### La documentation préventive du 18 avril

La session du 18 avril est exceptionnelle : 4 minutes, 16 observations, un seul but — créer le fichier `CLAUDE.md` (obs. #518). Cette session documente délibérément l'architecture, les alias de paths, les conventions UI, et surtout la contrainte des FK Supabase. C'est une session de *capitalisation de mémoire* : transférer le savoir tacite accumulé en 12 jours vers un document persistant accessible aux sessions futures.

### Le fichier de suivi Semaine 6

L'obs. #553-555 (22 avril) marque la création explicite d'un fichier de suivi `project_semaine6_progress.md` et d'un `MEMORY.md` d'index. Cette infrastructure de mémoire externe, complémentaire à claude-mem, indique une maturité dans la gestion de projet : l'équipe avait appris que la continuité inter-sessions était un actif précieux à entretenir activement.

---

## 8. Économie des tokens & ROI de la mémoire

Voici les résultats des requêtes sur la base de données claude-mem :

### Statistiques brutes

| Métrique | Valeur |
|---|---|
| Total observations enregistrées | 575 |
| Sessions distinctes | 8 |
| Total tokens de découverte (discovery_tokens) | 1 955 376 |
| Moyenne tokens par observation | 3 400,65 |
| Tokens de travail total (depuis la timeline) | 1 669 397 |
| Tokens lus depuis la mémoire | 146 653 |
| Taux d'économie revendiqué | 91 % |

### Top 5 observations les plus précieuses

| Rang | ID | Titre | Discovery Tokens |
|---|---|---|---|
| 1 | #411 | Navigation prop typed — removed `any` | 80 002 |
| 2 | #25 | Semaine 5 Matchs & Brackets — full implementation plan | 57 382 |
| 3 | #356 | Implementation plan: shareable team invite codes with QR | 21 235 |
| 4 | #558 | Semaine 6: Shareable Team Invite Codes with QR Support | 19 264 |
| 5 | #559 | Multiple Realtime Subscriptions and Navigation Fixes | 19 264 |

### Répartition mensuelle

| Mois | Observations | Tokens découverte | Sessions |
|---|---|---|---|
| Avril 2026 | 575 | 1 955 376 | 8 |

*(Tout le projet se concentre sur un seul mois.)*

### Sessions par densité

| Session | Date | Durée | Observations | Tokens/obs (estimé) |
|---|---|---|---|---|
| `96ab0553` | 10 avr. | 132 min | 108 | ~3 400 |
| `d5bd720b` | 11 avr. | 101 min | 65 | ~3 400 |
| `ee70883c` | 15 avr. | 362 min | 58 | ~3 400 |
| `eb20653c` | 16 avr. | 111 min | 62 | ~3 400 |
| `81a656bc` | 17 avr. | 526 min | 209 | ~3 400 |
| `c80e2cfe` | 18 avr. | 4 min | 16 | ~3 400 |
| `62f26ac8` | 19 avr. | 51 min | 37 | ~3 400 |
| `65064a4d` | 22 avr. | 32 min | 21 | ~3 400 |

### Calcul du ROI

La logique ROI de claude-mem repose sur la comparaison entre le coût de *reconstruire* le contexte depuis zéro à chaque session (coût du travail) versus le coût de *lire* le contexte depuis la mémoire.

- **Tokens de travail total** : 1 669 397 — ce que chaque session a coûté en tokens de contexte effectif.
- **Tokens de mémoire lus** : 146 653 — ce que les rappels depuis la base claude-mem ont coûté.
- **Économie brute** : 1 669 397 − 146 653 = **1 522 744 tokens économisés**.
- **Taux d'économie** : 1 522 744 / 1 669 397 ≈ **91 %**.

Pour mettre cela en perspective : sans mémoire persistante, chaque session aurait dû recharger l'intégralité du contexte projet depuis l'historique git et les fichiers sources. Avec 8 sessions et une moyenne de ~208 700 tokens de travail par session, la compression via claude-mem réduit ce coût à ~18 300 tokens de lecture par session — un ratio de compression d'environ 11:1.

L'observation #25 (57 382 tokens) représente à elle seule le plan d'implémentation complet de la Semaine 5 — un document qui, une fois stocké, pouvait être rappelé pour moins de 6 000 tokens au lieu de régénérer 57 000 tokens d'analyse et de planification.

---

## 9. Statistiques de la timeline

### Vue d'ensemble

| Métrique | Valeur |
|---|---|
| Plage de dates | 10 avril → 22 avril 2026 (12 jours) |
| Total observations (timeline) | 514 (575 en base de données) |
| Total sessions | 8 |
| Sessions narratives (S*) | 73 (S1 → S73) |
| Total tokens lus | 146 653 |
| Total tokens de travail | 1 669 397 |

### Répartition par type d'observation

| Type | Nombre | % |
|---|---|---|
| Discovery (🔵) | 282 | 49 % |
| Bugfix (🔴) | 118 | 21 % |
| Feature (🟣) | 95 | 17 % |
| Change (✅) | 56 | 10 % |
| Decision (⚖️) | 14 | 2 % |
| Refactor (🔄) | 8 | 1 % |

### Jours les plus actifs

| Rang | Date | Observations |
|---|---|---|
| 1 | 17 avril 2026 | 209 |
| 2 | 10 avril 2026 | 108 |
| 3 | 11 avril 2026 | 65 |
| 4 | 16 avril 2026 | 62 |
| 5 | 15 avril 2026 | 58 |

### Sessions de débogage les plus longues

La session `ee70883c` (15 avril, 362 minutes) est la plus longue en durée absolue malgré seulement 58 observations — indicateur d'un débogage profond et laborieux sur les politiques RLS et les bugs UX de score. La session `81a656bc` (17 avril, 526 minutes) est la plus longue en volume d'observations (209) et en durée — la journée la plus productive mais aussi la plus chargée.

---

## 10. Leçons et méta-observations

### Le pattern "découverte à 49 %"

La répartition des types d'observations révèle quelque chose de frappant : presque la moitié de toutes les observations sont des *découvertes*. Pas des features, pas des bugs — des *découvertes*. Cela reflète un projet dans lequel l'exploration du terrain (structure de code, comportement Supabase, limites de plateforme) absorbe autant d'énergie que la construction elle-même. Dans un projet React Native ciblant trois plateformes avec un backend-as-a-service, cette proportion est probablement normale — mais elle signifie que la vitesse de développement est fondamentalement limitée par la vitesse de compréhension du système.

### La dette de plateforme est sous-estimée

Le projet ciblait iOS, Android et Web depuis le début, mais les incompatibilités Hermes/Web ont surgi comme des surprises à 23h (11 avril). L'absence de tests automatisés (documentée dans CLAUDE.md : *"No test suite is configured in this project"*) signifie que ces incompatibilités ne sont découvertes que lors des tests manuels en fin de session. Un nouveau développeur devrait investir tôt dans des tests de smoke tests sur les trois plateformes cibles.

### Les FK Supabase : une contrainte à documenter immédiatement

L'observation sur les FK multiples (documentée dans CLAUDE.md) aurait dû être faite dès la conception du schéma. Elle a émergé comme une surprise douloureuse à plusieurs reprises (#190, #491) avant d'être finalement formalisée. Dans tout projet Supabase avec des relations many-to-many complexes, cette contrainte devrait faire partie des premières lignes de documentation.

### Le worktree git comme isolement de feature

L'utilisation d'un git worktree pour la Semaine 5 (obs. #32 : *"Created git worktree for feat/semaine5-matchs"*) était une décision architecturale du workflow de développement. Mais elle a créé une confusion persistante : l'obs. #110 montre qu'une session entière a commencé en croyant travailler sur la bonne branche alors que le repo principal était sur `main`. La leçon : les worktrees sont puissants mais requièrent une discipline de navigation explicite.

### Le 17 avril comme anti-pattern

La session du 17 avril (9 heures, 209 observations) est remarquable par son efficacité brute, mais elle représente aussi un anti-pattern : trop de travail simultané sur trop de domaines différents (invite codes, RLS, temps-réel, navigation, UX). L'accident du fichier `MyTournamentsScreen.tsx` effacé (obs. #486) en est la conséquence directe. Les sessions les plus focalisées (16 avril, 111 minutes sur l'UI) produisent moins d'accidents de collision.

### La mémoire externe comme assurance

La création du `CLAUDE.md` (18 avril, obs. #518) et du `MEMORY.md` (22 avril, obs. #554-555) représente une évolution de maturité du projet : reconnaître que la mémoire persistante de claude-mem, aussi utile soit-elle, bénéficie d'un complément sous forme de documentation structurée dans le repo lui-même. Les deux systèmes sont complémentaires : claude-mem capture le *pourquoi* et le *comment* avec le contexte temporel, CLAUDE.md capture le *quoi* de façon canonique et stable.

### Le projet comme terrain de jeu des patterns modernes

FlyHigh est, en fin de compte, un laboratoire pour plusieurs patterns de développement modernes qui coexistent : backend-as-a-service (Supabase), state management léger (Zustand), temps-réel déclaratif (Supabase Realtime), multiplateforme avec un seul codebase (Expo), et mémoire persistante inter-sessions (claude-mem). La complexité que cela génère n'est pas le signe d'un mauvais design — c'est le coût de la modernité. Ce que ce voyage dans FlyHigh révèle, c'est que naviguer cette complexité efficacement demande autant d'attention à la *continuité du contexte* qu'à la qualité du code lui-même.

---

*Rapport généré à partir de 575 observations claude-mem couvrant 8 sessions de développement entre le 10 et le 22 avril 2026.*
