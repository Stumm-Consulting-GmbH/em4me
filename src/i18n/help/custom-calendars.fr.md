# Systèmes de calendrier

Des chronologies librement définissables pour des mondes imaginaires et des cas d'usage particuliers : chaque zone peut tenir ses propres blocs de calendrier, dont les calendriers peuvent être construits tout autrement que le calendrier standard habituel — avec leurs propres longueurs de mois, règles intercalaires, cycles hebdomadaires et époques. La fonction fait partie de l'extension « Systèmes de calendrier » et ne vaut que dans le contexte d'une zone : sans zone ouverte, la section des paramètres et la commande d'insertion sont inactives.

## Concept

### Blocs

Un bloc est un monde temporel autonome doté d'un nom et d'un nombre quelconque de calendriers. Les calendriers d'un même bloc s'exécutent en parallèle, peuvent être mis en correspondance et convertis les uns dans les autres. Des blocs différents n'ont volontairement rien à voir entre eux — entre eux, il n'y a ni conversion ni comparabilité.

### Calendriers et niveaux

Un calendrier se compose d'une liste ordonnée de niveaux, le plus petit d'abord (par exemple seconde → minute → heure → jour → mois → année), regroupés en groupes de niveaux nommés (dans le modèle standard « Temps » et « Date »). Chaque niveau décrit sa relation avec le niveau immédiatement inférieur à l'aide de l'un des cinq types de relation :

- **Facteur fixe** — un nombre fixe d'unités inférieures, par exemple 60 secondes par minute.
- **Table de longueurs** — des unités aux longueurs individuelles, par exemple trois mois de 30, 30 et 35 jours ; les noms de ligne de la table sont en même temps les noms de position (noms de mois). Une règle intercalaire placée au-dessus peut parcourir la table plusieurs fois par instance : deux passages sur douze lignes donnent une année de 24 mois.
- **Règle intercalaire** — détermine les années bissextiles soit **par divisibilité**, avec des règles de cycle suivant le schéma « intercalation tous les 4, sauf tous les 100, sauf tous les 400 », soit **selon un motif** : une longueur de cycle en années et les positions des années bissextiles dans ce cycle, comptées à partir de 1 — par exemple 2, 5, 7, 10, 13, 16, 18, 21, 24, 26, 29 pour un cycle de 30 ans. Dans les deux cas, l'unité prolongée et la prolongation en font partie.
- **Cycle indépendant** — le schéma hebdomadaire : un cycle de longueur fixe court par-delà les limites de mois et d'année, ancré à une date de référence, éventuellement avec une règle de numérotation (le numéro du cycle suit l'année dans laquelle tombe le jour déterminant du cycle).
- **Regroupement** — une simple synthèse calculatoire, par exemple des trimestres de trois mois chacun.

Les noms de position valent position par position, pour un niveau comme pour un cycle ou un regroupement. Lorsque le nombre de positions est fixe, par exemple douze mois par année, sept jours par semaine ou quatre trimestres, le programme prend exactement autant de noms : les noms en surnombre sont écartés à la lecture de la définition, les noms manquants laissent les positions suivantes sans nom. Un nom vide est également admis et ne laisse sans nom que sa propre position. Une position sans nom d'un niveau affiche son numéro dans la valeur, par exemple 05 pour le cinquième mois.

### Époques

Chaque calendrier a exactement une époque passée ouverte (elle compte à rebours), un nombre quelconque d'époques intermédiaires fermées et une époque future ouverte. Les limites s'enchaînent sans interruption et se situent sur une date sans composante horaire ; le comptage des années démarre à 1 dans chaque époque, il n'y a pas d'année 0. Une limite d'époque peut tomber au milieu de l'année — l'année 1 de la nouvelle époque est alors une année partielle.

### Conversion via l'axe du bloc

