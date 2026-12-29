# Vues et affichage

L'apparence d'un document se décide à deux niveaux. La **vue** appartient à l'onglet : elle détermine si le document est montré rendu, en source, partagé ou en direct. L'**apparence** vaut pour toute l'application : thème, zoom, largeur du contenu et polices. Cette page réunit les deux niveaux et nomme l'emplacement de chaque réglage.

## Les huit vues

Chaque onglet se trouve dans exactement une des huit vues. Le mode choisi vaut par onglet et non globalement : un document peut rester ouvert en rendu pendant qu'un deuxième est édité en source à côté.

| Vue         | Ce qu'elle montre                                     | Raccourci par défaut |
| ----------- | ----------------------------------------------------- | -------------------- |
| **Rendu**   | uniquement le résultat mis en forme                   | `Ctrl+1`             |
| **Partagé** | la source et le résultat côte à côte                  | `Ctrl+2`             |
| **Source**  | uniquement la source Markdown                         | `Ctrl+3`             |
| **Direct**  | la source, mise en forme là où l'on écrit             | `Ctrl+4`             |
| **Carte mentale** | la structure du document sous forme de carte    | `Ctrl+5`             |
| **Canevas** | une surface avec cartes et connexions issue du document | `Ctrl+6`             |
| **Tableau** | les tâches du document en tableau Kanban              | `Ctrl+7`             |
| **Diapositives** | les diapositives d'une présentation, l'une après l'autre | `Ctrl+8`             |

Le changement se fait par les boutons de la barre d'état ou par le haut du menu Affichage ; la carte mentale se trouve dans le menu et sur son raccourci, pas dans la barre d'état, le bouton du canevas reste atténué tant que le document ne porte pas de surface Canvas, le bouton du tableau de même tant que le document n'est pas un tableau Kanban, et celui des diapositives tant qu'il n'est pas une présentation. La vue qu'obtient un onglet nouvellement ouvert se règle dans la section « Comportement » des paramètres.

### Mode direct

Le mode direct rend le Markdown directement dans l'éditeur : gras et italique, liens, tableaux, code, images, formules KaTeX et diagrammes Mermaid apparaissent tels qu'ils sont dans le résultat rendu. Lorsque le curseur se trouve dans une ligne, cette ligne précise montre sa source brute et reste modifiable. Le va-et-vient entre écrire et vérifier disparaît ainsi. Quelques différences de style subsistent avec la vue rendue : les citations et les commentaires HTML sont ici en italique, et le code dans le texte ainsi que les insertions et suppressions de Critic Markup n’ont pas de fond coloré.

**Les tableaux en syntaxe pipe font exception à cette règle.** Ils restent mis en forme même lorsque le curseur s’y trouve : le clic atteint la cellule, la tabulation et les flèches mènent de cellule en cellule, et ce que vous saisissez arrive au bon endroit de la source. Si vous avez besoin de la syntaxe brute d’un tableau — la ligne de séparation avec ses deux-points d’alignement, par exemple —, passez à la vue code source ou à la vue partagée. Une [Perspective Table](perspective-table.md), en revanche, s’ouvre en texte source au clic, et le curseur se place dans la ligne de la cellule cliquée ; c’est aussi le cas lorsque la modification est désactivée. Un clic sur un lien dans une cellule ouvre en revanche sa cible.

**Saisir dans une cellule.** La tabulation dans la dernière cellule de la dernière ligne ajoute une nouvelle ligne avec le même nombre de colonnes et place le curseur dans sa première cellule, exactement comme dans la vue code source ; Maj+Tab n’en ajoute pas. Ce que vous saisissez dans une cellule est repris quelle que soit la façon de quitter la cellule : avec Entrée, Tab ou une flèche, par un clic dans une autre cellule ou n’importe où hors du tableau, à l’enregistrement, au changement de document ou de vue et à la fermeture du document. Échap abandonne la saisie de la cellule. Tant qu’une cellule est ouverte, Ctrl+Z annule ce qui y a été saisi ; l’annulation dans le document agit dès que la cellule est quittée.

