# Événements

La gestion des événements conserve **les rendez-vous, anniversaires, dates anniversaires et dates de projet** directement dans le document : sous forme de bloc d'événements intégré avec ses propres lignes de données ou d'agrégation via les propriétés du frontmatter à partir des fichiers de la zone. Chaque entrée affiche l'**écart de temps par rapport à aujourd'hui ou, si une fin est définie, l'intervalle jusqu'à la fin** en quatre échelons, ainsi que des jalons, la récurrence annuelle, des filtres, cinq vues supplémentaires et des liens entre événements.

La fonction fait partie des [extensions internes](extensions.md) (« Événements ») et requiert les [Profils de propriétés](property-profiles.md) — tant que la gestion des événements est activée, cette extension ne peut pas être désactivée. Désactivé, le bloc reste un bloc de code ordinaire.

## Structure du bloc

Un bloc de code avec le tag de langue `perspective-events` contient des directives d'en-tête facultatives et des lignes de données ; la commande « Insérer un bloc d'événements » (via la palette de commandes, un raccourci peut être attribué dans les paramètres) insère un bloc vide à la position du curseur :

````markdown
```perspective-events
| 2020-01-01 | | Lancement du projet Alpha | projekt | Note de lancement | | | | |
| 1990-03-10 | | Anniversaire d'Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Phase du projet | projekt | | | | | |
```
````

Au rendu, la table d'événements apparaît avec des badges de catégorie et la colonne « Écart avec aujourd’hui ou la fin » :

```perspective-events
| 2020-01-01 | | Lancement du projet Alpha | projekt | Note de lancement | | | | |
| 1990-03-10 | | Anniversaire d'Anna | geburtstag | | x | | | |
| 2024-11-11 | 2025-02-11 | Phase du projet | projekt | | | | | |
```

Chaque ligne de données porte neuf cellules dans un ordre fixe :

| Cellule | Champ | Contenu |
|---|---|---|
| 1 | Date | date `AAAA-MM-JJ` |
| 2 | Fin | date facultative pour les durées |
| 3 | Événement | le texte de l'événement (obligatoire) |
| 4 | Catégorie | l'une des huit valeurs de catégorie |
| 5 | Notes | multiligne, saut de ligne avec `\n` |
| 6 | annuel | `x` = récurrence annuelle |
| 7 | Identifiant | attribué automatiquement dès que l'entrée est liée |
| 8 | Prédécesseur | liste d'identifiants, séparés par des virgules |
| 9 | Successeur | liste d'identifiants, séparés par des virgules |

Un `|` dans le texte s'écrit `\|`, un antislash `\\`. Les problèmes de valeur d'entrées individuelles (date manquante ou invalide, fin avant le début, catégorie inconnue) sont des **indications souples** — l'entrée reste visible. Les erreurs de structure du bloc (directive inconnue, trop de cellules) verrouillent l'édition jusqu'à ce que la source soit corrigée.

## Modèle de champs : le profil interne

Les champs d'événement sont définis comme un **profil de propriétés interne** fixe nommé `Ereignis`. Il apparaît automatiquement dans la résolution de profil et dans la liste des profils des paramètres (marqué, non modifiable) et agit même sans dossier de profils configuré. Détails sur le mécanisme des profils sur la page [Profils de propriétés](property-profiles.md).

| Champ | Type |
|---|---|
| `event-date` | Date |
| `event-end` | Date |
| `event-text` | Texte |
| `event-category` | choix parmi les huit valeurs de catégorie |
| `event-notes` | texte multiligne |
| `event-recurring` | Booléen |
| `event-predecessors` | Liste |
| `event-successors` | Liste |

Les huit valeurs de catégorie sont `geburtstag`, `todestag`, `jahrestag`, `jubilaeum`, `projekt`, `termin`, `erinnerung` et `sonstiges` — des valeurs techniques dans la source, affichées sous forme de noms localisés dans des badges colorés. Chaque catégorie a sa propre couleur, que les vues supplémentaires utilisent également ; une entrée sans catégorie porte le badge « Aucune ».

## Modifier dans le tableau

Le tableau est directement modifiable dans la vue partagée, en mode direct **et dans la vue lecture** (les pages du manuel et les intégrations restent en lecture seule). Chaque validation réécrit dans le bloc de code, comme une seule étape d'annulation.