Chaque bloc possède un axe temporel neutre. Chaque calendrier est projeté sur cet axe via une ancre (l'instant du calendrier qui se trouve au point zéro de l'axe) et une échelle (la durée de sa plus petite unité en unités de l'axe, sous forme de fraction numérateur/dénominateur). Les conversions entre calendriers passent toujours par l'axe du bloc et arrondissent de manière déterministe au niveau le plus petit du calendrier cible ; la commande « Convertir une date » en affiche le résultat (section du même nom).

Deux chronologies d'un bloc pour lesquelles ni ancre ni échelle n'est indiquée commencent au même point de l'axe du bloc ; les conversions entre elles ne sont alors justes que si c'est voulu. Pour que cela ne passe pas inaperçu lors de la création, les paramètres affichent une indication dans le groupe « Axe du bloc (conversion) » sous les champs d'échelle, tant que l'instant d'ancrage, le numérateur et le dénominateur d'une chronologie sont vides et que le bloc contient une autre chronologie ; elle nomme la première des autres chronologies du bloc. L'indication disparaît dès que l'un des champs est rempli. Si vous visez une autre position, définissez l'ancre. Une chronologie insérée à partir d'un modèle n'affiche pas d'indication, car le modèle apporte sa position sur l'axe.

## Maintenance dans les paramètres

La section de paramètres « Systèmes de calendrier » montre les blocs de la zone ouverte en deux étapes : la vue d'ensemble gère les blocs (ajouter, renommer, ouvrir, supprimer), la vue détaillée d'un bloc montre ses calendriers sous forme de formulaires avec des éditeurs pour les niveaux, les époques, les cycles, les regroupements et l'axe du bloc.

- Le menu déroulant **« Insérer un modèle … »** crée une chronologie entièrement remplie à partir des modèles fournis (section « Modèles fournis »). Pour commencer sans modèle, **« Ajouter un calendrier »** crée une chronologie vide.
- **Pluriel :** à côté du nom de chaque niveau figure le champ « Pluriel », de même au cycle (« Nom du cycle (pluriel) ») et à chaque regroupement (« Nom du regroupement (pluriel) »). Une durée affiche le singulier pour exactement une unité et le pluriel sinon, par exemple « 1 mois, 2 semaines, 4 jours » ; sans pluriel, le singulier s'applique toujours.
- **« Toujours écrire l'abréviation de l'époque » :** la case à cocher à la fin du groupe « Époques » écrit l'abréviation dans la valeur également pour l'époque la plus récente. C'est utile si d'autres époques sont ajoutées plus tard : les valeurs déjà enregistrées conservent alors leur signification. Une valeur de l'époque la plus récente désigne le même jour avec et sans abréviation. Ce qu'il advient des valeurs sans abréviation lorsqu'une époque est ajoutée après coup est décrit dans la section « Ajouter une époque après coup ».
- **« Passages de la table de longueurs par instance » :** si une table de longueurs se trouve sous une règle intercalaire, ce champ de la règle intercalaire fixe combien de fois la table est parcourue dans une instance ; la valeur par défaut est 1. L'indication à côté donne les unités par instance, soit les passages multipliés par les lignes. Ajouter ou supprimer une ligne conserve les passages, et le nombre d'unités suit. Les noms des positions au-delà des lignes (avec deux passages sur douze lignes, les mois 13 à 24) ne figurent pas dans la table ; ils sont conservés depuis la définition enregistrée, et une ligne créée avec « Ajouter une entrée » reprend le nom de sa position. Un champ de nom vide laisse la position sans nom.
- **Noms des positions d'un cycle :** le champ reçoit un nom par ligne ; une virgule fait partie du nom, comme dans « lun, tôt ». Une ligne vide au milieu de la liste laisse la position à cet endroit sans nom ; les noms suivants conservent leur position. Dans la grille du sélecteur, une position sans nom affiche son numéro comme en-tête de colonne, comme une position sans nom d'un niveau.
- L'**aperçu en direct** montre une valeur d'exemple librement choisie sous forme canonique et avec les noms ; tant qu'une définition est incomplète, l'éditeur le signale comme un indice (validation souple), seule l'application vérifie strictement.
- Les définitions sont enregistrées dans le fichier de zone (fichier `Area_Settings.mdda`) et valent pour toutes les fenêtres de la zone.

L'édition n'est volontairement jamais verrouillée : les changements de structure sur des calendriers déjà utilisés sont autorisés. Les valeurs du document qui en deviennent invalides restent conservées inchangées et sont marquées de manière visible. Seul l'enregistrement d'une définition invalide est bloqué : lors de l'application, un message apparaît et rien n'est enregistré. Si, par exemple, l'unité prolongée d'une règle intercalaire n'est pas comprise dans les unités par instance, la règle intercalaire le signale dès la saisie et indique les positions admises.

**Plusieurs versions du programme dans la même zone :** si des ordinateurs dotés de versions différentes du programme travaillent dans la même zone, une version plus récente peut créer des calendriers qu'une version plus ancienne ne connaît pas, par exemple un calendrier dont la structure change d'une année à l'autre. La version plus ancienne ne les affiche pas dans la liste, mais indique leur nombre au-dessus de la liste. Lors de l'application, elle laisse ces calendriers inchangés dans le fichier de zone, de même que les indications d'un calendrier connu que seule une version plus récente écrit ; la version plus récente retrouve ensuite le tout. Supprimer un bloc supprime aussi les calendriers qu'il contient et que la liste n'affiche pas. Les versions du programme sans cette indication au-dessus de la liste suppriment encore les calendriers inconnus lors de l'application ; si un tel ordinateur participe, le mieux est d'amener tous les ordinateurs de la zone à la même version.

### Ajouter une époque après coup

Une valeur de l'époque la plus récente figure sans abréviation dans le document, et une valeur sans abréviation est toujours lue comme une valeur de l'époque la plus récente. Lorsqu'une chronologie reçoit une nouvelle époque la plus récente, les valeurs enregistrées de l'ancienne désigneraient donc un autre jour ou deviendraient invalides. Si la zone contient de telles valeurs, l'application pose la question lors de l'application, avant d'enregistrer, et indique leur nombre :

- **« Sécuriser les valeurs et appliquer »** enregistre la modification et réécrit chaque valeur concernée de sorte qu'elle désigne le même jour qu'auparavant. Une valeur antérieure au début de la nouvelle époque reçoit l'abréviation de la précédente : `@{Nom du calendrier: 30-06-01}` devient `@{Nom du calendrier: 30-06-01 AZ}`. Une valeur située à partir du début de la nouvelle époque reçoit son numéro d'année : si elle commence en l'an 31 de la précédente, `@{Nom du calendrier: 32-01-15}` devient `@{Nom du calendrier: 2-01-15}`. Cela vaut aussi pour une valeur qui porte déjà l'abréviation de l'époque précédente et qui deviendrait sinon invalide.
- **« Appliquer sans sécuriser »** enregistre la modification et laisse les valeurs telles quelles.
- **« Annuler »** laisse les paramètres et les documents inchangés.

Chaque emplacement de texte contenant une valeur concernée est sécurisé, dans les documents Markdown de la zone et dans les notes du document, y compris sur les cartes Canvas, dans les tableaux Kanban et dans les sections de code. Avant de modifier un document, l'application dépose son état précédent dans l'historique du document ; un document ouvert comportant des modifications non enregistrées reçoit la modification dans son état non enregistré et n'est sécurisé qu'une fois enregistré ; le rapport le signale. Les notes du document n'ont pas d'historique.

À la fin, un rapport indique par document le nombre de valeurs sécurisées et, séparément, les documents qui n'ont pas pu être modifiés : les documents divisés, les documents ouverts dans une autre fenêtre avec des modifications non enregistrées et les documents modifiés depuis le comptage. Les valeurs y sont à corriger à la main. Les états antérieurs de l'historique du document restent tels qu'ils ont été enregistrés.

Dans une zone très volumineuse dont la recherche de zone ne tient pas le texte à disposition, l'application ne peut ni compter ni sécuriser les valeurs ; la question le signale et ne propose que « Appliquer » et « Annuler ».

Si d'autres époques sont à prévoir dès le départ, activez « Toujours écrire l'abréviation de l'époque » : chaque nouvelle valeur porte alors son abréviation, et seules restent à sécuriser les valeurs situées à partir du début de la nouvelle époque.

## Modèles fournis

Le menu déroulant **« Insérer un modèle … »** dans la vue détaillée d'un bloc propose les calendriers fournis dans cet ordre :

1. Calendrier grégorien
2. Calendrier julien
3. Calendrier hégirien (tabulaire)
4. Calendrier hégirien (Umm al-Qura)
5. Calendrier persan
6. Calendrier hébraïque
7. Calendrier chinois
8. Calendrier indien
9. Calendrier bouddhiste
10. Calendrier éthiopien
11. Calendrier copte
12. Calendrier japonais
13. Calendrier républicain chinois

Le choix crée aussitôt la chronologie dans le bloc ouvert, entièrement remplie et sans autre saisie ; le menu revient ensuite à sa première entrée. La chronologie porte le nom du menu ; si ce nom est déjà pris dans la zone, elle reçoit un numéro ajouté, par exemple « Calendrier grégorien 2 ». Comme toute modification de cette section, elle est enregistrée avec **« Appliquer »**.

Chaque modèle apporte les niveaux de temps seconde, minute et heure, une semaine de sept jours ainsi que le singulier et le pluriel de ses unités. Le calendrier grégorien montre en outre tous les types de relation dans une seule définition : douze mois, règle intercalaire, cycle hebdomadaire, trimestres et semestres. Tous les modèles se situent sur le même axe des jours : les chronologies issues de modèles se convertissent les unes dans les autres au sein d'un même bloc, sans autre indication.

### Ce qu'est un modèle créé

Un modèle créé est une chronologie ordinaire de la zone. Elle se modifie, se renomme, se complète et se supprime ensuite comme toute autre ; le modèle est le point de départ, pas un lien durable. Une mise à jour du programme n'atteint donc pas une chronologie déjà créée. Font exception le mois et l'année des quatre modèles à structure variable d'une année à l'autre (section suivante) : la chronologie y renvoie à la règle ou à la table fournie au lieu de la recopier, et une mise à jour du programme avec une table mise à jour atteint aussi les chronologies déjà créées.

Les autres fonctions de date de l'application restent grégoriennes : les marqueurs de tâche, les journaux, les comparaisons de requête et les types de tableau de données ne connaissent pas de chronologies propres.

### Modèles à structure variable d'une année à l'autre

Dans les calendriers hébraïque, persan et chinois et dans le calendrier hégirien selon Umm al-Qura, chaque année se compose différemment : le nombre de mois, la longueur de chaque mois et le début de l'année sont déterminés année par année. Le calendrier hébraïque suit sa règle de calcul fixe et vaut sans limite dans le temps. Les trois autres suivent une table fournie et vérifiée et valent pour une période fixe :

| Modèle | Premier jour | Dernier jour |
|---|---|---|
| Calendrier hégirien (Umm al-Qura) | 30 avril 1900 (1er mouharram 1318 AH) | 16 novembre 2077 (30 dhou al-hijja 1500 AH) |
| Calendrier persan | 21 mars 1900 (1er farvardin 1279 A. P.) | 20 mars 2101 (29 esfand 1479 A. P.) |
| Calendrier chinois | 19 février 1901 (premier jour de l'année 1901) | 28 janvier 2101 (dernier jour de l'année 2100) |

Avant et après, le programme indique « inconnu » au lieu d'afficher une date approchée : dans le sélecteur, pour une valeur dans le document et dans la boîte de dialogue « Convertir une date ». Les tables font partie du programme ; aucune connexion Internet n'est nécessaire pour elles. Elles sont mises à jour avant la fin de leur période et après une correction par l'autorité compétente.

- **Les mois intercalaires** sont des mois à part entière. Dans une valeur, chaque mois garde son numéro chaque année ; un mois intercalaire porte le numéro du mois qu'il suit, complété d'un `L`. Adar I de l'année hébraïque 5784 figure ainsi dans le document sous la forme `5784-05L-01`, adar II sous la forme `5784-06-01`, et le mois intercalaire de l'année chinoise 2023 sous la forme `2023-02L-01`. Une valeur enregistrée désigne donc le même mois chaque année.
- **Dans les paramètres**, le mois et l'année de ces chronologies sont en lecture seule ; les noms, les semaines et les ères restent modifiables. Elles peuvent servir de référence à un calendrier dérivé ; une règle d'anniversaire propre à chaque calendrier s'applique alors (section « Règles d'anniversaire » sous « Calendriers dérivés »).
- **Le jour** commence à minuit, comme pour tous les modèles ; le programme ne reproduit pas le début du jour au coucher du soleil des calendriers hébraïque et hégirien.