**Clic droit dans une cellule.** Il place le curseur dans la cellule cliquée et y ouvre le [menu contextuel](context-menu.md) ; ses fonctions, par exemple celles du sous-menu **Tableau**, agissent à cet endroit. Une saisie en cours est conservée.

**Suggestions dans une cellule.** Après `[[` et `#`, la même [liste de suggestions](linking.md) que dans le texte apparaît à la cellule, avec les mêmes entrées dans le même ordre. Les flèches haut et bas choisissent, Entrée valide, Échap ferme seulement la liste et laisse la cellule ouverte ; tant que la liste est ouverte, les flèches et Entrée ne mènent pas à une autre cellule. Aucun marqueur de tâche n’est proposé dans une cellule, car une ligne de tableau n’est pas une ligne de tâche. La même liste apparaît dans une cellule texte de la [Perspective Datatable](datatable.md), là aussi dans la vue partagée.

**Les liens dans le texte courant sont signalés en permanence.** Ils portent leur soulignement en tout temps, sans que la souris doive se trouver dessus — liens wiki comme liens Markdown, vers un document comme vers une adresse extérieure. La vue rendue ne souligne un lien qu’au survol de la souris ; dans la vue où l’on écrit, en revanche, il doit être visible sans effort qu’un texte porte un lien. Sur la ligne du curseur, la syntaxe brute apparaît comme d’habitude.

### Carte mentale

La carte mentale montre les titres et les listes du document sous forme d'arbre, et le texte courant comme note sur le nœud. Elle appartient à l'extension du même nom et disparaît avec elle ; structure, manipulation, la recherche dans la carte, les cinq positions de la racine et la valeur par document sont décrites sur la page [Vue carte mentale](mindmap.md).

### Canevas

Le canevas montre une surface avec des cartes et des connexions qui se trouve dans le document lui-même. Il appartient à l’extension du même nom et disparaît avec elle ; il dépend de plus du document et n’est sélectionnable que si celui-ci porte une surface Canvas. Structure, manipulation, plusieurs surfaces et le format de stockage sont décrits sur la page [Surface Canvas](canvas.md).

### Tableau

Le tableau montre les tâches du document sous forme de tableau Kanban : les listes nommées du document comme colonnes, les lignes de tâche qu'elles contiennent comme cartes. Il appartient à l'extension « Kanban » et disparaît avec elle ; comme le canevas, il dépend du document et n'est sélectionnable que si celui-ci porte la marque d'en-tête d'un tableau. Créer et convertir, manipuler cartes et colonnes, déplacer à la souris, échéances, tags, limite, archive et filtre, les paramètres du tableau, le lien entre carte et note ainsi que le format d'enregistrement sont décrits sur la page [Tableau Kanban](kanban.md).

### Diapositives

La vue Diapositives montre une présentation diapositive par diapositive, avec compteur et défilement ; c'est d'elle que se lancent la vue d'ensemble des diapositives, le diaporama en plein écran ou dans une fenêtre séparée et le mode présentateur. Elle appartient à l'extension « Vue présentation » et disparaît avec elle ; comme le canevas et le tableau, elle dépend du document et n'est sélectionnable que si celui-ci porte l'indicateur `presentation: true` dans son en-tête. La règle de séparation, les clés de pilotage, les indications par diapositive, les thèmes y compris les thèmes propres, les notes de l'orateur, le diaporama, le mode présentateur et les exports des diapositives en PDF, en pages HTML, en fichier PowerPoint et en images sont décrits sur la page [Présentation](presentation.md).

### Modifier

Le mode modification active l'éditeur et agit dans la vue source, la vue partagée et la vue directe (défaut `Ctrl+E`, crayon dans la barre d'état, Affichage → Modifier). Un clic sur le crayon dans la vue de lecture pure bascule d'elle-même vers une vue d'édition et y active l'éditeur. Laquelle est déterminée par le réglage « Vue lors du passage en mode édition » (Fichier → Paramètres… → Comportement ; Partagé, Source et Direct sont proposées, Partagé par défaut). Si la vue est déjà l'une des trois, elle reste — le crayon n'y active que l'éditeur. La vue de lecture elle-même montre le mode modification désactivé. Un passage par elle ne le change pourtant pas : s'il était actif auparavant, il l'est de nouveau au retour dans la vue source, la vue partagée ou la vue directe ; s'il était inactif, il le reste. Les moyens de mise en forme du mode modification sont décrits par les pages [Menu contextuel de l'éditeur](context-menu.md) et [Barre de format](toolbar.md).