- **Ajouter** : ligne de formulaire sous le tableau ; le texte de l'événement est le champ obligatoire, le symbole 📅 ouvre un sélecteur de calendrier pour les champs de date. `Ctrl+Entrée` ajoute l'entrée, « Réinitialiser » vide le formulaire ; seule la case « annuel » garde son état.
- **Modifier** : un double-clic sur la ligne ou son action crayon ouvre les champs de saisie ; `Entrée` valide, `Échap` annule.
- **Dupliquer** : crée à la fin du bloc une copie de l'entrée, volontairement sans liens.
- **Supprimer** : après confirmation ; les liens d'autres entrées vers l'entrée supprimée sont également nettoyés.

Le champ des notes accepte plusieurs lignes, `Entrée` y commence une nouvelle ligne. Une fin antérieure à la date est refusée à l'ajout et à la modification (« La fin doit être postérieure à la date. ») ; le même jour est autorisé. Si une telle fin figure déjà dans la source, elle reste une indication souple.

Si un bloc d'événements se trouve dans une citation, dans un callout (`> [!note]`), dans un élément de liste ou dans une liste de définitions, une modification dans l'affichage est refusée avec le message « Bloc d'événements introuvable sans ambiguïté dans la source, modification annulée ». Un tel bloc se modifie dans la source. Dans un bloc conteneur (`::: note`, aussi en boîte neutre) et dans un bloc multicolonne, il reste utilisable.

### Écart de temps et récurrence annuelle

La colonne « Écart avec aujourd’hui ou la fin » dépend de la présence d'une fin :

- **Avec une fin**, elle affiche l'intervalle de la date à la fin, sans indication de sens.
- **Sans fin**, elle affiche la distance par rapport à aujourd'hui avec le sens « passé », « à venir » ou « aujourd'hui ». Il en va de même si la fin précède la date.

Les deux apparaissent en quatre échelons, par années, mois, semaines et jours, calculés au calendrier près. Les parties de valeur zéro sont omises, les lignes identiques n'apparaissent qu'une fois.

En cas de récurrence annuelle, la colonne « Fin » indique la prochaine occurrence avec l'âge atteint à ce moment-là, par exemple « 2027-03-10 (37) », et en dessous le compte à rebours en jours, le jour même « aujourd’hui ! ». Si une année de jubilé se situe au plus cinq ans après cette occurrence, une indication comme « 40e dans 3 ans » s'y ajoute. Le 29 février tombe le 1er mars les années non bissextiles.

### Jalons

Les événements signalent des distances rondes comme jalons : multiples de mille en jours, multiples de cent en semaines, multiples de cent en mois, années pleines ainsi que les années de jubilé 10, 18, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90 et 100. Si une fin est définie, c'est l'intervalle jusqu'à la fin qui compte, sinon la distance par rapport à aujourd'hui.

## Trier et filtrer

Un clic sur l'en-tête de colonne trie par date, fin, événement ou catégorie (un nouveau clic inverse le sens ; par défaut, date décroissante, les valeurs vides se placent à la fin).

Au-dessus de l'affichage se trouve toujours une ligne avec deux commandes :

- **Recherche** (« Rechercher… ») : parcourt le texte, les notes, la date, la fin ainsi que le nom et l'identifiant de la catégorie ; les correspondances dans le texte et les notes sont mises en évidence.
- « Trier par » : le choix « Date », « Date de fin », « Événement » ou « Catégorie » et un bouton pour le sens. Les deux correspondent au même tri que l'en-tête de colonne et ne sont utilisables que dans le tableau.

Le bouton de filtre à la fin de la barre des vues ouvre le panneau « Filtres avancés ». Il combine la sélection de catégorie, y compris « Aucune », la période avec des préréglages comme « Aujourd'hui », « Cette semaine » ou « 30 prochains jours », les filtres supplémentaires « uniquement avec notes », « uniquement récurrentes » et « uniquement avec durée » ainsi que les filtres enregistrés ; « Tout réinitialiser » vide tout, recherche comprise.

- La **période** couvre toute entrée dont l'intervalle la touche, les deux limites comprises. Sans fin, c'est la date qui compte ; en cas de récurrence annuelle, la date d'origine.
- Sous la ligne de recherche, après « Filtres : », se trouve **une marque par filtre**, dont la croix le retire individuellement : une par catégorie, une pour la période et une par filtre supplémentaire. La recherche ne reçoit pas de marque.
- Replier le panneau masque seulement les commandes, les filtres restent actifs. Le bouton de filtre reste alors mis en évidence et indique le nombre de filtres, sans compter la recherche.
- **Sous l'affichage**, chaque vue indique le nombre d'entrées, avec un filtre ou une recherche sous la forme « 3 sur 12 entrées » ; le tableau de bord indique toujours le total.

Les filtres nommés peuvent être enregistrés, texte de recherche compris, comme directive `filter:` dans le bloc et appliqués à nouveau via le panneau :