### Lectures et limites

- **Calendrier hégirien (tabulaire)** — reproduit la lecture tabulaire : douze mois alternant 30 et 29 jours, le douzième mois (dhou al-hijja) compte 30 jours dans une année bissextile ; les années bissextiles sont les années 2, 5, 7, 10, 13, 16, 18, 21, 24, 26 et 29 de chaque cycle de 30 ans, comptées à partir de l'époque civile. Ce calcul vaut de la même façon pour chaque année. La date vécue dans la pratique religieuse suit en revanche l'observation du croissant de lune et peut s'en écarter d'un jour, rarement de deux. Les jours commencent à minuit, non au coucher du soleil.
- **Calendrier hégirien (Umm al-Qura)** — le calendrier officiel de l'Arabie saoudite à des fins administratives. Les mois commencent selon les données de l'autorité saoudienne KACST (King Abdulaziz City for Science and Technology), et non selon une règle de calcul fixe ; chaque mois compte 29 ou 30 jours, l'année 354 ou 355. Les noms des mois et le décompte des années « AH » sont ceux de la lecture tabulaire, qui calcule selon une suite fixe et peut s'écarter du calendrier officiel d'un ou deux jours. La table a été vérifiée mois par mois sur l'édition officielle de l'autorité ; elle s'arrête à l'année 1500 AH, car l'édition officielle ne va pas plus loin. Les dates antérieures à 1423 AH (avant le 15 mars 2002) sont le calcul rétrospectif officiel actuel ; le calendrier alors en vigueur en Arabie saoudite suivait d'autres règles et pouvait s'en écarter d'un jour.
- **Calendrier persan** — la lecture officielle iranienne : l'année commence le jour de l'équinoxe de printemps si celui-ci a lieu avant midi, heure de Téhéran, sinon le lendemain. Les six premiers mois comptent 31 jours, les cinq suivants 30, le dernier (esfand) 29, ou 30 dans une année bissextile ; les années se comptent « A. P. ». La table a été vérifiée sur la table des années bissextiles du centre du calendrier de l'université de Téhéran.
- **Calendrier hébraïque** — calcule selon la règle fixe du calendrier, même pour des années très lointaines. Sept années sur dix-neuf reçoivent adar I comme mois supplémentaire, et adar s'appelle alors adar II. Les années se comptent « A. M. » ; avant l'an 1, l'époque « avant A. M. » compte à rebours. Du 10 novembre 2045 au 29 novembre 2046, le programme suit la règle de calcul ; certains autres programmes affichent pour ces jours une date décalée d'un jour.
- **Calendrier chinois** — le calendrier luni-solaire traditionnel. Le numéro de l'année est l'année grégorienne au cours de laquelle commence l'année chinoise : `2025-01-01` est le 29 janvier 2025, et l'année 2026 se termine le 5 février 2027. Le modèle n'affiche pas le nom de l'année dans le cycle de 60 ans. Les mois s'appellent « Mois 1 » à « Mois 12 », un mois intercalaire « Mois intercalaire » suivi du numéro du mois qu'il suit, affiché avec les noms par exemple sous la forme `2023-Mois intercalaire 2-01` ; comme pour tout modèle, les noms sont modifiables. La table est un calcul astronomique des nouvelles lunes et des termes solaires à l'heure de Pékin, vérifié sur les fichiers de calendrier officiels du gouvernement de Hong Kong pour 2023 à 2028 et, sur toute la période, sur un second calcul indépendant. Le 9e mois de 2057 commence le 28 septembre, comme dans la table du Hong Kong Observatory ; l'autorité elle-même signale ce jour comme incertain, car la nouvelle lune tombe quelques secondes seulement avant minuit. D'autres programmes peuvent s'en écarter certains jours, par exemple pour le Nouvel An 2027, qui tombe officiellement le 6 février.
- **Calendrier bouddhiste** — le comptage bouddhique des années tel qu'il s'applique en Thaïlande : mois et années bissextiles grégoriens, avec un millésime supérieur de 543 au millésime grégorien. Jusqu'en 1940, l'année thaïlandaise commençait le 1er avril ; le modèle compte partout avec un début d'année au 1er janvier et affiche donc avant 1941, de janvier à mars, une année supérieure d'une unité à l'usage de l'époque, et la même année à partir d'avril.
- **Calendrier indien** et **Calendrier républicain chinois** — tous deux comptent aussi à rebours avant leur introduction (calendrier indien 1957, calendrier républicain chinois 1912). Pour cette période, les sources ne les attestent pas comme valides ; avant 1912, les sources donnent souvent le mois et le jour selon le calendrier lunaire.
- **Calendrier japonais** — mois et années bissextiles grégoriens avec les ères Meiji (à partir du 23 octobre 1868), Taishō (à partir du 30 juillet 1912), Shōwa (à partir du 25 décembre 1926), Heisei (à partir du 8 janvier 1989) et Reiwa (à partir du 1er mai 2019) ; l'année 1 d'une ère va de son début au 31 décembre. Auparavant, l'époque « avant Meiji » compte à rebours ; les ères plus anciennes manquent, car elles reposent sur le calendrier lunaire. Avant 1873, le Japon utilisait le calendrier lunaire : les dates antérieures à 1873 sont donc des dates grégoriennes calculées à rebours et s'écartent de l'usage historique pour le mois et le jour, parfois aussi pour l'année. Le modèle écrit toujours l'ère (case « Toujours écrire l'abréviation de l'époque » cochée) : le 30 septembre 2026 figure dans le document sous la forme `8-09-30 Reiwa`.