## Affichage de l'éditeur

Le sous-menu Affichage → Affichage de l'éditeur regroupe les cinq interrupteurs qui concernent l'éditeur lui-même. Les mêmes interrupteurs se trouvent sous forme d'icônes dans la barre d'état.

- **Pliage** affiche la gouttière de pliage au bord gauche : titres, listes et blocs s'y replient, et la hiérarchie reste visible comme trace.
- **Numéros de ligne** affiche la colonne des numéros.
- **Retour à la ligne** coupe les longues lignes au bord de la fenêtre au lieu de défiler horizontalement. La suite d'une ligne renvoyée commence au niveau de retrait de son contenu : pour une entrée de liste derrière la puce, pour une entrée numérotée derrière le numéro, pour une tâche derrière la case à cocher, numérotée ou non, pour une ligne en retrait à son propre retrait. Un paragraphe sans retrait reste aligné à gauche.
- **Synchronisation du défilement** couple les deux moitiés de la vue partagée : en faisant défiler la source, le résultat suit par le contenu, et inversement. L'interrupteur vaut par onglet.
- **Défilement machine à écrire** garde la ligne du curseur centrée verticalement dès que le curseur bouge. Il n'agit qu'en mode modification.

Les trois premiers interrupteurs sont **liés au document** : leur valeur passe dans le frontmatter du fichier (`fold-gutter`, `line-numbers`, `word-wrap`) et voyage avec lui. La bascule y écrit la nouvelle valeur et marque le fichier comme modifié ; un document sans indication propre suit le réglage par défaut sous Fichier → Paramètres… → Apparence. L'ordre de résolution est décrit sur la page [Frontmatter et propriétés](frontmatter.md).

L'emplacement des voies des listes se règle sous Fichier → Paramètres… → Apparence → Voies de hiérarchie des listes. Avec « au bord gauche », la valeur par défaut, les marqueurs de pliage et les lignes de liaison d'une liste à puces ou numérotée se trouvent dans la gouttière de pliage, comme ceux des titres. Avec « dans la structure de la liste », ils se placent en retrait au niveau de la liste, juste devant la puce ou le numéro de l'élément qu'ils plient ; la ligne qui relie les sous-éléments d'un même élément suit le même retrait. Les titres et les autres blocs pliables gardent leur voie au bord gauche dans les deux cas, et ce qui peut être plié reste inchangé. Le choix vaut partout où la voie apparaît, c'est-à-dire dans la vue source, la vue partagée et la vue directe, et s'applique aussitôt dans toutes les fenêtres sans déplier aucune zone repliée. C'est un réglage de l'application et non une propriété du fichier ; si le pliage est masqué pour un document, aucune voie n'apparaît non plus dans la structure de la liste.

## Apparence

### Clair, sombre et système

L'application tourne dans un thème clair ou sombre ; la valeur par défaut suit le thème du système d'exploitation. Le changement passe par l'icône de thème de la barre d'état ou par Affichage → Apparence → Clair/Sombre/Système. Les couleurs qu'utilise un thème se déterminent librement par les jeux de couleurs, voir [Jeux de couleurs](color-schemes.md).

Sous Linux, la valeur par défaut du système dépend de l'environnement de bureau : s'il ne signale aucune préférence clair/sombre, le thème clair reste en place. Le changement manuel y fonctionne sans restriction.

### Mode focus

Le mode focus masque la barre d'onglets, la barre d'état et la barre latérale et ne laisse que le document (Affichage → Apparence → Mode focus, défaut `Ctrl+Maj+F`). La barre de menus reste accessible par `Alt`. `Esc` quitte le mode, sauf si un dialogue ou un menu est justement ouvert. Un état réduit de la barre latérale n'en est pas affecté et reste valable après la sortie.