````markdown
```perspective-events
filter: Récurrents := recurring=x
filter: Anniversaires := categories=geburtstag; from=2026-01-01
| 1990-03-10 | | Anniversaire d'Anna | geburtstag | | x | | | |
```
````

La directive porte des paires `Nom := Clé=Valeur`, séparées par `;` : `text`, `categories` (séparées par des virgules, `none` = sans catégorie), `from`, `to` ainsi que les indicateurs `notes`, `recurring` et `timespan` (`x` = activé). Un `;` dans la valeur s'écrit `\;`.

### Raccourcis dans le bloc

Trois raccourcis s'appliquent tant que le focus se trouve dans le bloc d'événements, par exemple après un clic dans le bloc :

| Touches | Effet |
|---|---|
| `Ctrl+F` | place le focus dans la recherche du bloc |
| `Ctrl+Maj+F` | ouvre le panneau « Filtres avancés » avec le focus sur le début de la période |
| `Échap` | dans le champ de recherche ou panneau ouvert, réinitialise tous les filtres ainsi que la recherche et ferme le panneau |

Pendant la modification d'une ligne et dans les boîtes de dialogue, `Échap` ne s'applique que là. En dehors du bloc, `Ctrl+F` ouvre la recherche de l'application et `Ctrl+Maj+F` active ou désactive le mode focus. Les trois raccourcis du bloc sont fixes et ne suivent pas une réaffectation dans les paramètres. Dans les pages du manuel, il est possible de filtrer et de rechercher ; les filtres nommés ne peuvent y être ni enregistrés ni supprimés.

## Vues

Le commutateur au-dessus du bloc bascule entre **Tableau, Tableau de bord, calendrier mensuel, calendrier hebdomadaire, Chronologie et Gantt** ; le choix est écrit dans le bloc comme directive `view:` (`table`, `dashboard`, `month`, `week`, `timeline`, `gantt`). Les réglages de recherche et de filtre agissent dans toutes les vues sauf le tableau de bord.

Les entrées à récurrence annuelle sans fin apparaissent dans les deux calendriers et dans la chronologie à chaque occurrence de la période affichée, jamais avant leur année d'origine. Au changement de vue, ces trois vues gardent leur position.

### Tableau de bord

```perspective-events
view: dashboard
| 1990-03-10 | | Anniversaire d'Anna | geburtstag | | x | | | |
| 2026-07-20 | | Atelier | termin | | | | | |
| 2026-08-30 | | Fête d'été | jahrestag | | x | | | |
```

Le tableau de bord résume toutes les entrées du bloc en quatre tuiles ; la recherche et les filtres n'y agissent pas :

- « À venir » : les événements d'aujourd'hui jusqu'à dans 30 jours, regroupés en « Aujourd’hui », « Cette semaine », « Ce mois-ci » et « Plus tard ».
- « Passés récemment » : les événements des sept derniers jours, le plus récent en premier.
- « Jalons » : au plus dix valeurs rondes des dix prochaines années, à savoir des anniversaires ronds en cas de récurrence annuelle et des nombres de jours ronds pour toutes les entrées.
- « Statistiques » : total, nombre par catégorie ainsi que l'événement le plus ancien et le prochain.

Un clic sur une ligne passe au tableau et y ouvre la modification de l'entrée. Si le bloc est en lecture seule ou si une autre ligne est en cours de modification, le clic mène seulement à la ligne du tableau.

### Calendrier mensuel et hebdomadaire

Dans le **mois**, chaque entrée est un point de la couleur de sa catégorie, le texte apparaît en infobulle sur le point. Il y a au plus trois points par jour, « +n » compte les autres. Un intervalle porte un point à chacun de ses jours. Sur les jours du mois affiché, le week-end et le jour même sont mis en évidence.

Un clic sur un jour ouvre la **fenêtre du jour** avec toutes les entrées de ce jour : catégorie, texte, notes, intervalle et, en cas de récurrence annuelle, la date d'origine. « Modifier » mène à la ligne du tableau. La fenêtre se ferme avec la croix, le bouton, un clic à côté ou `Échap`. Elle n'affiche que les entrées correspondant aux filtres définis.

La **semaine** indique dans son titre la semaine de l'année avec sa période et affiche toutes les entrées de chaque jour avec leur texte ; celles à récurrence annuelle portent l'âge, par exemple « (37) ». Un clic sur une entrée mène à la ligne du tableau, un clic sur le libellé du jour ouvre la fenêtre du jour.

### Chronologie

