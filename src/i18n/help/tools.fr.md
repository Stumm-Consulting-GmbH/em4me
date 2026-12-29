# Outils

Douze assistants pour le travail quotidien sur le texte : linter, correcteur orthographique, recherche, rechercher et remplacer, éditeur de tableaux, impression, export PDF, export HTML, palette de commandes, saisie de date et d'heure, horloge avec réveils, minuteur, chronomètre et calendrier mensuel, ligne de titre. Les accès et raccourcis par défaut figurent dans le [tableau des fonctionnalités](functions.md).

## Linter Markdown

Le linter marque discrètement dix défauts typiques dans l'éditeur (vues Source, Partagé et Direct) ; survoler une marque affiche l'explication. Les exemples sont en blocs de code pour que cette page reste elle-même sans marque.

| Règle | Infraction | Correction |
|---|---|---|
| URL nue | `Voir https://example.org à ce sujet.` | `Voir [l'exemple](https://example.org) à ce sujet.` |
| Texte de lien vide | `[](https://example.org)` | `[Exemple](https://example.org)` |
| Texte alternatif manquant | `![](image.png)` | `![Croquis d'architecture](image.png)` |
| Lien ou incorporation sans cible | `[[Nom-erroné]]`, `![[absent.png]]`, `[Texte](absent.md)` | `[[Plan projet]]` (fichier existant) |
| Ancre cassée | `[[Plan projet#Absent]]`, `[Texte](<Plan projet.md#absent>)` | `[[Plan projet#Jalons]]` (ancre existante) |
| Le nom correspond à plusieurs fichiers | `[[Compte-rendu]]` (`Projet-A/Compte-rendu.md` et `Projet-B/Compte-rendu.md` dans la zone) | `[[Projet-A/Compte-rendu]]` (chemin dans le lien) |
| Nom d'enregistrement ambigu | `[[Personen#^Anna Muster]]` (deux enregistrements avec cette forme d'affichage) | `[[Personen#^r-00042]]` (identifiant de l'enregistrement visé) |
| Une ancre de bloc masque un enregistrement | `[[Personen#^Bert]]` (ancre de bloc `^Bert` dans le fichier de table) | `[[Personen#^r-00002]]` (identifiant de l'enregistrement) |
| Type de callout inconnu | `> [!important] Titre` | `> [!warning] Titre` (type de la liste blanche) |
| Marqueur de commentaire non apparié | `Texte %% sans fermeture` | `Texte %%privé%% suite` ou `\%%` pour un `%%` littéral |

## Correcteur orthographique

Le correcteur orthographique signale les mots mal orthographiés dans l'éditeur (vue source et vue directe). Il est désactivé par défaut et s'active sous Paramètres → Correcteur orthographique.

La vérification utilise le correcteur du système d'exploitation. L'application n'apporte aucun dictionnaire propre et n'en télécharge aucun ; sans connexion réseau, la vérification fonctionne à l'identique.

### Quelle langue est vérifiée

C'est la langue du système d'exploitation qui s'applique, indépendamment de la langue de l'interface. Régler l'interface sur l'italien alors que le système d'exploitation est en portugais donne une vérification portugaise. Un texte rédigé dans une autre langue que celle du système d'exploitation est donc signalé d'un bout à l'autre ; ce n'est pas un défaut, mais la conséquence de ce choix. La langue de vérification se change dans les paramètres de langue du système d'exploitation.

Il n'existe volontairement aucune sélection de langue dans l'application. Elle impliquerait de télécharger des dictionnaires depuis le réseau, et c'est précisément ce qui doit être évité.

### Corriger

Un clic droit sur un mot signalé ouvre le menu contextuel de l'éditeur avec jusqu'à cinq suggestions tout en haut. Un clic sur une suggestion remplace le mot. En dessous figure « Ajouter au dictionnaire » : le mot est alors considéré comme correct durablement, y compris après un redémarrage. Sans mot signalé sous le pointeur, cette partie du menu est absente.

Les mots ainsi ajoutés figurent sous Paramètres → Correcteur orthographique et peuvent y être supprimés individuellement.

Dans la [version portable](portable-version.md), l'ajout et la suppression ne sont pas proposés, car tous deux écriraient dans le dictionnaire du système d'exploitation et donc en dehors de son dossier de données ; les suggestions et le remplacement restent disponibles.

### Limite

La syntaxe Markdown, les chemins et le code sont vérifiés eux aussi, car le correcteur voit le texte mot à mot et ignore le balisage. C'est la raison pour laquelle la vérification est désactivée par défaut.

### Extension

Le correcteur orthographique est une extension activable (Paramètres → Extensions). À l'état désactivé, les marques, les suggestions et la zone de paramètres disparaissent ; l'état de l'interrupteur est conservé.

## Recherche plein texte

La recherche (défaut `Ctrl+F`) trouve en direct pendant la saisie ; la zone de recherche suit la vue (texte source ou aperçu). Deux bascules la complètent : `.*` pour les expressions régulières, `Aa` pour la casse. `F3` et `Maj+F3` sautent entre les résultats, dans la barre de recherche aussi `Entrée` / `Maj+Entrée`. Le résultat atteint se trouve ensuite à peu près au milieu de la zone visible, dans la mesure où le contenu peut défiler jusque-là ; cela vaut dans toutes les vues, et aussi lorsqu'il faut d'abord ouvrir un fichier, une page du manuel ou une section des paramètres. Si le résultat se trouve dans un callout replié, dans la vue « Rendu » ou sur une page du manuel, le callout se déplie quand on l'atteint et reste ouvert.

Le point d'interrogation de la barre de recherche ouvre un aide-mémoire regex ; les motifs les plus importants :

| Motif | Signification |
|---|---|
| `.` | caractère quelconque |
| `*` / `+` / `?` | 0+, 1+ ou 0–1 répétitions |
| `^` / `$` | début / fin de ligne |
| `\d` / `\w` / `\s` | chiffre / caractère de mot / espace |
| `[abc]` / `[^abc]` | un / aucun des caractères |
| `a\|b` | a ou b |

## Rechercher et remplacer

En mode édition (défaut `Ctrl+H`) une ligne de remplacement s'ajoute. Avec la bascule regex active, les références arrière fonctionnent dans le texte de remplacement : `$1`, `$2` pour les groupes capturés. « Tout remplacer » est une transaction unique, un seul `Ctrl+Z` annule tout ensemble. Dans une zone ouverte, la même ligne agit sur toute la zone et non sur le seul fichier ouvert ; voir « Dans une zone ».

```text
Rechercher : (\d{2})\.(\d{2})\.(\d{4})
Remplacer :  $3-$2-$1
Effet :      12.06.2026 → 2026-06-12
```

## Où la recherche porte

La portée suit l’onglet dans lequel la recherche est ouverte ; les portées s’excluent mutuellement. Si aucun onglet n’est ouvert, c’est la zone liée qui décide :

| Onglet actif | La recherche couvre |
|---|---|
| Fichier isolé | ce fichier, en source ou en aperçu |
| Fichier d’une zone ouverte | **tous** les fichiers Markdown de la zone |
| Page du manuel | **toutes** les pages du manuel, même non ouvertes |
| Paramètres | **toutes** les sections des paramètres, même jamais visitées |
| Aucun onglet ouvert, zone liée | dans **tous** les fichiers Markdown de la zone |

La portée en vigueur s’affiche à gauche dans la barre de recherche. Dans la vue carte mentale, la recherche parcourt la carte elle-même, y compris dans une zone ouverte ; voir [Vue carte mentale](mindmap.md).

Au-delà du fichier isolé, les occurrences apparaissent dans le panneau **Résultats de recherche**, groupées par fichier, page ou section, avec un décompte par groupe. Un clic ouvre la cible et met en évidence l’endroit, qui se trouve alors à peu près au milieu, comme lors d’un saut ; `F3` franchit la limite du groupe. Si, dans la vue **Rendu**, l’endroit ne fait pas partie du texte visible, par exemple dans la cible d’un lien ou dans le frontmatter replié, le clic montre l’endroit le plus proche et ne met rien en évidence. Dans la liste, les touches fléchées déplacent la sélection, et `Entrée` saute à l’occurrence sélectionnée. La sélection est conservée lorsque la liste se reconstruit pour une recherche inchangée ; seule une nouvelle recherche repart de la première occurrence.

### Dans une zone

Le **fichier ouvert vient en premier**, et avec son état non enregistré : ce qui se trouve dans l’éditeur est trouvé, même avant l’enregistrement. Ses occurrences restent mises en évidence dans le texte comme d’habitude, la liste s’y ajoute. Pour les autres fichiers, c’est l’état enregistré sur le disque qui compte.

La recherche porte sur les fichiers Markdown de la zone. Les autres fichiers et les fichiers d’accompagnement de l’application restent à l’écart. Un **fichier de table de la [base de données](database.md)** entre dans le texte intégral sans le contenu de son bloc d’enregistrements ; son texte explicatif reste consultable. Ses enregistrements apparaissent en revanche comme résultats propres : après les groupes des documents, un groupe par table avec la mention « Enregistrements », chaque ligne avec la forme d’affichage de l’enregistrement, le champ et sa valeur avec l’occurrence mise en évidence, pour une table ouverte aussi à partir de son état non enregistré. Un clic ouvre l’enregistrement dans son formulaire. Lorsque la ligne de remplacement est ouverte, ces groupes sont omis, car le remplacement n’écrit pas dans les enregistrements. Les détails figurent sur la page « Base de données », section « Trouvabilité : recherche et liens » ; qui ouvre le fichier de table et y cherche retrouve ses enregistrements inchangés. Le texte des **commentaires privés** entre deux marqueurs `%%` n'est pas trouvé par la recherche dans la zone, quel que soit le mode de travail, et la ligne affichée à côté d'un résultat ne le montre pas. Seul le surlignage dans la source du fichier ouvert le fait encore ressortir, comme la recherche dans un seul fichier. Il en va de même pour les valeurs de champ des enregistrements d’un fichier de table : un terme qui ne figure que dans un commentaire privé d’une valeur de champ ne donne aucun résultat d’enregistrement, et la ligne du résultat ne montre aucun texte de commentaire. Dans le frontmatter d’une fiche, en revanche, `%%` n’est pas un commentaire privé mais du texte de la valeur, et il est trouvé.

Si **aucun onglet n’est ouvert**, la zone compte tout de même : rechercher et remplacer atteignent ses fichiers sans qu’un document doive être ouvert au préalable. Deux choses disparaissent alors, faute de fichier ouvert — la liste est classée purement par ordre alphabétique au lieu de placer un fichier en tête, et rien n’est mis en évidence dans un texte.

**Le remplacement agit ici sur toute la zone.** Ouvrir la ligne de remplacement (`Ctrl+H`) ajoute dans la liste des résultats une case à cocher devant chaque occurrence et devant chaque fichier ; tout est sélectionné au départ. La liste est donc aussi l’aperçu : ce qui reste coché est remplacé. « Tout remplacer » exécute le passage sur les positions sélectionnées, y compris dans des fichiers qui ne sont pas ouverts. Un rapport indique ensuite les fichiers modifiés, ceux qui ont été écartés avec leur motif et ceux qui ont changé depuis la recherche. Ce que la recherche ne trouve pas, le remplacement ne le remplace pas non plus : le texte des commentaires privés reste inchangé. Qui renomme un terme dans toute la zone garde l'ancien dans ses notes privées.

**Chaque fichier modifié voit son état précédent versé dans l’historique du document — même lorsque l’historisation est désactivée.** Ce n’est pas une option à côté du passage, mais une partie de l’écriture : si l’état précédent ne peut pas être mis en sûreté, le fichier n’est pas écrit. Le retour passe par la vue d’historique du fichier concerné ; la version d’avant le passage s’y trouve.

En mode regex, les références `$1`, `$2` agissent comme dans un fichier isolé. L’écriture reste strictement à l’intérieur de la zone. Un fichier ouvert dans un onglet avec des modifications non enregistrées est remplacé dans cet onglet et reste non enregistré — un `Ctrl+Z` y annule tout le passage. Les documents scindés restent à l’écart et apparaissent dans le rapport.

Dans une zone très vaste, la ligne d’état du panneau signale que chaque recherche relit les fichiers ; la recherche répond alors plus lentement. Si la recherche doit d’abord lire la zone, par exemple lors de la première recherche, cela peut prendre un moment avec de nombreux fichiers ou sur un lecteur réseau. Tant qu’aucun résultat n’est arrivé, la barre de recherche et la ligne d’état du panneau signalent la lecture au lieu de « Aucun résultat » ; les résultats apparaissent ensuite d’eux-mêmes, sans nouvelle saisie.

### Dans le manuel et les paramètres

Changer de section dans les paramètres n’enregistre rien, un brouillon commencé est conservé. Le remplacement y est désactivé, les deux étant en lecture seule. Avec la source Markdown d’une page du manuel sous les yeux, c’est-à-dire la vue source, la recherche revient à cette seule page.

**Différence avec la palette de commandes :** la palette trouve des **commandes** par leur nom et les exécute. Cette recherche trouve du **texte**. Qui sait ce qu’il veut faire prend la palette ; qui veut savoir où se trouve une chose ou comment elle s’appelle prend la recherche.

**Différence avec la requête Perspective :** elle filtre les fichiers selon leurs propriétés et les liste dans le document. La recherche trouve du texte courant, indépendamment de toute propriété.
## Éditeur de tableaux

Dans les tableaux pipe, `Tab` saute à la cellule suivante et `Maj+Tab` à la précédente. À la fin de la dernière ligne, `Tab` ou `Entrée` créent une nouvelle ligne de tableau avec le même nombre de colonnes ; deux `Entrée` sur une ligne vide quittent le tableau. Les tableaux sans bordure (sans pipes extérieurs) sont aussi reconnus. Les opérations de structure (déplacer, insérer et supprimer des lignes et des colonnes, alignement, transposition) sont proposées par le sous-menu **Tableau** dans le [Menu contextuel de l'éditeur](context-menu.md).

## Tableaux depuis un tableur

Une plage de cellules copiée dans un tableur devient un tableau pipe avec `Ctrl+V`, de même avec **Coller** dans le [menu contextuel de l'éditeur](context-menu.md). La première ligne de la plage devient la ligne d'en-tête, et la barre d'état signale la conversion.

La conversion a lieu lorsque le presse-papiers porte la forme tableau d'un tableur et que la plage compte au moins deux lignes et deux colonnes, avec le même nombre de cellules dans chaque ligne. Un saut de ligne dans une cellule devient une espace, une barre verticale est protégée en `\|` pour ne pas scinder la cellule, et une cellule vide reste vide. Si le curseur se trouve au milieu d'une ligne, le tableau est placé sur ses propres lignes, avec une ligne vide avant et après le texte voisin ; dans une citation ou un encadré, chaque ligne du tableau reçoit le préfixe de la ligne où le collage a lieu. Dans les zones de code source, dans le frontmatter, dans un tableau existant et avec plusieurs curseurs, le texte brut est collé ; une image des cellules fournie par le tableur n'est pas enregistrée comme [pièce jointe](attachments.md).

### Annulation en deux étapes

Le premier `Ctrl+Z` après la conversion rétablit le texte brut collé, avec des tabulations entre les cellules ; le second le retire à son tour.

### Coller en texte brut

`Ctrl+Maj+V` et la commande **Coller en texte brut** du menu contextuel de l'éditeur et de la palette de commandes insèrent toujours le presse-papiers sans modification, sans tableau, lien ni pièce jointe.

### Coller comme tableau

La commande **Coller comme tableau** du menu contextuel de l'éditeur et de la palette de commandes convertit aussi un texte qui ne provient pas d'un tableur : des cellules séparées par des tabulations ou des points-virgules, un enregistrement par ligne. Le séparateur retenu est le plus fréquent des deux. Il faut là aussi au moins deux lignes et deux colonnes avec le même nombre de cellules ; de plus, aucune ligne ne doit commencer par le séparateur, afin que du code source indenté reste du texte. Si le presse-papiers ne remplit pas ces conditions, la barre d'état le signale et rien n'est collé. L'annulation fonctionne en deux étapes, comme ci-dessus.

```text
Article;Quantité;Prix
Café;2;8,00
Thé;1;3,50
```

### Extension

La conversion appartient à l'extension commutable « Outils de tableau » (Paramètres → Extensions). Une fois désactivée, `Ctrl+V` colle une plage de cellules copiée en texte brut, et **Coller comme tableau** disparaît du menu contextuel et de la palette de commandes ; **Coller en texte brut** reste disponible.

## Impression

« Fichier → Autres fonctions de fichier → Imprimer… » (défaut `Ctrl+P`) imprime le contenu de l'onglet actif directement sur une imprimante — sans passer par un fichier PDF qu'il faudrait ensuite ouvrir dans un second programme. La boîte de dialogue d'impression du système s'ouvre : imprimante, plage de pages, nombre de copies, recto verso et tout le reste s'y choisissent, dans l'interface que vous connaissez de tout autre programme. Format de page, orientation et marges sont préremplis depuis la section « Export » des paramètres.

L'impression suit la vue active, exactement comme l'export PDF ci-dessous : la vue source imprime le Markdown brut avec coloration syntaxique ; Rendu, Partagé et Direct impriment le document mis en forme. L'impression est toujours claire, même si l'application tourne avec le thème sombre ; les diagrammes Mermaid et les [graphiques de tables](charts.md) sont pour cela redessinés en clair. L'onglet des paramètres ne s'imprime pas, les onglets du manuel si. Si vous annulez la boîte de dialogue du système, rien ne se passe.

## Export PDF

« Fichier → Autres fonctions de fichier → Exporter → Exporter en PDF… » (défaut `Ctrl+Maj+P`) imprime le contenu de l'onglet actif dans un fichier PDF. L'export suit la vue active : la vue source imprime le Markdown brut avec coloration syntaxique, numéros de ligne compris s'ils sont activés dans l'onglet ; les modes rendu, partagé et direct impriment le document mis en forme (partagé et direct basculent en interne vers la vue rendue pour l'impression, puis restaurent la vue). Le PDF est toujours clair, même si l'application utilise le thème sombre ; les diagrammes Mermaid sont redessinés en couleurs claires et restent vectoriels, et les graphiques de tables sont eux aussi dessinés en clair. Formules, coloration du code, encadrés et tableaux perspective apparaissent comme dans l'aperçu. Les commentaires privés n'apparaissent pas dans le PDF, pas même lors d'un export depuis la vue source : leur texte est omis mais les lignes restent en place, si bien qu'aucun numéro de ligne ne se décale ; l'impression se comporte de la même façon. Cela vaut aussi lorsque l'extension « Commentaires » est désactivée.

Le format de page, l'orientation et les marges se règlent dans la section « Export » des paramètres (Fichier → Paramètres…) ; par défaut : A4 en portrait avec des marges normales. Lors du passage d'une page à l'autre, blocs de code, tableaux, diagrammes, formules et encadrés restent ensemble dans la mesure du possible ; les titres ne restent pas seuls en bas de page.

Les diapositives d'une présentation s'exportent par une commande propre, une diapositive par page ; deux autres commandes propres les exportent en fichier PowerPoint et en images ; voir [Présentation](presentation.md).

## Export HTML

« Fichier → Autres fonctions de fichier → Exporter → Exporter en HTML… » enregistre le contenu de l'onglet actif dans un seul fichier HTML que tout navigateur ouvre — sans l'application, sans autres fichiers à côté et sans connexion réseau. Aucun raccourci n'est attribué par défaut ; vous pouvez en attribuer un dans les paramètres, et la palette de commandes trouve aussi la commande. Pour un document enregistré, la boîte de dialogue d'enregistrement propose son nom avec l'extension `.html` dans le même dossier. Si vous annulez la boîte de dialogue, aucun fichier n'est créé. L'onglet des paramètres ne s'exporte pas, les onglets du manuel si.

L'export suit la vue active, comme l'export PDF : la vue source donne le Markdown brut avec coloration syntaxique ; les modes rendu, partagé et direct donnent le document mis en forme. Le fichier est toujours clair, même si l'application utilise le thème sombre. Images, diagrammes Mermaid, [graphiques de tables](charts.md) et formules sont intégrés au fichier ; formules, coloration du code, encadrés et tableaux perspective apparaissent comme dans l'aperçu.

Le fichier montre l'état affiché au moment de l'export et ne contient aucun code de programme. Les éléments de commande tels que boutons de copie, poignées de tri, barres de filtre et lignes de saisie sont omis ; les cases à cocher des tâches restent visibles avec leur coche, mais ne peuvent pas être basculées. Les cibles de saut à l'intérieur du document, les liens web et les adresses e-mail restent cliquables. Un lien vers un autre document, une pièce jointe ou un tag n'a pas de cible dans le fichier unique : il reste sous forme de texte souligné en pointillé qui indique sa cible d'origine au survol de la souris. Une image qui ne peut pas être intégrée — par exemple parce que son fichier se trouve hors de la zone — apparaît dans le fichier sous forme de son texte alternatif dans un cadre en tirets.

Après l'export, la barre d'état indique « Exporté en HTML ». Si quelque chose a été omis, le message indique le nombre de liens sans cible, d'images non intégrées et de diagrammes non dessinés.

Les diapositives d'une présentation s'exportent par une commande propre, dans un dossier avec une page par diapositive ; voir [Présentation](presentation.md).

## Palette de commandes

« Affichage → Palette de commandes » (défaut `Ctrl+K`) ouvre une fenêtre contextuelle filtrable de toutes les commandes de l'application. La saisie filtre la liste par sous-chaîne sur les noms de commande ; les flèches déplacent la sélection, `Entrée` ou un clic exécute la commande et ferme la fenêtre, `Échap` annule. À droite de chaque commande figure le raccourci clavier actuellement actif, y compris vos propres réaffectations de la section de paramètres « Raccourcis clavier ». Les commandes non disponibles dans le contexte actuel (par exemple les commandes de zone sans zone ouverte) apparaissent estompées et ne peuvent pas être exécutées.

La palette est l'accès clavier éphémère au registre des commandes ; pour des accès personnalisés durables — boutons de barre d'état, entrées de menu contextuel et macros — voir la page [Placement des commandes](command-placement.md).

## Ouvrir un fichier par son nom

« Fichier → Ouvrir un fichier par son nom… » (par défaut `Ctrl+T`) ouvre la même fenêtre que la palette de commandes, avec les fichiers à la place des commandes. La saisie filtre la liste par sous-chaîne sur les noms ; les touches fléchées déplacent la sélection, `Entrée` ou un clic ouvre le fichier dans le volet actif et ferme la fenêtre, `Échap` annule. À droite de chaque nom figure son origine : pour un fichier son dossier, pour un nom secondaire le fichier vers lequel il pointe.

La recherche porte sur les noms de fichiers **et** sur les noms secondaires du frontmatter, jamais sur le contenu — c'est le rôle de la recherche plein texte. Sans saisie, le fichier modifié en dernier figure en tête ; dès que quelque chose est saisi, les noms qui commencent par cette saisie passent devant et la date de modification classe les autres. L'espace de recherche est le même que pour la complétion des liens internes : la zone ouverte, et à défaut le voisinage du fichier actif. Si deux dossiers contiennent un fichier de même nom, une sélection demande lequel est visé.

## Saisie de date et d'heure

Une fenêtre de calendrier insère une date et une heure à la position du curseur, y compris dans le champ de note. Trois commandes l'ouvrent : défaut `Ctrl+Alt+T` pour la date et l'heure, défaut `Ctrl+Alt+D` pour la date seule, défaut `Ctrl+Alt+U` pour l'heure seule. Les formats insérés sont `2026-07-10`, `14:30` ou combiné `2026-07-10 14:30`.

### Utiliser la fenêtre

À gauche se trouve un calendrier mensuel avec une colonne de semaines et le lundi comme début de semaine ; les flèches feuillettent les mois, `Aujourd'hui` saute au jour courant. À droite, l'heure se présente comme quatre chiffres réglables séparément (dizaines et unités des heures, dizaines et unités des minutes) avec deux-points entre les deux ; `Maintenant` règle l'heure actuelle. La date et l'heure s'activent séparément, au moins une partie restant active.

Le clavier pilote le calendrier : les flèches déplacent d'un jour (gauche, droite) ou d'une semaine (haut, bas), `Page préc.` et `Page suiv.` d'un mois, `Entrée` valide, `Échap` annule. Un clic hors de la fenêtre annule aussi.

Pour l'heure, un clic sélectionne l'un des quatre chiffres : les boutons fléchés ▲/▼ et les flèches Haut/Bas règlent le chiffre actif avec bouclage, Gauche/Droite changent de chiffre, et les touches numériques le fixent directement et passent au suivant. Les heures invalides ne peuvent ainsi tout simplement pas être saisies.

### Déclencheur de saisie

Deux points-virgules `;;` dans l'éditeur ouvrent le sélecteur combiné à cet endroit. La validation remplace les deux caractères par la valeur choisie, `Échap` les laisse en place. Dans le code, les formules et le frontmatter, la séquence ne déclenche rien ; dans les cellules d'un tableau Perspective, elle fonctionne, car la séquence y est du contenu et non du code.

### Valeurs cliquables dans l'éditeur

Dans l'éditeur, en vue source comme en mode Direct, l'application reconnaît les valeurs dans les trois formats et les souligne d'un discret pointillé. Un clic ouvre le sélecteur pré-rempli avec la valeur, les bascules suivant sa forme ; la validation la remplace sur place. Ne sont pas cliquables les valeurs

- dans le code, les formules et le frontmatter,
- dans les cibles de lien wiki,
- derrière les marqueurs de date des [listes de tâches](tasks.md), qui y apparaissent comme badge.

Sur la ligne portant le curseur, une particularité s'applique : le clic simple y place toujours le curseur — y compris au milieu de la valeur — et le sélecteur s'ouvre par **Ctrl-clic**. Tant que la touche n'est pas enfoncée, la valeur reste sans soulignement ; en maintenant Ctrl, celui-ci apparaît et signale que le clic ouvrira désormais le sélecteur. Les vues en lecture seule n'ont pas de valeurs cliquables.

La reconnaissance capte volontairement aussi les valeurs saisies à la main : toute date et toute heure dans ces formats devient ainsi modifiable.

### Extension

Cette fonctionnalité appartient à l'extension commutable « Saisie de date et d'heure » (Paramètres → Extensions). Une fois désactivée, les commandes, le déclencheur de saisie et la décoration au clic disparaissent ; les valeurs restent du texte normal. Les formats correspondent aux marqueurs de date des listes de tâches, si bien que les deux fonctionnalités partagent la même notation.

## Horloge, réveils, minuteur, chronomètre et calendrier

Un panneau latéral affiche l'heure sous forme d'horloge analogique, d'affichage numérique et avec une ligne de date ; taille, type de cadran, trotteuse, format horaire et de date ainsi que la semaine calendaire se choisissent dans les réglages. Une barre en haut du panneau bascule entre cinq vues : horloge, réveil, minuteur, chronomètre et calendrier. Le choix vaut par colonne de la barre latérale et survit à un redémarrage.

### Taille

Trois paliers dimensionnent cadran et texte ensemble, afin que le panneau forme une seule image. Le réglage se trouve dans le bloc « Affichage » des réglages et s'applique aussi lorsque le cadran est désactivé et que seul l'affichage numérique fonctionne. Heure, ligne de date et semaine calendaire grandissent ensemble et gardent leurs proportions.

Le petit palier est prévu pour les colonnes étroites, le grand pour une colonne élargie. Si une ligne ne tient pas dans la colonne, elle n'est pas coupée en deux lignes mais rognée à gauche et à droite ; le milieu reste lisible. Pour la voir entièrement, élargir la colonne ou choisir un palier plus petit.

### Réveils

Le mode réveil accueille autant de réveils que voulu. À la création, on choisit l'heure, un nom et le motif de répétition : une fois, tous les jours ou certains jours de la semaine. L'heure passe par une commande à chiffres, une saisie invalide est donc impossible. Chaque réveil s'active séparément sans être supprimé ; un réveil unique se désactive après avoir sonné.

Un réveil échu affiche un avis que l'on confirme ou reporte d'une durée réglable (Paramètres → Horloge). Si aucune fenêtre de l'application n'est au premier plan, une notification système s'y ajoute ; un clic ramène l'application au premier plan.

### Minuteur et chronomètre

Le mode minuteur liste les minuteurs avec temps restant et barre de progression. Trois boutons lancent des durées courantes aussitôt, les durées libres passent par une commande heures, minutes et secondes. Démarrage, pause et remise à zéro agissent par minuteur. Le temps restant se calcule à partir d'horodatages plutôt que par décompte : un minuteur continue donc correctement même si la fenêtre était en arrière-plan ou si l'application a été fermée entre-temps. Un minuteur écoulé affiche un avis et se confirme ou se relance.

Le chronomètre compte à l'endroit, avec centièmes. Outre démarrage, pause et remise à zéro, il enregistre des temps de tour ; le tour le plus récent est en haut.

### Avis dans toutes les fenêtres

Un réveil échu et un minuteur écoulé affichent leur avis dans chaque fenêtre ouverte de l'application, y compris les fenêtres d'une autre zone, les fenêtres sans zone et les fenêtres de livre et de bibliothèque. Tous deux appartiennent à l'application entière et à aucune zone ; leurs avis n'indiquent donc pas de provenance. L'avis se traite dans n'importe quelle fenêtre, et le traitement agit une seule fois : l'avis disparaît ensuite de toutes les fenêtres, et une seconde action presque simultanée dans une autre fenêtre reste sans effet. Si plusieurs réveils ou minuteurs sont échus en même temps, chaque fenêtre les rassemble dans un seul dialogue. Une fenêtre ouverte plus tard affiche elle aussi un avis pas encore traité.

La notification système n'apparaît que si aucune fenêtre de l'application n'est au premier plan, et une seule fois par avis, même avec plusieurs fenêtres ouvertes. C'est le système d'exploitation qui l'affiche ; sans son service de notification, seul l'avis dans l'application demeure.

### Calendrier mensuel

Le mode calendrier affiche un mois sous forme de grille : les jours de la semaine en en-tête, lundi en premier, le jour courant mis en évidence, les jours des mois voisins atténués. La colonne des semaines à gauche se désactive et se réactive dans les réglages, sous « Calendrier ».

La navigation se trouve au-dessus du tableau. Les flèches simples feuillettent un mois, les doubles une année ; « Aujourd'hui » ramène au mois courant. Un clic sur le libellé du mois ouvre la saisie de l'année : quatre positions de chiffres qui se règlent avec les touches fléchées, se changent avec gauche et droite et se fixent directement en tapant un chiffre. Une année invalide ne peut pas être saisie, et la touche Entrée ou la coche l'applique.

Les jours sont en simple affichage. Le calendrier sert à la consultation, par exemple pour savoir sur quel jour de la semaine tombe une date lointaine ; il ne mène ni aux journaux ni aux rendez-vous. Le panneau Calendrier des journaux est là pour cela.

### Limite

Les réveils et les minuteurs ne se déclenchent que si l'application tourne. Application fermée, il n'y a pas d'avis, et une heure de réveil passée entre-temps n'est pas rattrapée au démarrage suivant. Un minuteur en cours, lui, continue correctement et se déclenche dès que le temps restant est écoulé.

### Extension

L'horloge relève de l'extension activable « Horloge » (Paramètres → Extensions). Désactivée, le panneau, le bouton de la barre d'état, l'entrée de menu et la zone de réglages disparaissent ; aucun réveil ni minuteur n'est alors surveillé.

## Ligne de titre

Au-dessus du document, le nom de fichier sans extension apparaît comme une ligne de titre compacte, façon en-tête — sans numéro de ligne, fixe au défilement et dans les quatre vues (dans la vue partagée une seule fois, au-dessus de la colonne du texte source). Les sous-pages affichent leur nom logique complet en notation avec barres obliques, la partie parente apparaissant atténuée ; les documents sans nom affichent l'espace réservé « Sans titre ». Les pages du manuel et système n'ont pas de ligne de titre.

### Renommer directement

Un clic sur le titre (ou `Entrée` ou `F2` sur la ligne ayant le focus) le rend modifiable ; `Entrée` ou un clic à l'extérieur valide, `Échap` annule, un texte inchangé se termine en silence. La validation renomme le fichier via le mécanisme de renommage normal : les liens vers le fichier sont mis à jour selon le paramètre « Mettre à jour les liens dans les autres fichiers », le fichier compagnon suit, une page avec des sous-pages emporte tout son arbre de sous-pages. Les modifications non enregistrées sont enregistrées au préalable. Sur une **sous-page**, seul son propre segment de nom est modifiable ; la partie parente le précède sans être modifiable, et une barre oblique y est refusée. Sur une page sans page parente, une barre oblique en fait au contraire une sous-page. La boîte de dialogue de renommage (Fichier → Autres fonctions de fichier → Renommer…) reste disponible comme voie avec aperçu et rapport de résultat, et c'est aussi là que le nom complet d'une sous-page peut être modifié.

Les noms invalides (vides, caractères non autorisés) et les collisions de noms sont signalés par une indication directement sous le titre ; le fichier reste alors inchangé. Pour les documents sans nom, valider un nom déclenche « Enregistrer sous » avec ce nom prérempli.

### Extension

La ligne de titre appartient à l'extension commutable « Ligne de titre » (Paramètres → Extensions). Une fois désactivée, la ligne disparaît entièrement ; le nom de fichier reste visible via le titre de l'onglet et le titre de la fenêtre, et le renommage reste accessible par la boîte de dialogue.