### Ligne active

La ligne du curseur reçoit un fond discret en mode modification, aussi bien en vue source qu'en vue directe et jusque dans la colonne des numéros de ligne. En vue de lecture pure, elle reste sans marque, parce qu'il n'y a pas de curseur. La teinte est semi-transparente et se pose donc sur n'importe quel jeu de couleurs ; sélection, résultats de recherche et marques du linter restent visibles par-dessus. Interrupteur : Fichier → Paramètres… → Apparence.

### Zoom

Le contenu de chaque onglet s'agrandit et se réduit indépendamment par pas de dix pour cent (défaut `Ctrl + +`, `Ctrl + −`, `Ctrl + 0`, ainsi que `Ctrl` avec la molette). Si le facteur s'écarte de cent pour cent, la barre d'état l'affiche ; un clic dessus réinitialise. Le zoom est volatile et ne survit pas à la fermeture de la fenêtre.

### Largeur du contenu

La largeur du contenu détermine en pourcentage la place qu'occupe l'affichage rendu (20 à 100, valeur par défaut 80). Les valeurs plus étroites restent centrées. Elle vaut pour la vue rendue et la vue partagée ; l'export PDF utilise indépendamment toute la largeur d'impression. Réglage : Fichier → Paramètres… → Apparence.

### Police et taille

La police et la taille se choisissent séparément pour la surface d'édition et pour la vue rendue ; la taille se situe entre 8 et 32. Les valeurs valent pour tous les documents et prennent effet immédiatement dans toutes les fenêtres ouvertes. Réglage : Fichier → Paramètres… → Apparence.

## État de la fenêtre

La position, la taille et l'état agrandi d'une fenêtre sont mémorisés à la fermeture et restaurés au démarrage suivant. Rien n'est à régler pour cela. Ce qui ramène en plus une session entière avec ses onglets est décrit sur la page [Applications, fenêtres et zones](apps-windows.md). L'application mémorise pour chaque document l'endroit où vous l'avez lu en dernier ; c'est décrit dans la section « Position de lecture » de la page [Applications, fenêtres et zones](apps-windows.md).

## Barre d'état

La barre d'état au bord inférieur de la fenêtre est le point de commande qui reste visible dans toutes les vues. Si sa largeur ne suffit pas pour tous les éléments, elle se replie : un menu apparaît à son bord gauche et à son bord droit et recueille les éléments qui ne tiennent plus. Une entrée du menu montre son libellé et son état et agit exactement comme le bouton dans la barre ; quand la fenêtre s'élargit de nouveau, les éléments reviennent, et un menu qui deviendrait vide disparaît. La zone des messages brefs reste visible quelle que soit la largeur, et les commutateurs du milieu se replient en dernier. Un message apparaît au-dessus de la barre ; un message bref tient sur une ligne, un message long passe à la ligne sur trois lignes au plus. Ce qui ne tient toujours pas figure en entier dans l’info-bulle dès que le pointeur de la souris se trouve sur le message, et le message reste affiché tant qu’il y est.

