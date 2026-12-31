# Planning par terrain et arbitrage

**Date :** 2026-12-31
**Statut :** codé, migration `20261231000002_planning.sql` appliquée

## Côté club (onglet « Planning »)

- Réglages : nombre de terrains, heure du premier match, durée d'un match, pause déjeuner, arbitrage par les équipes.
- L'heure de fin et le nombre d'arbitrages par équipe s'affichent avant d'enregistrer.
- En cas de retard, un bouton décale tous les matchs restants. « Refaire le planning » ne touche pas aux matchs joués.
- La phase finale se planifie de la même façon, une fois le tableau lancé.

## Arbitrage

Les pratiques varient selon les clubs, donc l'option se désactive. Par défaut, l'arbitrage tourne entre les équipes qui ne jouent pas, et celle qui a le moins arbitré passe d'abord. La règle « le gagnant arbitre » est écartée : une équipe qui gagne toujours arbitrerait sans arrêt.

En phase finale, les équipes éliminées sont souvent parties. L'appli ne désigne donc que des équipes sûrement présentes (match connu à venir, ou qui vient de se terminer) ; sinon, l'arbitre est à trouver sur place.

### Score saisi par l'arbitre

- Un joueur de l'équipe qui arbitre ouvre le match avec « Commencer à arbitrer » : score géant, un appui ajoute un point, « − » en retire un.
- Le score en cours est visible en direct. Sans réseau, il est gardé sur le téléphone puis envoyé.
- L'écran passe à l'horizontal, avec un bouton « Changer de côté ».
- Le premier joueur qui commence bloque ses coéquipiers. Il peut laisser la main, et le club peut libérer la place ; le score est gardé.
- Une fois le score final envoyé, seul le club peut le corriger.
- Le club peut désactiver l'option dans les réglages du planning.

## Règles du calcul (`src/services/schedule.ts`)

- Une équipe n'est jamais attendue à deux endroits en même temps, arbitrage compris.
- Dans le tableau, on tient compte de toutes les équipes qui peuvent encore atteindre un match.
- Une équipe évite de jouer trois matchs de suite.
- La finale du tableau principal se joue seule, en dernier.

## Pas encore fait

- Modifier à la main l'arbitre, l'heure ou le terrain d'un seul match.
- Rappel avant un match et notifications sur le téléphone, application fermée.