La chronologie place les entrées sur un axe temporel avec des colonnes de mois, le mois en cours est mis en évidence. Les dates isolées et les occurrences annuelles apparaissent sous forme de **points**, les intervalles sous forme de **barres**, une ligne marque le jour même. La période affichée couvre 3, 6 ou 12 mois ; les flèches « Plus tôt » et « Plus tard » déplacent l'axe de cette durée, « Aujourd’hui » ramène au jour actuel. Un clic sur un point ouvre la fenêtre du jour, un clic sur une barre mène à la ligne du tableau.

### Gantt

La vue Gantt place les événements sous forme de barres sur un axe temporel commun, une ligne par entrée, triées par date ; la couleur provient de la catégorie. Une entrée avec une fin devient une barre couvrant sa durée. Une entrée passée sans fin est une **barre ouverte** jusqu'à la ligne du jour : elle s'y estompe sans arrondi et indique « depuis le AAAA-MM-JJ » dans son infobulle. Une entrée sans fin à partir d'aujourd'hui est un losange à sa date. Des lignes pointillées relient prédécesseurs et successeurs, une ligne verticale marque le jour même.

```perspective-events
view: gantt
| 2026-07-06 | 2026-07-31 | Phase de conception | projekt | | | e1 | | e2 |
| 2026-08-03 | 2026-09-11 | Réalisation | projekt | | | e2 | e1 | |
| 2026-08-01 | | Validation | termin | | | | | |
```

La granularité de l'axe découle de l'étendue : les étendues courtes affichent des jours, les moyennes des semaines, les longues des mois. L'axe va au moins jusqu'à aujourd'hui. Pour une résolution plus fine, restreignez la période avec le filtre. Les événements à récurrence annuelle se placent à leur **date d'origine** et portent le signe ↻. À côté du nom, ★ signale un jalon atteint ; une flèche vers la gauche indique le nombre de prédécesseurs, une flèche vers la droite le nombre de successeurs. Un clic sur une barre ou un losange mène à la ligne du tableau. Les entrées sans date valide n'apparaissent que dans le tableau. Les barres ne se déplacent pas par glissement ; les dates se modifient dans la vue tableau.

## Agrégation via le frontmatter

Au lieu de ses propres lignes de données, le bloc peut collecter les événements **à partir des fichiers de la zone** : une directive `query:` marque l'agrégation, les lignes de données ne sont alors pas autorisées. L'ensemble de base est constitué de tous les fichiers de la zone dont le champ d'association nomme le profil `Ereignis` ; les données d'événement proviennent de leurs champs de frontmatter (`event-date`, `event-text`, …).

````markdown
```perspective-events
query: WHERE event-category = 'geburtstag'
```
````

Le texte de requête utilise le langage à clauses de la [Requête Perspective](frontmatter-query.md) (`FROM`, `WHERE`, comparaisons, fonctions) ; une requête vide collecte tous les fichiers avec le profil `Ereignis`. Les fichiers du [dossier de modèles](templates.md) en sont exclus ; l'agrégation ne les collecte que si `FROM` nomme expressément le dossier, par exemple `FROM "Modèles"`. Les valeurs de texte sont entre guillemets (`'geburtstag'`) — un mot nu serait une référence de champ.

- **Clic sur une ligne** ouvre le fichier source ; l'origine de chaque entrée reste visible.
- **La maintenance réécrit** : les modifications dans le tableau agrégé arrivent dans le frontmatter du fichier source, même s'il n'est pas ouvert. Si le fichier source est ouvert avec des modifications non enregistrées, une indication y renvoie ; s'il a été modifié entre-temps sur le disque, rien n'est écrit (indication de conflit). Si une autre voie modifie le fichier précisément pendant l'écriture, l'application le relit et réessaie sans rien signaler, au plus trois fois, avant que la même indication n'apparaisse.
- **Limites** : l'ajout et la suppression n'existent pas dans l'agrégation — les nouveaux fichiers d'événement naissent comme des documents ordinaires avec le profil `Ereignis`. L'agrégation nécessite une zone ouverte avec index.

## Liens

Les événements peuvent être chaînés comme **prédécesseurs et successeurs** — dans le bloc via des identifiants attribués automatiquement (cellules 7 à 9), dans l'agrégation via les champs de liste `event-predecessors`/`event-successors` avec des références de fichier. Les deux côtés sont toujours maintenus ensemble.