Le moment du repliement se règle avec « Repliement » (Fichier → Paramètres… → Barre d'état). « Automatiquement quand la place manque » est la valeur par défaut et ne range que ce qui ne tient plus ; « Toujours replié » garde les boutons dans les deux menus quelle que soit la largeur de la fenêtre et laisse la barre durablement sobre. La même section porte aussi les boutons de commande personnalisés de la barre et la liste des boutons par défaut masqués, voir [Placement des commandes](command-placement.md).

La façon dont la barre traite les boutons qui ne peuvent rien faire sur le moment se règle avec « Boutons non utilisables » (Fichier → Paramètres… → Barre d'état). Sont concernés les sélecteurs d'affichage et les trois commutateurs d'éditeur du milieu ainsi qu'Éditer, la synchronisation du défilement et l'historique du document à droite — par exemple tant qu'une page système comme les réglages est au premier plan, ou aussi longtemps qu'aucun document n'est ouvert. « Afficher en grisé » est la valeur par défaut : le bouton reste à sa place, est visiblement désactivé et ne réagit pas. « Masquer » le retire de la barre aussi longtemps qu'il ne peut rien faire, et aussi des deux menus de bord de la barre repliée ; dès qu'il peut agir de nouveau, il revient à sa place. Les commutateurs de panneaux à gauche, les boutons de commande personnalisés, le choix de la langue et le commutateur clair/sombre ne connaissent pas cet état et ne sont jamais concernés par ce choix ; le menu Affichage reste lui aussi inchangé et continue d'afficher en grisé les entrées non disponibles.

Les deux boutons fléchés « Précédent » et « Suivant » sont grisés tant qu'aucun pas n'est possible dans leur direction. Même avec « Masquer », ils restent à leur place pour que la barre ne saute pas à chaque pas ; voir la section « Précédent et suivant » de la page [Liens](linking.md).

Un bouton peut donc manquer dans la barre pour trois raisons différentes, et seule la troisième dépend de ce réglage : il est décoché dans la liste des boutons par défaut masqués et reste absent durablement — cette liste agit avant le choix, voir [Placement des commandes](command-placement.md) ; il appartient à une extension désactivée, et la fonction n'existe alors pas, voir [Extensions](extensions.md) ; ou bien il ne peut rien faire sur le moment et le choix est réglé sur « Masquer », auquel cas il revient de lui-même.

## Statistiques de mots

La barre d'état affiche les mots, les caractères et le temps de lecture estimé du fichier actif. Si quelque chose est sélectionné dans l'éditeur, l'affichage bascule sur la sélection. Un clic ouvre un dialogue détaillé avec les paragraphes, les phrases et le nombre de titres par niveau. Le frontmatter, les blocs de code et les formules KaTeX ne sont pas comptés.

## Paramètres

Les paramètres s'ouvrent dans un onglet propre (Fichier → Paramètres…, défaut `Ctrl+,`). Leur navigation se divise en quatre blocs :

- **Général** — tout ce qui vaut pour l'application entière, par exemple apparence, comportement, raccourcis clavier et export.
- **Zone actuelle** — les réglages de la zone ouverte. Le bloc n'apparaît que tant qu'une zone est ouverte. Lorsqu'un livre est ouvert, il s'appelle **Livre actuel**, lorsqu'une bibliothèque est ouverte **Bibliothèque actuelle** ; en première place se trouve alors la section **Informations propres** avec le titre, l'auteur, la description et l'image de couverture, et pour une bibliothèque l'affichage en plus. Les autres sections du bloc restent les mêmes dans les trois cas, voir [Livres](books.md).
- **Extensions (internes)** — le mode de travail qui les bascule en bloc, ainsi que l'activation et la désactivation des extensions fournies, avec leurs propres sections.
- **Extensions (externes)** — la gestion des paquets d'extension installés soi-même.

Les modifications agissent d'abord comme brouillon avec aperçu en direct de l'apparence. Appliquer et OK enregistrent ; les deux ne sont mis en évidence qu'en présence de modifications non enregistrées, sans modification Appliquer est estompé. Annuler ou la fermeture de l'onglet rejette le brouillon. Les valeurs enregistrées valent immédiatement dans toutes les fenêtres ouvertes. Davantage sur les deux blocs d'extensions se trouve sur la page [Extensions](extensions.md).

## Langue

L'interface existe en allemand, anglais, français, espagnol et italien. Le changement passe par le sélecteur de langue de la barre d'état ; les pages du manuel ouvertes changent immédiatement avec lui.

## Barre de menus

La barre de menus porte les trois menus Fichier, Affichage et Aide. `Alt` active la commande au clavier, et les lettres soulignées mènent directement au menu correspondant, par exemple `Alt+F` pour Fichier. Les raccourcis actuellement actifs de toutes les commandes sont listés sur la page [Raccourcis clavier](shortcuts.md).

Tout à la fin du menu Affichage se trouvent les outils de développement. Ils sont volontairement fixés sur `F12` et ne sont pas réaffectables : ce sont des outils de diagnostic et non une partie du travail quotidien.