### Ajouter une nouvelle ère japonaise

Lorsqu'une nouvelle ère commence au Japon, la prochaine version du programme après son annonce l'ajoute au modèle « Calendrier japonais ». Une chronologie déjà créée n'est pas concernée ; l'ère y est ajoutée à la main :

1. Dans les paramètres, ouvrir la section « Systèmes de calendrier » et ouvrir le bloc avec **« Ouvrir »**.
2. Dans la chronologie japonaise, sous « Époques », choisir **« Ajouter une époque »**.
3. Dans la nouvelle et dernière époque, saisir le nom de l'ère sous **« Nom »** et sous **« Abréviation »**, et sous **« Début »** son premier jour selon le calendrier grégorien.
4. Choisir **« Appliquer »**.

Comme le modèle écrit toujours l'abréviation de l'ère, les valeurs déjà enregistrées avant le début de la nouvelle ère conservent leur signification : `8-09-30 Reiwa` reste le 30 septembre 2026. Une valeur située à partir du début de la nouvelle ère et encore comptée dans la précédente deviendrait invalide ; l'application pose la question lors de l'application et, si vous le souhaitez, la convertit dans le décompte des années de la nouvelle ère (section « Ajouter une époque après coup »).

## Valeurs dans le document

Une valeur de calendrier figure sous forme canonique dans le texte source :

