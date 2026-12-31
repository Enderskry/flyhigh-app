# Sets multiples et tableau final

**Date :** 2026-12-30
**Statut :** à valider avant de coder

## Objectif

- Jouer un match en 1 set ou en 2 sets gagnants.
- Terminer un tournoi par un tableau final, avec consolante possible.
- Garder les poules de reclassement actuelles comme autre choix de phase 2.

Hors périmètre : planning par terrain, notifications, recherche d'équipe, paiement en ligne.

## Tournoi de référence

15 ou 16 équipes, en général 3 poules de 5 ou 6 (parfois 2 poules, parfois plus). Les réglages par défaut visent ce cas :

| Équipes | Poules | Matchs de poule | Tableau proposé |
|---|---|---|---|
| 15 | 5-5-5 | 30 | 8 qualifiées, 7 en consolante |
| 16 | 6-5-5 | 35 | 8 qualifiées, 8 en consolante |

Avec 3 poules et 8 qualifiées : les 2 premières de chaque poule et les 2 meilleures troisièmes. Le club peut changer le nombre de poules et de qualifiées.

## Parcours club

1. **Poules** : choisir le nombre de poules et le format (1 set ou 2 sets gagnants ; 21 sec, 25 sec ou 25 avec 2 points d'écart).
2. **Suite du tournoi**, quand toutes les poules sont finies :
   - tableau final de 4, 8 ou 16 équipes (choix proposé par défaut) ;
   - ou poules de reclassement, comme aujourd'hui.
3. **Options du tableau** : consolante pour les non-qualifiés, format des matchs. Un aperçu des affiches s'affiche avant de lancer.
4. **Scores** : le vainqueur passe seul au tour suivant. Les perdants des demies jouent la 3e place.
5. Le lancement peut être annulé tant qu'aucun match du tableau n'a de score.

## Parcours joueur

- Nouvelle vue « Tableau », avec le chemin de son équipe mis en avant.
- Scores set par set, actualisés en temps réel.
- Prochain adversaire affiché dès qu'il est connu.

## Règles

### Sets
- 2 sets gagnants : le 3e set se joue en 15 points, avec la même règle d'écart que les autres.
- Un score inhabituel (ex. 18-12, match écourté) affiche un avertissement, mais le club peut le confirmer.
- Un 3e set est refusé si le match est déjà gagné 2-0.

### Classement de poule
1. Victoires 2. différence de sets 3. différence de points 4. points marqués.

### Qualification entre poules
Les poules sont presque égales, mais à 16 équipes en 3 poules (6-5-5), une équipe joue 5 matchs et les autres 4. Le classement général actuel compare le nombre brut de victoires, ce qui avantage un peu la poule de 6 pour désigner les meilleures troisièmes.

Nouvel ordre : place dans la poule, puis pourcentage de victoires, puis différences moyennes de sets et de points par match.

### Tableau
- Têtes de série : 1 contre dernier, les deux premières ne se croisent qu'en finale.
- Deux équipes de la même poule ne se rencontrent pas au premier tour quand c'est évitable.
- Consolante : de 2 à 32 équipes. Si le nombre n'est pas une puissance de 2, les mieux classées sont exemptées du premier tour.
- Corriger un score : autorisé tant que le match suivant n'a pas de score, sinon il faut d'abord effacer le suivant.

### Classement final
- Places 1 à 4 : finale et match pour la 3e place.
- Ensuite : tour atteint, puis rang à la sortie des poules.
- Les équipes de la consolante suivent les qualifiées. Sans consolante, les non-qualifiées gardent leur ordre de sortie des poules.

## Base de données

Une migration additive :

| Table | Ajout |
|---|---|
| `pools`, `matches` | `best_of` (1 ou 3, défaut 1) |
| `matches` | `bracket` (`main` ou `consolation`, vide en poule), `bracket_position` |
| `matches` | `round_32` autorisé dans `match_type` |

- `match_teams` stocke déjà 3 sets. `final_score` devient le nombre de sets gagnés quand `best_of` = 3.
- Tous les matchs du tableau sont créés au lancement ; les équipes s'ajoutent quand elles sont connues.
- `save_match_score` (RPC) : score, vainqueur et passage au tour suivant dans une seule transaction. Une coupure réseau ne peut pas laisser un tableau à moitié à jour.
- `launch_bracket` et `cancel_bracket` (RPC), eux aussi en une transaction.
- Ces fonctions s'exécutent avec les droits de l'appelant : les règles RLS existantes continuent de réserver l'écriture au club organisateur.

## Code

- `src/services/scoring.ts` : validation des sets, vainqueur (fonctions pures).
- `src/services/bracket.ts` : têtes de série, exemptions, classement final (fonctions pures).
- `ScoreEntryModal` : 1 à 3 sets.
- `ClubMatchManagementScreen` : choix de la suite, aperçu, tableau.
- `TournamentMatchesScreen` : vue tableau et temps réel.
- `TeamDetailScreen` : libellés des nouveaux tours.

## Tests

Sets valides et invalides, tournois de 15 et 16 équipes en 2, 3 et 4 poules, tableaux de 4, 8 et 16, exemptions, consolante, correction de score, classement final sans doublon, tournoi complet de bout en bout. Les RPC sont testées sur une base Postgres locale avant toute application en production.

## Ordre de livraison

1. Sets et nouveau calcul des classements
2. Tableau final côté club
3. Consolante et vue joueur
