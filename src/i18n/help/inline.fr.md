# Constructions en ligne

Mises en forme à l'intérieur d'une ligne, au-delà du gras/italique. Syntaxe en bloc de code, résultat en dessous.

## Surlignage

```markdown
Mettre ==l'essentiel== en évidence ; \== reste du texte brut.
```

Mettre ==l'essentiel== en évidence ; \== reste du texte brut.

## Indice et exposant

Indice avec `~…~`, exposant avec `^^…^^` (double caret, car le `^` simple est pris par les notes de bas de page et les ancres de bloc).

```markdown
H~2~O et x^^2^^
```

H~2~O et x^^2^^

## Soulignement

```markdown
++texte souligné++
```

++texte souligné++

## Spoiler

Texte masqué, révélé au survol de la souris ou au focus clavier. Dans les cellules de tableaux pipe, échapper les barres avec `\|`, sinon la séparation des cellules coupe le spoiler.

```markdown
La réponse : ||42||
```

La réponse : ||42||

## Critic Markup

Suivi des modifications avec cinq formes : insertion, suppression, remplacement, surlignage, commentaire. Dans l'éditeur, la commande « Annotation (Critic Markup) » du menu contextuel, sous « Format », place la sélection dans la forme de commentaire `{>>…<<}` ; elle n'est disponible que lorsque l'extension « Critic Markup » est activée.

```markdown
{++inséré++} {--supprimé--} {~~ancien~>nouveau~~} {==surligné==} {>>commentaire<<}
```

{++inséré++} {--supprimé--} {~~ancien~>nouveau~~} {==surligné==} {>>commentaire<<}

## Commentaires