```text
@{Nom du calendrier: Année-Mois-Jour}
@{Nom du calendrier: Année-Mois-Jour Abréviation d'époque}
@{Nom du calendrier: Année-Mois-Jour Heure:Minute:Seconde}
```

Le premier deux-points sépare le nom du calendrier de la valeur. Les segments de date vont du plus grand au plus petit ; l'abréviation d'époque disparaît dans l'époque la plus récente, sauf si « Toujours écrire l'abréviation de l'époque » est activé pour la chronologie, la partie horaire disparaît lorsque tous les segments de temps sont à leur minimum. En vue rendue, en mode direct et à l'export portable, la valeur apparaît sous forme de badge avec les noms de la définition (par exemple noms de mois et abréviation d'époque).

Si le calendrier nommé n'est pas défini dans la zone ou si la valeur est invalide, le texte source reste inchangé et la valeur est marquée de manière visible — comme cet exemple, dont le calendrier n'existe pas sur cette page du manuel :

@{Calendrier d'exemple: 500-2-09 ZZ}

Si une valeur se situe hors de la période de validité de sa chronologie (section « Modèles à structure variable d'une année à l'autre »), le texte source reste lui aussi inchangé. La valeur ne compte alors pas comme invalide : son infobulle indique « Nom : inconnu ».

Dans les blocs de code et les codes en ligne, la syntaxe reste intacte : `@{Calendrier d'exemple: 500-2-09 ZZ}`.

Si un autre `@` précède immédiatement `@{`, il ne s'agit pas d'une valeur de calendrier : `@@{14:00}`, une heure dans l'écriture de l'outil de tableaux dont provient le format du tableau Kanban, reste du texte.

## Insérer et modifier

- **Insérer :** la commande « Insérer une date de calendrier » (palette de commandes ; un raccourci peut être attribué) ouvre le sélecteur et insère l'instant choisi sous forme canonique au niveau du curseur. Elle est active dès que la zone ouverte définit au moins un calendrier.
- **Modifier :** les valeurs sont cliquables en mode source et en mode direct ; le clic ouvre le sélecteur pré-rempli avec la valeur, la validation la remplace sur place en une seule étape d'annulation. Sur la ligne portant le curseur, **Ctrl-clic** ouvre le sélecteur tandis que le clic simple y place le curseur.

## Sélecteur

Le sélecteur des calendriers personnalisés fonctionne de façon analogue au sélecteur de date standard :

- Sélections d'en-tête pour **bloc**, **calendrier** et **époque** (les sélections à une seule entrée disparaissent). Un changement de calendrier convertit l'instant choisi ; un changement de bloc saute à l'ancre du calendrier cible.
- La **grille** naît de la structure des niveaux : avec un cycle hebdomadaire défini, sous forme de grille en colonnes (longueur du cycle = nombre de colonnes, noms de position en en-tête, colonne de numéros en cas de règle de numérotation), sans cycle, sous forme de liste continue des jours de l'unité.
- **Navigation :** les boutons fléchés extérieurs décalent la plus grande unité (l'année), les intérieurs l'unité de la grille (le mois) ; les touches fléchées naviguent jour par jour, Entrée valide, Échap annule. **« Vers l'ancre »** saute à l'instant de référence du calendrier.
- **Les niveaux de temps** apparaissent comme des segments réglables individuellement avec saisie par flèches et par chiffres — les valeurs invalides ne peuvent structurellement pas être saisies.
- **Période de validité :** pour une chronologie à table, le défilement s'arrête au bord de sa période. Ouvert sur une valeur située en dehors, le sélecteur se place sur son premier jour connu et indique « Nom : inconnu ». Un mois intercalaire figure dans l'en-tête avec son nom et son code, par exemple « Mois intercalaire 2 (02L) ».

### Affichage de la conversion

Sous la grille, le sélecteur montre l'instant choisi dans tous les calendriers parallèles du bloc. Un clic sur une correspondance y bascule le calendrier actif. Les calendriers de blocs différents ne sont volontairement pas convertibles.

## Convertir une date

La commande « Convertir une date » indique à quel instant des autres calendriers d'un bloc correspond une date. Elle se trouve dans la palette de commandes et dans le menu contextuel de l'éditeur ; un raccourci peut être attribué sous Fichier → Paramètres… → Raccourcis clavier. Elle est active dès que la zone ouverte définit au moins un calendrier, y compris dans la vue de lecture.

La boîte de dialogue propose les sélections **« Bloc »** (seulement s'il y a plusieurs blocs) et **« Calendrier »**, le champ **« Date »** pour une valeur en notation canonique sans nom de calendrier (section « Valeurs dans le document ») et le bouton **« Choisir … »**, qui ouvre le sélecteur. En dessous, la liste **« Correspond à »** affiche une ligne « Nom : valeur » pour chaque autre calendrier du bloc. Un clic ou Entrée sur une ligne fait de son calendrier le point de départ ; la conversion fonctionne ainsi dans tous les sens. La boîte de dialogue est préremplie à partir de la sélection dans le texte : si celle-ci touche une valeur de calendrier ou si le curseur s'y trouve, avec le calendrier et la valeur de celle-ci. Si un texte d'une seule ligne sans valeur de calendrier est sélectionné, il est pris comme valeur en notation canonique dans le premier calendrier de la zone où il est valide ; s'il n'est valide dans aucun, il apparaît dans le premier calendrier avec le message « Ce n'est pas une date valide de ce calendrier. ». Les autres notations, comme « 3.10.2026 », ne sont pas interprétées.

Chaque ligne avec un résultat porte les boutons **« Copier »** et **« Insérer »** ; tous deux reprennent la correspondance comme valeur de calendrier avec son nom, `@{Nom: valeur}`, telle que l'écrit « Insérer une date de calendrier ». « Copier » la place dans le presse-papiers ; la boîte de dialogue reste ouverte et le bouton affiche brièvement « Copié ». « Insérer » l'écrit dans le document en une seule étape d'annulation et ferme la boîte de dialogue : une sélection est remplacée, et si le curseur se trouve sans sélection dans une valeur de calendrier, la correspondance est insérée après celle-ci. Ce n'est possible que si la boîte de dialogue a été ouverte depuis un document en mode édition ; sinon le bouton est désactivé et son infobulle en donne la raison. « Copier » fonctionne toujours. D'elle-même, la boîte de dialogue ne modifie rien dans le document ; seul « Insérer » écrit. Voici comment remplacer une date par sa correspondance : sélectionner la valeur de calendrier entière ou une date sous forme de texte, appeler « Convertir une date » et choisir « Insérer » sur la ligne voulue.

Là où il n'y a pas de résultat, une indication remplace la valeur :

- Une date qui n'existe pas dans le calendrier choisi est signalée par « Ce n'est pas une date valide de ce calendrier. » ; la liste disparaît alors.
- Si un calendrier ne peut pas représenter l'instant, sa ligne indique « Nom : hors de la plage représentable ».
- Si l'instant se situe hors de la période de validité d'une chronologie (section « Modèles à structure variable d'une année à l'autre »), sa ligne indique « Nom : inconnu » ; les autres lignes affichent leur valeur. Si la date saisie elle-même se situe en dehors, la boîte de dialogue signale « Nom : inconnu ».
- Si le bloc ne contient qu'un seul calendrier, la boîte de dialogue signale qu'il en manque un second.

La conversion se fait uniquement au sein d'un bloc ; la ligne d'indication de la boîte de dialogue le rappelle. Les calendriers à convertir l'un dans l'autre doivent donc se trouver dans le même bloc. Une chronologie ne peut pas être déplacée vers un autre bloc : on la crée à nouveau dans le bloc cible ou on y insère le modèle. Le résultat vaut ce que valent l'ancre et l'échelle des calendriers concernés : les modèles fournis se situent d'eux-mêmes sur le même axe des jours ; pour les calendriers définis soi-même, le groupe « Axe du bloc (conversion) » des paramètres fixe leur position.

## Calendriers dérivés

Un calendrier dérivé compte à partir d’un point zéro choisi : combien de temps il reste jusqu’à une date, ou depuis combien de temps un événement a eu lieu. Il n’a pas besoin de définition propre, seulement d’un calendrier de référence et d’un point zéro.

### Création

Dans la section de paramètres « Systèmes de calendrier », le bouton **« Ajouter un calendrier dérivé »** ouvre un formulaire court :

- **Calendrier de référence** — un calendrier du même bloc ou le calendrier standard fourni. Un décompte vers une date ne demande donc aucun calendrier propre. Les chronologies à structure variable d'une année à l'autre sont elles aussi proposées, c'est-à-dire les calendriers hébraïque, persan et chinois et le calendrier hégirien selon Umm al-Qura ; la phrase de leur règle d'anniversaire figure alors sous la sélection (section « Règles d'anniversaire »).
- **Règle d'anniversaire** — uniquement avec une référence hébraïque, juste sous le calendrier de référence : « Anniversaire » (par défaut) ou « Yahrzeit (ashkénaze) ». La règle choisie fait partie de la définition du calendrier dérivé.
- **Point zéro** — la date dans la notation de la référence, au choix via le sélecteur ; il tombe toujours sur un jour entier.
- **Niveau de détail** — la finesse de la durée, de la plus petite unité seule jusqu’aux années.
- **Abréviations de direction** — deux mots courts pour le temps avant et après le point zéro.

Les éditeurs de niveaux, cycles, regroupements et époques n’apparaissent pas ici, car rien de tout cela n’est modifiable.

### Ce qui est hérité

Le calendrier dérivé reprend les unités de sa référence et déplace leurs limites sur le point zéro. Si celui-ci tombe un 23, chaque mois dérivé commence le 23 et chaque année dérivée le même jour ; les semaines commencent le jour de la semaine du point zéro. Chaque unité conserve donc la longueur qu’elle a dans la référence, et un jour bissextile tombe de lui-même dans la bonne année. Les noms suivent : si le décompte commence en juillet, le premier mois s’appelle toujours juillet. Si le point zéro tombe un jour que tous les mois n’ont pas, la limite recule au dernier jour disponible lorsque la référence a une structure fixe ; pour les chronologies à structure variable d’une année à l’autre, c’est la règle d’anniversaire qui décide (section suivante).

### Règles d'anniversaire

Dans les calendriers hébraïque, persan et chinois et dans le calendrier hégirien selon Umm al-Qura, le nombre et la longueur des mois varient d'une année à l'autre : un mois intercalaire ou le 30 d'un mois n'existe pas chaque année. La règle d'anniversaire du calendrier fixe le jour où tombe alors l'anniversaire d'un point zéro. Elle vaut non seulement à l'anniversaire, mais à chaque limite de mois du décompte : chaque mois compté commence le jour que la règle indique pour le jour du point zéro dans le mois correspondant de la référence. Dans les paramètres, la phrase de la règle en vigueur figure sous la sélection de la référence, et avec une référence hébraïque sous la règle d'anniversaire.

- **Calendrier hébraïque, « Anniversaire »** (par défaut) — Anniversaire selon l’usage des anniversaires de naissance : un jour d’adar tombe en adar II les années bissextiles, un jour d’adar I tombe en adar les années communes ; si un mois n’a pas de 30, le 1er du mois suivant s’applique.
- **Calendrier hébraïque, « Yahrzeit (ashkénaze) »** — Anniversaire selon l’usage ashkénaze du yahrzeit : un jour d’adar tombe en adar I les années bissextiles, le 30 adar I tombe le 30 chevat les années communes ; si le 30 hèchvan ou le 30 kislev manquait déjà la première année après le jour d’origine, le dernier jour de ce mois s’applique chaque année, sinon un 30 manquant tombe le 1er du mois suivant. Le jour d’origine est le point zéro ; pour le 30 hèchvan et le 30 kislev, c’est donc la structure de l’année qui suit celle du point zéro qui décide.
- **Calendrier chinois** — Les années sans ce mois intercalaire, un jour d’un mois intercalaire tombe dans le mois de même numéro ; si un mois n’a pas de 30, le 29 s’applique.
- **Calendrier persan** — Les années sans ce jour, le 30 esfand tombe le 29 esfand.
- **Calendrier hégirien (Umm al-Qura)** — Si un mois n’a pas de 30, le 29 s’applique.

Un exemple : un point zéro le 10 adar 5783, une année commune, a son premier anniversaire avec « Anniversaire » le 10 adar II 5784 (`5784-06-10`) et avec « Yahrzeit (ashkénaze) » le 10 adar I 5784 (`5784-05L-10`). La durée graduée compte les années pleines selon la règle, puis les mois et les jours ; dans une année bissextile du calendrier hébraïque ou chinois, une année comptée peut avoir treize mois.

Hors de la période de validité d'une table (section « Modèles à structure variable d'une année à l'autre »), le calendrier dérivé indique lui aussi « inconnu », par exemple pour un anniversaire au-delà de la fin de la période ; il en va de même pour un jour au début de la période dont le mois compté commencerait avant le premier jour de la table.

### Valeurs dans le document

La valeur compte dans les deux sens depuis le point zéro. Chaque position indique le nombre d’unités entièrement écoulées, compté à partir de 0, la plus petite comprise ; le point zéro lui-même est donc `0-0-0`. Avant le point zéro, la même forme s’applique avec l’abréviation de direction.

```text
@{Calendrier: 0-0-0}              le point zéro lui-même
@{Calendrier: 0-1-18}             un mois et dix-huit jours après
@{Calendrier: 1-5-0}              un an et cinq mois après
@{Calendrier: 0-0-15 avant GL}    quinze jours avant
@{Calendrier: 1-0-0 avant GL}     un an avant
```

Depuis cette version, les valeurs postérieures au point zéro comptent aussi à partir de 0 dans la plus petite position ; une valeur saisie auparavant est donc lue un jour plus tard qu’avant.

L’affichage en tire la durée au niveau de détail choisi, sans les parties de longueur nulle ; elle repose sur le même décompte que la valeur. Si le niveau de détail va au moins jusqu’au mois, `0-1-18` s’affiche « 1 mois, 2 semaines, 4 jours » ; au niveau de détail complet sur le calendrier standard, `1-5-0` s’affiche « 1 an, 1 trimestre, 2 mois », sans part de jours. L’infobulle indique en plus la valeur canonique et le moment correspondant du calendrier de référence. Si le calendrier dérivé repose sur le calendrier standard, les unités apparaissent au singulier et au pluriel ; pour les calendriers définis soi-même, c’est le champ « Pluriel » de l’unité qui s’applique, et sans pluriel le singulier figure toujours.

### Sélecteur

Le sélecteur d’un calendrier dérivé affiche la grille de sa référence : on choisit une date ordinaire, et c’est le décompte qui est inséré. **« Vers l’ancre »** saute au point zéro.

### Modifications du calendrier de référence

Une valeur est une coordonnée de son calendrier. Si la référence change, les valeurs de ses calendriers dérivés se déplacent avec elle. L’éditeur signale en permanence les calendriers dérivés existants et demande une confirmation lors de l’application ; un calendrier avec des dérivés ne peut pas être supprimé tant que ceux-ci existent. Les simples dénominations — noms et pluriels des niveaux, cycles et regroupements ainsi que noms des mois et des jours de la semaine — ne déplacent aucune valeur et ne demandent pas de confirmation.