- **Affichage** : sous la date se trouvent une flèche vers la gauche avec le nombre de prédécesseurs et une flèche vers la droite avec le nombre de successeurs, chacune seulement s'il y en a. L'infobulle énumère les entrées liées avec leur date et leur texte.
- **Saut** : un clic sur un nombre ouvre une petite liste des entrées liées, un clic dans cette liste mène à l'entrée.
- **Gestion** : pendant la modification d'une ligne, quatre boutons se trouvent sous la date : « ← + » pour « Définir un prédécesseur », « ← n » pour « Gérer les prédécesseurs (n) », « → + » pour « Définir un successeur » et « → n » pour « Gérer les successeurs (n) » ; n est le nombre actuel, l'infobulle indique la fonction. Pour définir un lien, une boîte de dialogue avec champ de filtre sélectionne exactement une entrée, « Ajouter » la reprend. Dans la gestion, « Retirer » retire un lien sans demander de confirmation. `Échap`, la croix et « Annuler » ou « Fermer » ferment la boîte de dialogue ; un clic à côté ne la ferme pas.
- Une entrée ne peut être liée ni à elle-même, ni deux fois dans le même sens. Les modifications non enregistrées de la ligne en cours sont conservées lors de la liaison. Dans l'agrégation, le même affichage et les mêmes boîtes de dialogue s'appliquent.
- Les identifiants n'apparaissent qu'avec le premier lien ; la duplication ne reprend aucun lien, la suppression nettoie les deux côtés.
- Les liens ne relient que des entrées du même monde — entrées de bloc entre elles ou fichiers entre eux, pas au-delà de la frontière.
- Les références orphelines (cible supprimée ou renommée) apparaissent dans la liste des entrées liées avec une indication souple.

## Comportement précédent

La page de paramètres « Événements » (Fichier → Paramètres… → Événements, dans le groupe « Extensions (internes) ») contient la section « Comportement précédent » avec dix options. Par défaut, toutes sont désactivées et la description de cette page s'applique. Une option activée change exactement un endroit, immédiatement et dans toutes les fenêtres et tous les documents ; les documents eux-mêmes restent inchangés. La page de paramètres n'apparaît que tant que l'extension « Événements » est activée.

| N° | Option | Effet lorsqu'elle est activée |
|---|---|---|
| 1 | Écart de temps précédent : calculer jusqu’à aujourd’hui même si une fin est définie | La colonne s'appelle « Écart de temps » et calcule jusqu'à aujourd'hui même si une fin est définie, tout comme les jalons ; la durée figure en plus dans la colonne « Fin ». |
| 2 | Format précédent de l’écart de temps : afficher aussi les parties de valeur zéro | Les échelons indiquent aussi les parties de valeur zéro. |
| 3 | Anniversaire précédent d’un 29 février : le 28 février les années non bissextiles | L'occurrence d'un 29 février tombe le 28 février les années non bissextiles. |
| 4 | Chronologie précédente : afficher les événements sous forme de liste par année et par mois | Au lieu de l'axe temporel, la chronologie affiche une liste regroupée par année et par mois ; une entrée à récurrence annuelle y figure une seule fois, à sa prochaine occurrence. |
| 5 | Tableau de bord précédent : afficher les dix prochains événements, appliquer les filtres et aller à la ligne d’un clic | Le tableau de bord affiche les dix prochains événements, les jalons et la répartition par catégorie ; la recherche et les filtres agissent, un clic mène à la ligne du tableau. |
| 6 | Calendrier précédent : afficher les entrées avec leur texte dans le mois et limiter le nombre d’entrées dans la semaine | Le mois affiche jusqu'à trois entrées avec leur texte par jour, la semaine jusqu'à huit ; un clic sur une entrée mène à la ligne du tableau, les calendriers n'ont pas de fenêtre du jour. |
| 7 | Contrôle précédent d’une fin antérieure au début : avertir seulement, l’enregistrement reste possible | Une fin antérieure à la date peut être enregistrée et porte une indication souple. |
| 8 | Couleurs de catégorie précédentes : utiliser les couleurs d’EM4me | Les badges et les vues utilisent les couleurs d'EM4me ; le badge « Aucune » est omis. |
| 9 | Liens précédents : afficher un nombre total avec une fenêtre de sélection | Au lieu des nombres séparés figure un signe de chaîne avec le total ; un clic dessus ouvre une fenêtre de sélection avec une recherche et des bascules pour prédécesseur et successeur. |
| 10 | Vue Gantt précédente : afficher les événements sans fin sous forme de losange et les récurrents à leur prochaine occurrence | Toute entrée sans fin est un losange, celles à récurrence annuelle se placent à leur prochaine occurrence, et l'axe se termine avec la dernière entrée. |

## Export

L'export portable convertit les blocs d'événements intégrés en tableaux statiques avec des textes finalisés dans la langue d'export (sans fin, la colonne « Écart avec aujourd’hui ou la fin » calcule au moment de l'export) ; les blocs d'agrégation restent des blocs de code, car leur contenu dépend de la zone.