Le texte entre les marqueurs `%%` est un commentaire privé : il reste dans la source, mais n'apparaît dans aucune vue rendue ni aucun export. Les commentaires fonctionnent à l'intérieur d'une ligne et sur plusieurs lignes ; un `%%` ouvrant sans fermeture agit jusqu'à la fin du document. Dans les blocs de code, clôturés ou indentés, et dans le code en ligne, `%%` reste du texte ordinaire ; `\%%` donne un `%%` littéral dans le texte courant (chaque marqueur s'échappe séparément). Dans une Perspective Datatable, un commentaire agit à l'intérieur d'une cellule et se termine au plus tard à sa limite ; un nombre suivi d'un commentaire reste un nombre, et le filtre et le tri portent sur le texte visible. Si un commentaire s'y trouve en dehors d'une cellule, par exemple sur une ligne à part dans le bloc ou à la fin de la ligne `columns:`, la table s'affiche normalement, mais ne peut être modifiée que dans la source ; un clic dans une cellule en indique la raison dans la barre d'état ([Perspective Datatable](datatable.md), section « Modifier dans la grille »). Sur les cartes de la vue canevas, un commentaire reste également masqué. Les vues à côté du document ne l’affichent pas non plus : la table des matières avec ses numéros de plan, les liens sortants, la vue carte mentale, les titres de colonne d’un tableau Kanban et l’indication de note de bas de page en mode Direct. Un titre situé dans un commentaire n’apparaît pas dans la table des matières et ne compte pas dans la numérotation. Un `%%` sans fermeture dans le titre d’une colonne Kanban ne masque que le reste de cette ligne de titre ; les colonnes et cartes suivantes restent visibles. Les commentaires restent aussi privés dans les blocs dotés de leur propre syntaxe, comme une Perspective Table, un bloc de requête, un bloc de graphique, un bloc de tableau de bord ou un diagramme Mermaid ; un commentaire s'y termine au plus tard à la fin du bloc, et dans une cellule de tableau à la fin de la cellule. Dans un diagramme Mermaid, la directive `%%{…}%%` et les lignes qui commencent par `%%` sans autre `%%` restent des commentaires propres à Mermaid ; n'y commencez donc pas un commentaire privé en début de ligne. Le bloc `workflow` fait exception : un commentaire `%%` y reste visible dans la vue et à l'export, car Lancer exécute le bloc tel qu'il figure dans le fichier, et la vue doit montrer exactement cela. Le frontmatter en tête du fichier fait lui aussi exception : `%%` n'y est pas un marqueur, mais du texte ordinaire d'une valeur ; il reste visible dans la ligne du frontmatter et dans la barre Propriétés, et la « Recherche dans la zone » le trouve. Il en va de même pour les champs d'une fiche de la [base de données](database.md), car ils se trouvent dans le frontmatter. Les notes privées vont donc dans le texte sous le frontmatter. La recherche et les évaluations ignorent elles aussi un commentaire, la « Recherche dans la zone » comprise ; « Remplacer dans la zone » ne modifie que le texte que la recherche a montré, et un commentaire à l'intérieur d'une occurrence reste en place : les tags, liens, titres et tâches qu'il contient ne comptent pas, un rappel qu'il contient ne se déclenche pas, et les requêtes de tâches, rétroliens et notifications n'affichent pas son texte. Tout ce que décrit cette section vaut dans tous les modes de travail, même lorsque l'extension « Commentaires » est désactivée : le commentaire reste alors masqué lui aussi et ne compte pas. L'extension ne commande que les aides dans l'éditeur, à savoir la coloration discrète des zones de commentaire (vues source et direct) et l'avertissement du linter sur un marqueur non apparié. Le commentaire Critic Markup visible `{>>…<<}` de la section précédente en est indépendant : il sert à la concertation et est rendu, tandis que le commentaire `%%` reste privé.

Dans l'éditeur, la commande « Commentaire » du menu contextuel, sous « Format », place la sélection entre deux marqueurs, dans tous les modes de travail ; un nouvel appel supprime le commentaire, de même que « Effacer la mise en forme » si exactement ce commentaire ou tout son contenu est sélectionné. Dans du code, dans le frontmatter et à un endroit déjà situé dans un commentaire, la commande n'insère rien.

```markdown
Texte visible %%commentaire privé%% et la suite de la phrase.

%%
Commentaire sur plusieurs lignes : tout jusqu'au
marqueur de fermeture reste privé.
%%
```

Cette ligne démontre le comportement en direct ; entre « ici » et « là » se trouve un commentaire : ici %%invisible pour les lecteurs%% là.

## Spans et attributs de titre

Spans en ligne avec attributs : `[texte]{.classe #id}` ; seuls `id` et `class` sont autorisés. Les titres reçoivent une ancre personnalisée avec `{#mon-id}`, prioritaire sur l'ancre automatique (utile pour des liens stables quand les titres changent, voir [Liens](linking.md)).

```markdown
Une [section marquée]{#span-demo} dans le texte courant.

### Titre avec ID fixe {#id-fixe}
```

Une [section marquée]{#span-demo} dans le texte courant.

### Titre avec ID fixe {#id-fixe}

## Abréviations

Ligne de définition `*[sigle]: texte long` ; chaque occurrence du sigle reçoit un soulignement pointillé avec le texte long en infobulle (survoler le sigle).

```markdown
*[HTML]: Hyper Text Markup Language

L'application produit du HTML au rendu.
```

*[HTML]: Hyper Text Markup Language

L'application produit du HTML au rendu.

## Calculs en ligne

Expressions de calcul entre `{=` et `=}` à n'importe quel endroit du texte courant : la vue rendue, le mode direct et les exports affichent le **résultat**, la source conserve l'expression ; l'expression brute apparaît en infobulle (survoler le résultat). En mode direct, la ligne du curseur affiche l'expression brute pour l'édition ; un clic sur le résultat y place le curseur. Le calcul utilise le langage d'expressions de la [Requête Perspective](frontmatter-query.md) : nombres, parenthèses, chaînes, valeurs de date et de durée ainsi que le catalogue de fonctions. Les accès aux champs (p. ex. `file.name`) ne sont pas disponibles dans les calculs en ligne.

```markdown
Somme {= 2+3*4 =}, Date {= date(2026-01-01) + dur(30d) =}, Texte {= upper('abc') =}
```

Somme {= 2+3*4 =}, Date {= date(2026-01-01) + dur(30d) =}, Texte {= upper('abc') =}

Règles et particularités :

- **Opérateurs** : `+`, `-`, `*`, `/` avec la précédence usuelle et des parenthèses ; les comparaisons `=`, `!=`, `<`, `<=`, `>`, `>=` ainsi que `AND`, `OR`, `NOT` donnent `true`/`false`. Entre des nombres, le moins exige un espace (`4 - 1`, pas `4-1` — ce dernier est lu par le langage d'expressions comme un nom de champ).
- **Date et durée** : `date(...)` et `dur(...)` comme dans le langage de requête ; date ± durée donne une date, date − date une durée.
- **Fonctions** : le catalogue de fonctions du langage de requête (`number`, `string`, `lower`, `upper`, `length`, `startswith`, `endswith`, `contains`, `icontains`, `default`, `choice`, `dateformat`, `days`, `numberformat`, `currencyformat`, `sum`, `min`, `max`, `average`, `count`, `bold`) ainsi que les fonctions mathématiques de base `exp`, `ln`, `log10`, `pow`, `sqrt`, `round`, `abs`, `floor`, `ceil` et `mod` et les constantes `pi()`, `e()`, `phi()` et `sqrt2()`, qui calculent dans chaque mode de travail, par exemple {= round(pi() * 2, 2) =}. `bold` affiche ici la valeur sans mise en évidence. Les fonctions qui exigent une référence de fichier, comme `infolder`, restent sans effet ici : aucun document ne leur sert de repère. Les formules de la [bibliothèque de formules](formula-library.md), par exemple `humidity.dewpoint(20, 50)`, calculent ici aussi, tant que l'extension « Bibliothèque de formules » est activée.
- **Erreur** : une expression non évaluable affiche un discret ⚠︎ avec l'avis d'erreur dans l'infobulle ; la source reste inchangée. Pour une formule de la bibliothèque de formules, l'infobulle nomme le message de la formule, par exemple le domaine de validité d'une valeur, et « Bibliothèque de formules désactivée » lorsque l'extension est désactivée.
- **Échappement** : `\{=` donne un `{=` littéral dans le texte courant.

```markdown
Comparaison {= 10/4 >= 2 =}, Condition {= choice(1 = 2, 'oui', 'non') =}, Erreur {= 2+ =}
```

Comparaison {= 10/4 >= 2 =}, Condition {= choice(1 = 2, 'oui', 'non') =}, Erreur {= 2+ =}
