# Workflows

Un **workflow** consigne des manipulations récurrentes sous forme de suite fixe d'étapes : créer, renommer, déplacer, copier et placer dans la corbeille des fichiers et des dossiers, ajouter ou insérer du texte, définir des propriétés et des étiquettes dans l'en-tête, cocher des tâches, exécuter des commandes, des macros et d'autres workflows. Des conditions et des répétitions décident des étapes qui s'exécutent et pour quels fichiers ; une étape de script calcule une valeur sans rien écrire. Les commandes de base de données créent, modifient et suppriment des enregistrements, écrivent le résultat d'une requête dans un fichier, ouvrent des formulaires et contrôlent la cohérence. Un workflow est un **fichier Markdown ordinaire** ; ce qu'il fait figure dans un bloc de commandes fixes, une ligne par étape. Le fichier reste ainsi lisible sans l'application, se transmet et se modifie comme tout autre document.

Un workflow se lance **à la main** : depuis le menu, la palette de commandes, par un raccourci clavier, un bouton au-dessus du bloc ou le menu contextuel du panneau de zone. Un workflow avec une planification s'exécute en outre **selon sa planification**, un workflow avec un événement **lors d'un événement** de la zone, par exemple un nouveau fichier dans un dossier, dans les deux cas dès qu'il est armé. **Avant que la première étape ne s'exécute, l'application vérifie le workflow entier** ; une erreur s'affiche au-dessus du bloc avec la ligne et le motif, et rien ne s'exécute.

## L'extension « Workflows »

La fonction fait partie des [extensions intégrées](extensions.md) (« Workflows », groupe **Outils**) ; elle est activée dans le mode de travail **Complet** et désactivée dans les modes **Débutant** et **Avancé**. Désactivée, un bloc `workflow` est un bloc de code ordinaire sans mise en évidence, sans affichage de vérification et sans boutons ; il n'y a ni commandes des workflows, ni sous-menu **Workflows**, ni page **Exécutions des workflows**, ni élément **Workflows** dans la barre d'état, ni sections de paramètres **Workflows**, ni exécution selon la planification, ni exécution lors d'événements. Un fichier de workflow est alors un document ordinaire. Rien n'est perdu : les fichiers, les états d'exécution avec l'état armé et le dossier de workflows défini sont inchangés après la réactivation.

## Structure d'un fichier de workflow

Un fichier est un workflow si son en-tête porte la marque `workflow: true`. Ce que fait le workflow figure dans **exactement un** bloc de code de langage `workflow`. Le reste du texte est la description destinée aux personnes ; ses sections peuvent servir de source d'un contenu (section « Sources d'un contenu » plus bas).

````markdown
---
workflow: true
name: Bilan hebdomadaire
description: Crée le bilan de la semaine et l'inscrit dans le journal de bord.
---

# Bilan hebdomadaire

```workflow
# Créer le bilan à partir du modèle et l'ouvrir
create "Bilans/{{date}} Semaine.md" from-template "Bilan.md"
open "Bilans/{{date}} Semaine.md"
insert "Journal de bord.md" under "Bilans" from-section "Entrée"
notify "Bilan créé"
```

## Entrée

- Bilan hebdomadaire créé.
````

L'en-tête porte la marque, le nom, le déclencheur, la description et, selon le déclencheur, la planification ou l'événement :

| Clé | Obligatoire | Signification |
| --- | --- | --- |
| `workflow` | oui | `true` marque le fichier comme workflow. |
| `name` | non | Nom du workflow dans le menu, la palette de commandes et les messages ; sans indication, le nom du fichier sans extension s'applique. |
| `trigger` | non | Déclencheur : `manual` pour le lancement à la main, `schedule` pour l'exécution selon la planification, `event` pour l'exécution lors d'un événement ; sans indication, `manual` s'applique. |
| `schedule` | avec `trigger: schedule` | Planification sur une ligne, par exemple `every weekday at 08:00` (section « Planification et armement »). |
| `missed` | non | Traitement des exécutions manquées : `run-once` rattrape une fois, `skip` les laisse expirer ; sans indication, `run-once` s'applique. |
| `event` | avec `trigger: event` | Événement sur une ligne, par exemple `file-created in "Entrée"` (section « Événements »). |
| `description` | non | Description courte ; la page **Exécutions des workflows** l'affiche en infobulle sur le nom. |

Un autre déclencheur que `manual`, `schedule` ou `event` est signalé comme « pas encore pris en charge », et le workflow ne s'exécute pas ; le fichier reste inchangé. Un fichier portant deux blocs `workflow` ou plus, ou aucun, ne s'exécute pas non plus. Un bloc ne contenant que des commentaires est valide et ne fait rien.

## Lignes de commande

Les lignes du bloc suivent une forme fixe :

- **Une ligne est une commande.** Les lignes vides et celles qui commencent par `#` sont des commentaires. Il n'y a pas de commentaire après une commande, ni de suite sur plusieurs lignes.
- **D'abord le mot-clé, puis les indications**, séparés par des espaces. Les mots-clés sont anglais et écrits en minuscules : `create`, pas `Create`.
- **Chemins et textes** figurent entre guillemets doubles droits. Un guillemet dans le texte s'écrit `\"` ; toute autre barre oblique inverse reste telle quelle. Les guillemets typographiques, tels qu'un traitement de texte les insère lors d'une copie, sont une erreur.
- **Nombres et identifiants de commande** figurent sans guillemets : `wait 2`, `command view.modeSplit`.
- **Les options nommées** sont une paire option et valeur, comme `from-template "Jour.md"` ou `under "Journal"`, ou un mot seul comme `at-start`. Elles suivent les autres indications dans un ordre quelconque, au plus une de chaque sorte.
- **Les chemins** sont relatifs à la racine de la zone dans laquelle le workflow est lancé ; le séparateur est la barre oblique `/`. Un chemin absolu et un chemin avec `..` ne sont pas autorisés. Le chemin après `from-template` désigne un modèle et est relatif au [dossier de modèles](templates.md).

```workflow
# Commentaire : créer le dossier d'un nouveau projet
mkdir "Projets/{{prompt:Nom du projet ?}}/Notes"
replace "{{file}}" "Statut : ouvert" "Statut : \"en cours\""
insert "{{file}}" at-start from-file "Blocs/En-tête.md"
```

## Vérifier avant d'exécuter

Avant la première étape, l'application vérifie le fichier entier ainsi que chaque workflow qu'il appelle. Elle signale entre autres :

- les commandes inconnues et les commandes d'une étape ultérieure,
- les indications manquantes, en trop ou mal écrites, les options inconnues ou en double,
- les chemins hors de la zone, les chemins et textes vides, les nouveaux noms invalides,
- une attente de plus de dix secondes,
- les commandes, macros et workflows inconnus, ainsi que les noms portés par plusieurs macros ou workflows,
- un workflow qui s'appelle lui-même, y compris par le détour d'un autre, et une imbrication de plus de cinq niveaux,
- les espaces réservés erronés, les modèles illisibles et les modèles désactivés,
- une planification illisible, une heure manquante ou non autorisée, `schedule` sans `trigger: schedule` et inversement, ainsi qu'une valeur inconnue pour `missed`,
- une ligne d'événement illisible, un événement inconnu, un dossier hors de la zone, un motif invalide, `event` sans `trigger: event` et inversement, plus d'une ligne `event` et un espace réservé que l'événement ne fournit pas,
- un `end` manquant ou en trop, un `else` sans condition ou un second `else`, des blocs sur plus de trois niveaux, une boucle dans une boucle, un motif invalide pour `for-each` et `{{item}}` hors d'une boucle,
- pour l'étape de script, une section manquante, multiple ou sans script, un nom invalide ou en double, un résultat que seule une ligne ultérieure fournit, et des blocs de script désactivés.

Une anomalie arrête l'exécution **avant la première étape** ; un fichier de workflow erroné ne s'exécute donc pas du tout au lieu de s'exécuter en partie. La vérification signale toutes les anomalies à la fois ; la ligne indiquée est la ligne dans le document telle que l'éditeur la compte, en-tête compris. Seule exception, l'anomalie « Manuel uniquement » (sections « Planification et armement » et « Événements ») : elle empêche uniquement l'armement, le lancement à la main reste possible.

Ce que seule une étape antérieure peut produire est vérifié par l'application à l'étape même : l'existence d'un fichier, d'une section ou d'un titre. S'il manque à ce moment, l'étape échoue.

## Commandes

Les commandes, classées selon leur objet. Les chemins sont relatifs à la racine de la zone.

### Fichiers et dossiers

| Commande | Signification | Indications | Exemple |
| --- | --- | --- | --- |
| `create` | créer un fichier, vide ou avec contenu | chemin ; au choix une source | `create "Journal/{{date}}.md" from-template "Jour.md"` |
| `rename` | renommer un fichier ou un dossier | chemin, nouveau nom | `rename "Brouillon.md" "Note {{date}}.md"` |
| `move` | déplacer un fichier ou un dossier dans un dossier ; les liens sont mis à jour | chemin, dossier cible | `move "{{file}}" "Archives/2026"` |
| `copy` | copier un fichier | chemin, cible | `copy "Gabarits/Liste.md" "Projets/Nouveau/Liste.md"` |
| `mkdir` | créer un dossier, même imbriqué | chemin | `mkdir "Projets/Nouveau/Notes"` |
| `open` | ouvrir un fichier dans la fenêtre ou passer à lui | chemin | `open "Journal/{{date}}.md"` |
| `close` | fermer un document ouvert | chemin | `close "{{file}}"` |

- **Cible existante :** si la cible de `create`, `copy`, `rename` ou `move` existe déjà, l'étape échoue ; rien n'est écrasé.
- **Dossier cible manquant :** `create`, `copy` et `move` le créent à l'intérieur de la zone. Si `move` ou `rename` échoue, l'étape supprime ensuite les dossiers qu'elle a créés à cet effet et qui sont restés vides, de sorte qu'une nouvelle exécution réussit une fois la cause éliminée ; un dossier qui existait déjà ou qui n'est pas vide est conservé.
- **Déplacer et renommer** suivent le même chemin que le renommage dans le panneau de zone : les liens vers le fichier sont mis à jour. Pour un document, les sous-pages, les parties d'un [document divisé](document-parts.md) et le fichier compagnon suivent ; un autre fichier, par exemple une image ou un fichier PDF, se déplace seul, même si un document du même nom se trouve à côté. Un lien sans extension comme `[[plan]]` n'est mis à jour que s'il ouvre le fichier déplacé ; si un document porte ce nom, le lien reste au document. Si `rename` renomme un fichier qui n'est pas un document et qu'on ne sait pas avec certitude vers quoi pointent de tels liens, par exemple parce que la zone est encore lue, ils peuvent rester inchangés ; la barre d'état et le journal de l'exécution indiquent alors le nombre de fichiers concernés et le premier d'entre eux. Il en va de même pour un document dont le nom existe plusieurs fois dans la zone, lorsqu'un clic sur le lien propose de choisir entre plusieurs documents. Si un fichier change de dossier, un lien avec une partie de dossier comme `![[images/a.png]]` pointe ensuite vers le nouvel emplacement, écrit relativement au document qui contient le lien ; un lien avec seulement le nom du fichier reste tel quel. Pour un dossier entier, il en va de même pour chaque fichier qu'il contient, y compris les images d'un dossier sans document. Si l'étape échoue après le déplacement d'une partie du dossier, les liens vers les fichiers déjà déplacés sont tout de même mis à jour.
- **Racine de la zone :** `rename "." "Archive" allow-root` ne renomme pas le dossier de la zone ; il range tout le contenu dans un nouveau sous-dossier `Archive` de la zone, et le dossier de la zone garde son nom. Sans l'ajout `allow-root`, l'étape échoue, et le message nomme l'ajout ; sur tout autre chemin, l'ajout est sans effet. L'exécution se termine ensuite avec le message « Le contenu de l’espace ‹Nom› se trouve maintenant dans le sous-dossier ‹Archive› ; le workflow s’arrête ici. » Dans la zone s'appliquent alors, immédiatement et durablement, les paramètres par défaut ; les paramètres propres et la fiche d'identité d'une base de données se trouvent avec le contenu dans le sous-dossier. Ils s'appliquent de nouveau lorsque vous ouvrez le sous-dossier comme zone ou remettez le contenu en place. Pour une zone avec base de données, l'étape exige l'autorisation `define` sur toutes les tables.
- `mkdir` sur un dossier existant et `close` sur un document non ouvert réussissent sans rien modifier. `close` sur un document non enregistré affiche la demande d'enregistrement habituelle ; « Annuler » met fin à l'exécution à cette ligne.
- **Fiches de la base de données :** `copy`, `move` et `rename` d'une fiche, ainsi qu'un fichier portant un identifiant d'enregistrement qui arriverait dans le dossier d'une table en fichier de fiches, suivent les règles de la section « Commandes de texte et fichiers de la base de données ». Si la même exécution a auparavant modifié une fiche dans l'état non enregistré d'une autre fenêtre, elle ne copie pas cet état dans le dossier de sa table, contrairement à ce que décrit la section « Contenu et en-tête » : elle s'arrête à un tel `copy` et demande d'enregistrer d'abord dans cette fenêtre.

### Contenu et en-tête

| Commande | Signification | Indications | Exemple |
| --- | --- | --- | --- |
| `append` | placer un contenu à la fin d'un fichier | chemin, source | `append "{{file}}" from-section "Points ouverts"` |
| `insert` | insérer un contenu sous un titre ou au début | chemin, emplacement (`under "Titre"` ou `at-start`), source | `insert "{{file}}" under "Journal" from-section "Entrée"` |
| `replace` | remplacer chaque occurrence d'un texte | chemin, texte cherché, remplacement | `replace "{{file}}" "PROJET" "{{prompt:Nom du projet ?}}"` |
| `set-property` | définir ou modifier une propriété dans l'en-tête | chemin, nom, valeur | `set-property "{{file}}" statut "terminé"` |
| `remove-property` | retirer une propriété de l'en-tête | chemin, nom | `remove-property "{{file}}" brouillon` |

- `insert … under` insère directement sous le titre, avant son contenu existant ; `insert … at-start` insère au début du texte, après l'en-tête. Si le titre manque ou apparaît plusieurs fois, l'étape échoue.
- `replace` remplace chaque occurrence, comme « Tout remplacer » dans l'éditeur ; s'il n'en trouve aucune, l'étape échoue.
- `set-property` et `remove-property` laissent les autres propriétés dans leur ordre. `remove-property` sur une propriété qui n'existe pas réussit sans modification.
- **Fichiers ouverts :** si le fichier cible est ouvert dans une fenêtre et non enregistré, la modification va à cette fenêtre et y apparaît comme modification dans l'éditeur ; le travail non enregistré est conservé. Cela vaut aussi lorsqu'une autre fenêtre affiche le même fichier sans modification ; le fichier lui-même reste alors inchangé jusqu'à ce que vous enregistriez dans la fenêtre qui contient les saisies. Sinon, le fichier est écrit directement, même s'il est ouvert dans une fenêtre mais non modifié ; la fenêtre affiche ensuite le nouvel état sans la marque de modifications non enregistrées. Si une saisie commence dans un tel fichier non modifié pendant que l'exécution y écrit, le dialogue « Fichier modifié entre-temps » peut apparaître. « Conserver ma version » garde les saisies ; ce que l'exécution a écrit juste avant ne figure alors plus dans le fichier, mais dans l'[historique du document](history.md). « Recharger depuis le disque » abandonne les saisies ainsi que tout ce que l'exécution a écrit ensuite dans cette fenêtre. Si l'exécution a modifié un fichier dans l'état non enregistré d'une autre fenêtre et le copie ensuite avec `copy` sans l'avoir déplacé auparavant, la copie contient l'état de cette fenêtre, modification comprise. Si elle le déplace ensuite avec `move`, le fichier est déplacé sur le disque, et la fenêtre qui contient les saisies le suit au nouvel emplacement ; les saisies restent non enregistrées jusqu'à ce que vous y enregistriez, et l'enregistrement se fait alors au nouvel emplacement. Dans le journal de l'exécution, sur la page « Exécutions des workflows », ces étapes portent l'ajout « (non enregistré dans une autre fenêtre) ». Si l'autre fenêtre ne répond pas lors de la modification ou de la copie, l'exécution s'arrête à cette ligne. Si une autre fenêtre contient des modifications non enregistrées du fichier et que l'exécution ne l'y a pas modifié elle-même, `copy` copie la version enregistrée. Avec un document divisé, l'exécution s'arrête toujours à `copy`.
- **Fichiers de la base de données :** dans un fichier de table ou une fiche, ces commandes modifient le texte libre et les propriétés qui ne sont pas un champ de la table ; elles ne modifient ni les enregistrements, ni les champs, ni la structure (section « Commandes de texte et fichiers de la base de données »).

### Application et déroulement

| Commande | Signification | Indications | Exemple |
| --- | --- | --- | --- |
| `command` | exécuter une commande de l'application | identifiant de commande | `command view.modeSplit` |
| `macro` | exécuter une macro des paramètres | nom de la macro | `macro "Début de journée"` |
| `workflow` | exécuter un autre workflow du dossier de workflows | nom du workflow | `workflow "Créer les dossiers"` |
| `wait` | pause en secondes, au plus 10 | nombre | `wait 2` |
| `notify` | afficher un texte comme message | texte | `notify "Bilan hebdomadaire créé"` |
| `stop` | mettre fin à l'exécution avec un texte | texte | `stop "Rien à faire"` |

- `command` prend l'identifiant fixe d'une commande, comme `view.modeSplit`, `view.modeLive` ou `file.save`, et l'exécute dans la fenêtre de lancement. Si elle n'est pas exécutable sur le moment, l'étape échoue. Macros et workflows ne passent pas par `command`, mais par leurs propres commandes.
- `macro` et `workflow` peuvent être imbriqués sur cinq niveaux au plus. Un workflow appelé revient après sa dernière étape ; si une étape y échoue, toute l'exécution prend fin.
- `notify` affiche son texte dans la barre d'état et, lors d'une exécution planifiée ou déclenchée par un événement, aussi comme notification du système d'exploitation (section « Déroulement d'une exécution »).
- `stop` met fin à toute l'exécution, même depuis un workflow appelé ; la barre d'état affiche « Workflow ‹Nom› arrêté à la ligne N : texte ».

### Commandes d'entretien

| Commande | Signification | Indications | Exemple |
| --- | --- | --- | --- |
| `delete` | supprimer : placer un fichier ou un dossier dans la corbeille | chemin | `delete "Brouillons/Ancien.md"` |
| `add-tag` | ajouter une étiquette à la liste `tags` de l'en-tête | chemin, étiquette | `add-tag "{{file}}" "terminé"` |
| `remove-tag` | retirer une étiquette de la liste `tags` de l'en-tête | chemin, étiquette | `remove-tag "{{file}}" "brouillon"` |
| `complete-task` | cocher la première tâche ouverte contenant le texte cherché | chemin, texte cherché | `complete-task "Projets/Plan.md" "Envoyer l'offre"` |
| `confirm` | poser une question avec « Oui » et « Non » | question | `confirm "Archiver tous les brouillons ?"` |

- **`delete`** place la cible dans la corbeille, comme la suppression dans le panneau de zone ; un dossier part en entier. Avec un document partent son fichier compagnon (`.mdd`) avec l'état d'exécution, ses justificatifs de modification (`.mddl`) et, pour un document divisé, toutes les parties ; un autre fichier, par exemple une image, part seul dans la corbeille. `delete` ne supprime la racine de la zone (`delete "."`) qu'avec l'ajout `allow-root` ; sans lui, l'étape échoue, et le message nomme l'ajout. Avec lui, toute la zone avec tous ses fichiers part dans la corbeille, et l'exécution se termine ensuite avec le message « L’espace ‹Nom› est dans la corbeille ; le workflow s’arrête ici. » Enregistrez d'abord tous les documents ouverts de la zone : les modifications non enregistrées ne peuvent plus être enregistrées dans la zone ensuite ; l'enregistrement propose alors un emplacement hors de la zone (page [Historique du document](history.md)). Une cible supprimée se récupère dans la corbeille. Une fiche, `delete` la supprime par la base de données (section « Commandes de texte et fichiers de la base de données »).
- **Une confirmation par exécution :** si une exécution contient `delete`, **une** confirmation avant la première étape nomme toutes les cibles de l'exécution avec leur chemin, y compris celles des workflows appelés ; « Non » ne laisse s'exécuter aucune étape, et l'exécution compte comme saisie annulée. Si une cible est ouverte dans cette fenêtre, elle est fermée avant l'étape ; en cas de modifications non enregistrées apparaît la demande d'enregistrement habituelle, et « Annuler » met fin à l'exécution à cette ligne. Si la racine de la zone fait partie des cibles, la confirmation nomme la zone et indique que toute la zone avec tous ses fichiers part dans la corbeille et que les modifications non enregistrées des documents ouverts ne peuvent plus être enregistrées ensuite.
- **`add-tag` et `remove-tag`** ne modifient que la liste `tags` de l'en-tête ; une étiquette déjà présente ou absente n'est pas une erreur. Un `#` initial est omis, et la casse ne compte pas dans la comparaison ; une étiquette vide ou contenant des espaces n'est pas valide. Si `remove-tag` retire la dernière étiquette, la liste vide `tags: []` reste en place. Les étiquettes dans le texte (`#étiquette`) restent intactes ; pour elles, il y a `replace`.
- **`complete-task`** cherche parmi les tâches ouvertes du fichier, celles-là mêmes que montre la [requête de tâches](tasks.md), la première dont le texte contient le texte cherché, en respectant la casse. Elle la coche comme un clic dans la requête de tâches, avec la date d'achèvement selon les paramètres des tâches. Si elle n'en trouve aucune, l'étape échoue.
- **`confirm`** affiche la question avec « Oui » et « Non ». « Oui » poursuit l'exécution ; « Non » y met fin sans échec, et la barre d'état affiche « Workflow ‹Nom› arrêté à la ligne N : Réponse « Non » à «question» ».
- **Fichiers ouverts :** sur un fichier ouvert et non enregistré dans une fenêtre, `add-tag`, `remove-tag` et `complete-task` agissent par cette fenêtre, comme les commandes de contenu ; sinon, elles écrivent directement le fichier.
- `delete` et `confirm` exigent une personne présente : dans un workflow avec `trigger: schedule` ou `trigger: event`, ils constituent l'anomalie « Manuel uniquement ».

### Conditions, répétitions et scripts

Ces commandes ouvrent un **bloc** que ferme une ligne `end` ; les étapes intermédiaires ne s'exécutent que si la condition est remplie, ou une fois par fichier. `script` est une étape unique. Détails dans les sections « Conditions et répétitions » et « Étape de script ».

| Commande | Signification | Indications | Exemple |
| --- | --- | --- | --- |
| `if-exists` | si présent : bloc seulement si le fichier ou le dossier existe | chemin | `if-exists "Journal.md"` |
| `if-missing` | si absent : bloc seulement si le fichier ou le dossier manque | chemin | `if-missing "Journal/{{date}}.md"` |
| `if-property` | si propriété : bloc seulement si la propriété de l'en-tête a la valeur ou, sans valeur, est définie | chemin, nom, valeur facultative | `if-property "{{file}}" status "ouvert"` |
| `if-script` | si script : bloc seulement si le script d'une section est rempli | titre | `if-script "Comptage"` |
| `else` | sinon : introduit la partie qui vaut si la condition n'est pas remplie | aucune | `else` |
| `end` | fin : ferme le bloc d'une condition ou d'une boucle | aucune | `end` |
| `for-each` | pour chaque : bloc une fois par fichier correspondant au motif | dossier avec motif de fichier | `for-each "Entrée/*.md"` |
| `script` | script : exécuter le bloc de script d'une section et nommer son résultat | titre, `as "nom"` | `script "Comptage" as "nombre"` |

### Base de données

Ces commandes travaillent avec les enregistrements de la [base de données](database.md) de la zone. Détails dans la section « Commandes de base de données ».

| Commande | Signification | Indications | Exemple |
| --- | --- | --- | --- |
| `db-create` | créer un enregistrement | table, paires `champ="valeur"`, au choix `as "nom"` | `db-create "Library" title="The Invincible" author="Stanisław Lem" pages="186"` |
| `db-update` | modifier un enregistrement | table, enregistrement, paires `champ="valeur"` | `db-update "Library" "Solaris" loanNote="prêté"` |
| `db-delete` | supprimer un enregistrement | table, enregistrement | `db-delete "Library" "r-00024"` |
| `db-query` | requête dans un fichier : écrire le résultat d'un fichier de requête sous forme de tableau | fichier de requête, `into "cible"`, au choix `under "titre"` | `db-query "Long Books.md" into "Liste de lecture.md" under "Gros livres"` |
| `db-for-each` | pour chaque enregistrement : le bloc une fois par enregistrement d'un fichier de requête | fichier de requête | `db-for-each "Long Books.md"` |
| `db-open` | ouvrir un formulaire : montrer un enregistrement dans son formulaire par défaut ou, sans enregistrement, en commencer un nouveau | table, au choix enregistrement | `db-open "Library" "Solaris"` |
| `db-open-list` | ouvrir un formulaire de liste : ouvrir un fichier de requête | fichier de requête | `db-open-list "Loans List.md"` |
| `db-check` | contrôler la cohérence : toutes les tables ou une seule | au choix table | `db-check "Library"` |

### Sources d'un contenu

`create`, `append` et `insert` tirent leur contenu de l'une de trois sources. Un contenu ne figure jamais comme texte libre dans la ligne de commande.

| Option | Contenu |
| --- | --- |
| `from-template "chemin"` | un modèle du dossier de modèles, rempli comme lors de l'application d'un modèle ; ses dialogues de saisie apparaissent avant la première étape |
| `from-file "chemin"` | le contenu d'un autre fichier de la zone, tel quel, dans l'état où il se trouve à l'étape |
| `from-section "Titre"` | le contenu d'une section du fichier de workflow lui-même, tel quel |

Une section est le texte sous son titre jusqu'au titre suivant de même niveau ou de niveau supérieur, sans le titre lui-même ; les sous-sections en font partie. Elle est trouvée comme avec un lien `[[Fichier#Titre]]`. N'est pas encore trouvé ainsi un titre qui contient un lien ou une mise en forme entre traits de soulignement comme `_Brouillon_` ou `__Brouillon__`, ou qui porte un identifiant propre `{#id}` ; la commande ne trouve un tel titre ni par son texte ni par l'identifiant. Elle signale alors la section comme introuvable et n'écrit rien. Cela vaut pour toute commande de workflow qui nomme une section ou un titre, y compris `under`. `from-file` et `from-section` copient tel quel : les espaces réservés qu'ils contiennent restent en place. Seul un modèle est rempli. Si l'extension « Modèles » est désactivée, la vérification signale « Les modèles sont désactivés » pour `from-template` ; les workflows sans modèle continuent de s'exécuter.

## Espaces réservés

Les espaces réservés valent dans chaque indication d'une ligne de commande. Modèles et workflows partagent le même jeu ; l'écriture avec décalage et format est décrite sur la page [Modèles](templates.md).

| Espace réservé | Valeur dans une ligne de commande |
| --- | --- |
| `{{date}}`, `{{time}}` | date et heure du lancement, aussi avec décalage et format : `{{date:+7d:dd.MM.yyyy}}` |
| `{{file}}` | chemin du document actif au lancement, relatif à la racine de la zone, par exemple `Projets/Plan.md` ; lors d'une exécution déclenchée par un événement, le fichier de l'événement (section « Événements ») |
| `{{title}}` | titre du document actif au lancement |
| `{{folder}}` | dossier du document actif au lancement, relatif à la racine de la zone |
| `{{area}}` | nom de la zone |
| `{{clipboard}}` | texte du presse-papiers au lancement ; lors d'une exécution planifiée ou déclenchée par un événement, ce qui se trouve à ce moment dans le presse-papiers |
| `{{prompt:Question}}`, `{{prompt:Question:Défaut}}` | dialogue de saisie |
| `{{select:Question:a,b,c}}` | dialogue de choix |
| `{{from}}` | avec `file-moved`, l'ancien chemin du fichier |
| `{{task}}` | avec `task-done`, le texte de la tâche terminée |
| `{{item}}`, `{{item:name}}` | dans une boucle `for-each`, le chemin du fichier en cours et son nom sans extension |
| `{{script:name}}` | le résultat de l'étape de script `script … as "name"` |
| `{{record:champ}}`, `{{record:id}}`, `{{record:table}}`, `{{record:file}}` | dans une boucle `db-for-each`, un champ de l'enregistrement courant, son identifiant, sa table et son fichier (section « Commandes de base de données ») |
| `{{created:nom}}` | l'identifiant de l'enregistrement que `db-create … as "nom"` a créé |
| `{{db:Table:Enregistrement:Champ}}` | la valeur d'un champ de la base de données, lue au moment de l'étape |

- **Tous les dialogues avant la première étape :** les dialogues de saisie et de choix de toute l'exécution apparaissent l'un après l'autre avant que quoi que ce soit ne se produise, y compris ceux des modèles utilisés et des workflows appelés. Une même question n'est posée qu'une fois et vaut partout. Annuler un dialogue annule l'exécution, et aucune étape ne s'exécute.
- **Un instant par exécution :** `{{date}}` et `{{time}}` ont la même valeur dans toutes les lignes, même au passage de minuit. De même, le presse-papiers est lu une seule fois au lancement, et `{{clipboard}}` a le même contenu dans toutes les lignes.
- **Dans un modèle utilisé par un workflow**, `{{title}}` et `{{folder}}` désignent comme d'habitude le nouveau fichier, tandis que `{{file}}` et `{{area}}` désignent le document actif et la zone.
- **Selon la planification et lors d'événements**, personne n'est là pour répondre à un dialogue : dans un workflow avec `trigger: schedule` ou `trigger: event`, les espaces réservés de saisie et de choix constituent l'anomalie « Manuel uniquement ».
- `{{item}}`, `{{item:name}}`, `{{script:name}}`, `{{record:…}}`, `{{created:…}}` et `{{db:…}}` ne reçoivent leur valeur qu'en cours d'exécution ; dans le nom d'un workflow ou d'une macro, le chemin d'un modèle et la cible de `delete`, ils constituent donc une anomalie.
- `{{record:…}}`, `{{created:…}}` et `{{db:…}}` ne valent que dans les lignes de commande. Dans un modèle, y compris un modèle qu'un workflow insère, ils restent tels quels sous forme de texte.
- `{{cursor}}` n'est pas autorisé dans une ligne de commande. `\{{` écrit un `{{` littéral.
- Si `{{folder}}` reste vide dans le dossier racine, `"{{folder}}/Nouveau.md"` donne le chemin `Nouveau.md`. Sans document actif, `{{file}}` est vide, et un chemin qui en découle est une anomalie.

## Lancer un workflow

Un workflow ne se lance que dans une zone ouverte, et ses chemins valent dans cette zone, même si le fichier provient du dossier de workflows de l'application ou d'une zone liée. Les moyens à la main :

| Moyen | Effet |
| --- | --- |
| **Fichier → Workflows** | chaque workflow du dossier de workflows comme entrée, les sous-dossiers comme sous-menus |
| **Palette de commandes** (`Ctrl+K` par défaut) | chaque workflow du dossier de workflows comme commande sous son nom |
| **Barre d'état et menu contextuel** | la commande d'un workflow, placée par le [placement des commandes](command-placement.md) |
| **Raccourci clavier** | attribué à la commande d'un workflow sous « Paramètres → Raccourcis clavier » |
| **Bouton « Lancer » au-dessus du bloc** | dans le mode direct, la vue rendue et la vue partagée, à droite dans la ligne d'en-tête du bloc ; lance tout fichier de workflow, même hors du dossier de workflows, avec l'état présent dans l'éditeur |
| **« Lancer » dans le panneau de zone** | tout en haut du menu contextuel de chaque fichier de workflow de la zone |
| **Page « Exécutions des workflows »** | bouton « Lancer » dans la ligne de chaque workflow |

Le bouton au-dessus du bloc est désactivé tant que la vérification signale une anomalie. Pour un document jamais enregistré, il affiche « Enregistrez d'abord », hors d'une zone « Ne peut être lancé que dans une zone ouverte ». Un workflow armé s'exécute en plus de lui-même selon sa planification ou lors de son événement ; le lancement à la main reste possible à tout moment.

La commande d'un workflow reçoit son identifiant du chemin du fichier dans le dossier de workflows ; deux workflows de même nom dans des sous-dossiers différents restent ainsi distincts. **Renommer un workflow dans l'application ou le déplacer à l'intérieur du dossier de workflows conserve ses attributions :** un raccourci clavier, une place dans la barre d'état, le menu contextuel ou la barre de format et une étape de macro qui l'appelle suivent. **En dehors de l'application**, par exemple dans le gestionnaire de fichiers, l'application ne remarque pas le changement de nom ; les attributions perdent alors leur cible et doivent être redéfinies. Un workflow déplacé hors du dossier de workflows n'est plus une commande ; ses attributions restent enregistrées et agissent de nouveau dès qu'il revient au même endroit.

## Déroulement d'une exécution

1. L'application vérifie le workflow ainsi que les workflows qu'il appelle.
2. Les dialogues de tous les espaces réservés apparaissent l'un après l'autre ; si l'exécution contient `delete` ou `db-delete`, la confirmation unique des cibles à supprimer suit.
3. Les étapes s'exécutent strictement l'une après l'autre ; chacune attend la précédente. Les conditions et les boucles décident des étapes qui s'exécutent et du nombre de fois.
4. Le premier échec met fin à l'exécution. La barre d'état affiche « Workflow ‹Nom› interrompu à la ligne N : motif ».

**Si une autre voie modifie un fichier pendant qu'une étape le traite**, l'étape n'écrit rien, et l'exécution s'interrompt avec le motif que le fichier a été modifié par une autre voie depuis sa lecture ; rien n'est jamais écrasé sans le signaler. Sous Windows, l'exécution s'interrompt de même si le fichier est en cours d'enregistrement par un autre ordinateur ou un second EM4me en cours d'exécution.

Les étapes exécutées le restent ; il n'y a pas d'annulation d'une exécution (section « Ce qu'une exécution a fait »). **Au plus un workflow s'exécute par fenêtre** ; un second lancement pendant une exécution est refusé avec un message.

**Messages :** lors d'un lancement à la main, `notify` affiche son texte dans la barre d'état. Lors d'une exécution planifiée, même rattrapée, et lors d'une exécution déclenchée par un événement, le texte part en outre comme **notification du système d'exploitation**, avec le nom du workflow pour titre ; de même l'interruption d'une telle exécution avec la ligne et le motif, même si le workflow ne contient pas de `notify`. La notification n'apparaît que si aucune fenêtre de l'application n'est au premier plan, et une seule fois par message ; sinon, le message dans la barre d'état suffit. Si et comment le système d'exploitation l'affiche relève de ses propres réglages de notification.

## Conditions et répétitions

Une **condition** ne laisse s'exécuter des étapes que si quelque chose est vrai ; une **boucle** répète des étapes pour chaque fichier d'un dossier. Toutes deux ouvrent un bloc que ferme une ligne `end` :

```workflow
# Créer la note du jour seulement si elle manque
if-missing "Journal/{{date}}.md"
  create "Journal/{{date}}.md"
else
  notify "La note du jour existe déjà"
end
open "Journal/{{date}}.md"
```

### Conditions

- `if-exists "chemin"` est remplie si le fichier ou le dossier existe, `if-missing "chemin"` s'il manque.
- `if-property "chemin" nom "valeur"` est remplie si la propriété de l'en-tête a exactement cette valeur ; nombres et valeurs booléennes se comparent selon leur écriture. Pour une **liste** comme `tags`, elle est remplie si la liste contient la valeur. Sans valeur (`if-property "chemin" nom`), elle est remplie si la propriété est définie et non vide, pour une liste si la liste n'est pas vide. Un fichier sans en-tête ne la remplit pas ; si le fichier manque, l'étape échoue.
- `if-script "section"` est remplie si le script de la section est rempli (section « Étape de script »).
- La vérification a lieu quand la ligne est atteinte, avec l'état laissé par les étapes précédentes ; un fichier ouvert et non enregistré compte avec son état dans l'éditeur.

### La forme en bloc

- `else` introduit au choix la partie qui vaut si la condition n'est pas remplie ; chaque condition a au plus un `else`, une boucle n'en a aucun.
- `end` ferme le dernier bloc ouvert. `else` et `end` figurent chacun sur une ligne propre.
- **L'indentation** est autorisée et recommandée pour que le bloc reste lisible ; elle n'a aucune signification.
- Les blocs s'imbriquent jusqu'à **trois niveaux**, boucle comprise.
- Un `end` manquant ou en trop, un `else` sans condition et une imbrication trop profonde sont signalés par la vérification avant la première étape, avec la ligne.

### Boucle sur les fichiers d'un dossier

`for-each "dossier/motif"` répète les étapes jusqu'à `end` pour chaque fichier correspondant au motif. `{{item}}` est alors le chemin du fichier en cours, relatif à la racine de la zone, `{{item:name}}` son nom sans extension :

```workflow
# Archiver les notes terminées de l'entrée
for-each "Entrée/*.md"
  if-property "{{item}}" status "terminé"
    add-tag "{{item}}" "archive"
    move "{{item}}" "Archive"
  end
end
```

- **Motif :** d'abord le dossier, puis un motif du nom de fichier avec `*` pour un nombre quelconque de caractères et `?` pour exactement un, par exemple `Entrée/*.md`. Un `**` avant le motif de fichier ajoute les sous-dossiers (`Projets/**/*.md`), un `**` à la fin désigne tous les fichiers, sous-dossiers compris (`Entrée/**`). La casse ne compte pas ; des caractères génériques dans la partie dossier constituent une anomalie.
- **Liste fixe :** les fichiers sont déterminés à l'entrée dans la boucle et traités par ordre alphabétique, les nombres comme dans le gestionnaire de fichiers (`2` avant `10`). Les fichiers que l'exécution crée dans la boucle ne s'y ajoutent pas. Les fichiers et dossiers dont le nom commence par un point ne comptent pas.
- **Limite :** au plus **500 fichiers**. Au-delà, l'étape échoue avant la première répétition, avec « Plus de 500 fichiers ; aucun fichier n'a été traité ». Un dossier manquant est également un échec.
- Les boucles ne s'imbriquent pas les unes dans les autres ; une condition dans la boucle est autorisée.
- `{{item}}` et `{{item:name}}` ne valent qu'à l'intérieur d'une boucle. Les dialogues de saisie dans la boucle apparaissent une fois avant la première étape, et la réponse vaut pour chaque fichier.

## Étape de script

Une **étape de script** exécute un [bloc de script](scripts.md) du fichier de workflow et utilise son résultat dans les lignes suivantes ou comme condition. Le script calcule et vérifie ; il ne peut pas écrire. L'exemple compte les fichiers du dossier « Tâches » avec `status: ouvert` :

````markdown
```workflow
script "Comptage" as "ouverts"
if-script "Comptage"
  notify "Fichiers ouverts dans le dossier Tâches : {{script:ouverts}}"
else
  notify "Rien d'ouvert"
end
```

## Comptage

```perspective-script
return pq.pages('Tâches').filter(function (p) { return p.status === 'ouvert'; }).length;
```
````

- **`script "section" as "nom"`** exécute le premier bloc de script (`perspective-script`) sous le titre « section » du fichier de workflow ; la section se trouve comme avec `from-section`. Son **résultat** est ensuite disponible comme `{{script:nom}}` dans chaque ligne suivante : la valeur de retour du script (un texte, un nombre ou une valeur booléenne), sinon le texte de sa sortie sans espaces en bordure. Le nom se compose de lettres, de chiffres, de `_` et de `-` ; la casse ne compte pas, et chaque nom n'est attribué qu'une fois.
- **`if-script "section"`** ouvre un bloc comme les autres conditions. Elle est remplie si le script renvoie `true`, un texte non vide ou un nombre différent de zéro ; `false`, un texte vide, `0` et l'absence de valeur ne la remplissent pas.
- **Le même bac à sable que les blocs de script :** le script lit les données de la zone par l'interface pq, avec le fichier de workflow comme document propre (`pq.current()`), et n'a accès ni aux fichiers, ni au réseau, ni à l'application. Il est **en lecture seule**. Il est interrompu après **5 secondes**. Une erreur ou une interruption est un échec de l'étape et termine l'exécution avec « Échec du script » ou « Script interrompu après 5 secondes ».
- **Paramètre « Exécuter les blocs de script » :** l'étape de script suit le même paramètre que les blocs de script (**Paramètres → Comportement**, désactivé par défaut). S'il est désactivé, la vérification signale « Les blocs de script sont désactivés » avec la ligne ; le workflow ne s'exécute pas et ne peut pas être armé. Juste avant chaque script, l'application interroge de nouveau le paramètre.
- La vérification cherche la section avant la première étape : si elle manque, existe plusieurs fois ou ne contient aucun bloc de script, c'est une anomalie. Un `{{script:nom}}` placé avant l'étape qui le fournit est aussi une anomalie ; si l'étape qui le fournit ne s'est pas exécutée dans une branche, la ligne échoue.

## Commandes de base de données

Avec les commandes de base de données, un workflow travaille avec les enregistrements de la [base de données](database.md) de la zone : il crée, modifie et supprime des enregistrements, écrit le résultat d'un fichier de requête sous forme de tableau dans un fichier, répète des étapes pour chaque enregistrement d'une requête, lit des valeurs de champ isolées, ouvre des formulaires et contrôle la cohérence. L'exemple inscrit une note de prêt pour chaque gros livre, écrit la liste des gros livres dans une note puis contrôle la table :

````markdown
```workflow
db-for-each "Long Books.md"
  db-update "Library" "{{record:id}}" loanNote="long : {{record:pages}} pages"
end
db-query "Long Books.md" into "Liste de lecture.md" under "Gros livres"
db-check "Library"
```
````

Les commandes de base de données exigent l'extension « Base de données ». Si elle est désactivée, la vérification signale « La base de données est désactivée » pour chacune de ces commandes, et le workflow ne s'exécute pas.

### Table, enregistrement et valeurs

- **La table** s'indique par son nom, comme avec `FROM` dans une requête, ou par le chemin de son fichier : `"Library"` ou `"Library.md"`. Si deux tables portent le même nom, la vérification signale « Table ambiguë » ; le chemin aide alors.
- **L'enregistrement** se trouve comme dans un lien : d'abord comme identifiant, `r-00042` ou `r-42`, sinon par sa forme d'affichage, par exemple `"Solaris"`. Si plusieurs enregistrements portent cette forme d'affichage, l'étape échoue avec « ambigu » et ne prend jamais le premier ; si aucun n'est trouvé, avec « introuvable ». Juste après une modification de la table, par exemple quand la colonne qui fournit le nom affiché a été supprimée, un nom peut encore désigner l'enregistrement qui s'appelait ainsi auparavant. Si l'enregistrement trouvé ne porte plus ce nom, l'étape échoue, ne modifie rien et indique le motif ; relancer le workflow ou indiquer l'identifiant de l'enregistrement y remédie.
- **Les valeurs** s'écrivent en paires `champ="valeur"` et sont toujours du texte, même un nombre comme `pages="224"`. La base de données contrôle à l'écriture, comme dans le formulaire, si une valeur convient à son champ.
- **La vérification avant l'exécution** connaît les tables et les champs : une table inconnue, un champ que la table n'a pas et un champ donné deux fois sur une ligne constituent une anomalie avec ligne. Si une indication contient un espace réservé, l'application vérifie après le remplissage.

### Créer, modifier et supprimer des enregistrements

- `db-create` crée un enregistrement, `db-update` modifie les champs nommés d'un enregistrement, `db-delete` en supprime un. Les deux premières demandent au moins une paire.
- **La même voie que le formulaire :** chaque commande écrit avec toutes les règles de la table, c'est-à-dire règles de contrôle, valeurs obligatoires, clé, protection contre la suppression et autorisations. Si la base de données refuse, l'étape échoue avec la phrase que montre aussi le formulaire.
- **Lu à neuf :** `db-update` et `db-delete` lisent l'enregistrement juste avant d'écrire. Si quelqu'un d'autre le modifie entre-temps, l'étape échoue. Si quelqu'un modifie justement l'enregistrement dans un formulaire, l'étape échoue aussitôt, sans attendre.
- **Le nouvel identifiant :** après `db-create "Library" title="The Invincible" as "nouveau"`, l'identifiant de l'enregistrement créé est disponible dans chaque ligne suivante sous la forme `{{created:nouveau}}`, par exemple dans `db-open "Library" "{{created:nouveau}}"`. Le nom se compose de lettres, de chiffres, de `_` et de `-` ; la casse ne compte pas, et chaque nom n'est attribué qu'une fois. Un `{{created:…}}` avant sa création constitue une anomalie ; si la création ne s'est pas exécutée dans une branche, la ligne échoue.
- Dans une table en **forme en fichier de fiches**, `db-create` crée une fiche ; son nom est la valeur de la clé. Les valeurs obligatoires y valent aussi : si un champ obligatoire reste sans valeur, l'étape échoue avec un motif comme en forme de table, et rien n'est créé.
- **Avant de supprimer**, l'application demande une fois avant la première étape et nomme ce qui sera supprimé ; « Non » ne laisse s'exécuter aucune étape. Si une cible n'est connue qu'au cours de l'exécution, la confirmation dit en mots ce qui sera supprimé, par exemple « L'enregistrement de la table 'Library' créé au cours de cette exécution » ; dans une boucle sur des enregistrements, elle nomme la requête, la table et la limite de 500.
- **Un enregistrement encore référencé** ne peut pas être supprimé, comme dans le formulaire.

### Requête dans un fichier

`db-query "Long Books.md" into "Liste de lecture.md" under "Gros livres"` exécute un [fichier de requête](database.md) et écrit son résultat sous forme de tableau fixe dans un fichier.

- **La source** est un fichier de requête avec la marque `db-query` et exactement un bloc de requête. Il s'exécute comme dans sa vue de lecture, indications comme `this.minpages` comprises. Si le fichier n'est pas un fichier de requête, la vérification signale « Pas un fichier de requête » ; si sa requête est erronée, « Requête erronée ».
- **Le tableau** porte les libellés des colonnes en ligne d'en-tête et les valeurs telles que la vue de requête les montre ; un enregistrement devient un lien avec sa forme d'affichage comme texte, par exemple `[[Library#^r-00003|Solaris]]`, de sorte que la note montre le titre comme la vue de requête. Sans résultat, il reste un tableau sans lignes, suivi de la phrase que montre aussi la vue de requête.
- **Les valeurs de la base de données** apparaissent dans le tableau comme du texte, telles que la vue de requête les montre : elles ne déclenchent ni incorporation, ni lien, ni mise en forme, et une valeur comme `**important**` garde ses astérisques. Les espaces au début et à la fin d'une valeur disparaissent. Un lien vers un fichier ou un enregistrement reste un lien ; si le nom du fichier ou de la table contient des caractères qui cassent l'écriture d'un lien, comme des crochets, le lien apparaît comme texte.
- **Avec `under`**, le tableau remplace le contenu de cette section, et le titre reste ; s'il manque ou apparaît plusieurs fois, l'étape échoue comme avec `insert`. Une deuxième exécution remplace le tableau au lieu d'en ajouter un deuxième. **Sans `under`**, l'étape crée le fichier et échoue s'il existe déjà, comme avec `create`. Pour collecter, on écrit dans un fichier daté : `into "Rapports/{{date}}.md"`.
- Les enregistrements qu'une étape antérieure de la même exécution a écrits figurent déjà dans le résultat.

### Boucle sur des enregistrements

`db-for-each` répète les étapes jusqu'à `end` pour chaque enregistrement que renvoie un fichier de requête, sous la forme de la boucle `for-each` :

````markdown
```workflow
db-for-each "Long Books.md"
  db-update "Library" "{{record:id}}" loanNote="long : {{record:pages}} pages"
end
```
````

| Espace réservé | Valeur à chaque répétition |
| --- | --- |
| `{{record:champ}}` | la valeur du champ dans l'enregistrement courant, par exemple `{{record:pages}}` |
| `{{record:id}}` | l'identifiant de l'enregistrement |
| `{{record:table}}` | la table où il se trouve |
| `{{record:file}}` | le fichier où il se trouve : en forme en fichier de fiches sa fiche, sinon le fichier de table |

- **La requête doit renvoyer des enregistrements :** une requête `TABLE RECORDS`, non groupée. Sinon, la vérification signale que la requête ne renvoie aucun enregistrement.
- **Liste fixe :** la liste est fixée à l'entrée dans la boucle et traitée dans l'ordre de la requête ; chaque enregistrement exactement une fois. Les enregistrements que l'exécution crée dans la boucle ne s'y ajoutent pas.
- **Lu à neuf :** un enregistrement est lu au début de sa répétition et de nouveau avant chaque étape suivante qui nomme l'un de ses champs ; une étape voit ainsi ce qu'une étape antérieure de la même répétition a écrit. Si l'enregistrement a disparu entre-temps, l'exécution s'arrête à cette ligne avec « introuvable ».
- **Limites :** au plus **500 enregistrements** ; s'il y en a davantage, l'étape échoue avant la première répétition, et aucun enregistrement n'est traité. Un ensemble vide ne donne aucune répétition et n'est pas un échec. Pas de boucle dans une boucle, de quelque type que ce soit ; une condition dans la boucle est permise.
- `{{record:…}}` hors d'une boucle sur des enregistrements constitue une anomalie. Si une étape échoue dans la boucle, l'exécution s'arrête ; les enregistrements déjà traités le restent.

### Valeur de champ comme espace réservé

`{{db:Library:Solaris:pages}}` lit le champ `pages` de l'enregistrement « Solaris » de la table « Library », par exemple dans `notify "Pages : {{db:Library:Solaris:pages}}"`.

- Les trois indications sont la table, l'enregistrement et le champ ; l'enregistrement se trouve comme plus haut, par son identifiant ou par sa forme d'affichage.
- **La lecture a lieu au moment de l'étape**, pas avant l'exécution ; une valeur qu'une étape antérieure de la même exécution a écrite vaut donc.
- **Un échec plutôt qu'une valeur vide :** si l'enregistrement est introuvable ou ambigu, s'il ne porte plus le nom indiqué après une modification de la table, ou si la table ne connaît pas le champ, l'étape échoue avec un motif. Une valeur de champ vide d'un enregistrement trouvé donne un texte vide.
- La vérification signale à l'avance un espace réservé sans exactement trois indications, une table inconnue et un champ inconnu ; elle ne cherche pas l'enregistrement, car il ne vaut qu'au moment de l'étape.

### Ouvrir des formulaires et contrôler la cohérence

- **`db-open "Library" "Solaris"`** montre l'enregistrement dans le formulaire par défaut de sa table. **`db-open "Library"`** sans enregistrement commence un nouvel enregistrement comme « Nouvel enregistrement » et exige l'autorisation de créer dans la table ; si elle manque, l'étape échoue en nommant le rôle et la table. Une table en forme en fichier de fiches n'a pas ce nouvel enregistrement, et l'étape échoue avec un motif ; une nouvelle fiche se crée avec « Nouvelle fiche » dans la vue d'ensemble de la base de données ou avec `db-create`.
- Si le formulaire contient des modifications non enregistrées, il demande avant de changer, et l'étape attend la réponse sans limite de temps. « Abandonner » ouvre la cible, et l'exécution continue. « Continuer la modification » laisse les modifications inchangées et termine l'exécution à cette ligne avec un motif ; l'exécution se termine de même si la question est fermée sans réponse, par exemple avec l'onglet du formulaire.
- **`db-open-list "Loans List.md"`** ouvre un fichier de requête comme `open` ; un [formulaire de liste](database.md) y montre sa grille. Si le fichier n'est pas un fichier de requête, la vérification signale « Pas un fichier de requête ».
- **`db-check`** contrôle toutes les tables, **`db-check "Library"`** une seule, avec le même contrôle que « Contrôler la cohérence » dans la vue d'ensemble de la base de données. Le résultat apparaît comme avec `notify`, par exemple « Cohérence : 3 constats dans ‹ Library › » ou « Cohérence : aucun constat » ; sans table nommée, il nomme les tables avec des constats. **Un constat n'arrête pas l'exécution** ; qui ne veut pas continuer après lui place `db-check` à la fin. Si le contrôle lui-même échoue, c'est un échec de l'étape. Le détail des constats s'affiche avec « Contrôler la cohérence » dans la vue d'ensemble de la base de données. `db-check` n'écrit rien.

### Sans personne présente, interruption et trace

**Un workflow écrit dans la base de données avec vos autorisations ; selon une planification et lors d'événements, il crée et modifie, mais ne supprime jamais.**

| Commande | à la main | planifié et lors d'événements |
| --- | --- | --- |
| `db-create`, `db-update` | oui | oui |
| `db-delete` | oui, après la confirmation | anomalie « Manuel uniquement » |
| `db-query`, `db-for-each`, `{{db:…}}` | oui | oui |
| `db-open` | oui | anomalie « Manuel uniquement » |
| `db-open-list`, `db-check` | oui | oui |

- **Si un workflow s'interrompt, les enregistrements qu'il a déjà écrits restent.** Chaque commande de base de données qui écrit des enregistrements est une sauvegarde à part, qui agit entièrement ou pas du tout ; il n'y a pas d'annulation de l'exécution.
- **Trace dans le journal :** sur la page « Exécutions des workflows », le journal nomme pour chaque étape de base de données la table, l'enregistrement et l'identifiant d'opération, par exemple « Ligne 2 : db-update – table Library, enregistrement r-00007, opération 12 ». Les [justificatifs de modification](database.md) de cette étape portent le même identifiant d'opération.
- **Pas d'événements :** ce qu'un workflow écrit dans la base de données ne déclenche aucun événement, ni sur le fichier de table ni sur une fiche.

### Commandes de texte et fichiers de la base de données

**Un workflow ne modifie rien dans les fichiers d'une base de données en contournant ses règles : il modifie les enregistrements avec les commandes de base de données et ne modifie jamais la structure d'une table ; le texte libre reste ouvert aux commandes de texte.** Les commandes de texte sont les commandes de contenu et d'en-tête (`append`, `insert`, `replace`, `set-property`, `remove-property`), les commandes d'étiquettes `add-tag` et `remove-tag` et `db-query … into` avec `under`. Les règles de cette section s'appliquent tant que l'extension « Base de données » est activée ; seul le paragraphe sur les documents divisés s'applique toujours.

| Ce qu'une commande de texte modifierait | Ce que fait le workflow | À la place |
| --- | --- | --- |
| les enregistrements d'un fichier de table : modifier, ajouter ou retirer une ligne du bloc d'enregistrements | s'arrête | `db-create`, `db-update`, `db-delete` |
| définir, modifier ou retirer un champ de la table dans l'en-tête d'une fiche | s'arrête | `db-update` |
| modifier ou retirer l'identifiant `db-record` d'une fiche | s'arrête | `db-create` et `db-delete` |
| faire d'un fichier du dossier d'une table en fichier de fiches une fiche avec `set-property … db-record` | s'arrête | `db-create` |
| la structure d'une table, la fiche d'identité de la base de données, ou faire d'un fichier une table avec `set-property … db-table` | s'arrête toujours | à la main dans l'application |
| le texte libre d'un fichier de table ou d'une fiche, les propriétés qui ne sont pas un champ de la table et les étiquettes | les modifie | — |

Si la structure de la table en fichier de fiches ne peut pas être lue, chaque indication de l'en-tête de ses fiches compte par précaution comme un champ, et toute modification de l'en-tête s'arrête, y compris pour les étiquettes et les propriétés ordinaires, tandis que le texte libre qui suit reste modifiable, jusqu'à ce que vous ayez remis en ordre la structure de la table.

````markdown
```workflow
# Un champ de la fiche : db-update au lieu de set-property
db-update "Authors" "Umberto Eco" born="1932-01-06"
# Un enregistrement de la table : db-update au lieu de replace
db-update "Library" "Solaris" loanNote="prêté"
# Le texte libre de la fiche reste ouvert aux commandes de texte
append "Authors/Umberto Eco.md" from-section "Note"
```
````

- **Mesuré au résultat :** l'application compare le fichier avant et après l'étape. Un `append` sur un fichier de table place son texte après le bloc d'enregistrements fermé et s'exécute ; si le fichier se termine dans un bloc que personne n'a fermé, le texte arrive dans les enregistrements et l'étape s'arrête. Les champs sont reconnus sans tenir compte des majuscules et des minuscules. Si la table a un champ `tags`, `add-tag` et `remove-tag` s'arrêtent aussi sur l'une de ses fiches.
- **`complete-task`** coche des tâches dans le texte libre d'un fichier de table ou d'une fiche ; une ligne du bloc d'enregistrements n'est pas une tâche et n'est pas trouvée.
- **Un arrêt ne modifie rien :** ni le fichier ni un document ouvert ne changent. Le motif nomme la table ou le champ et la commande qui mène au but ; il apparaît comme toute interruption dans la barre d'état et sur la page « Exécutions des workflows », selon une planification et lors d'événements en outre comme notification du système d'exploitation. Sans personne présente, les mêmes règles s'appliquent.
- **Documents ouverts :** si le fichier est ouvert et non enregistré dans une fenêtre, la règle s'applique à l'état dans l'éditeur. Si un document ouvert, quel qu'il soit, est encore modifié dans l'éditeur pendant l'étape, l'étape ne modifie rien et l'exécution s'arrête avec ce motif ; un nouveau lancement travaille avec le nouvel état.

**Commandes de fichier sur les fiches.** Une fiche est supprimée, copiée et déposée comme la base de données le permet :

| Cas | Ce que fait le workflow | À la place |
| --- | --- | --- |
| `delete` d'une fiche | supprime par la base de données comme la suppression dans le panneau de zone, avec protection contre la suppression et justificatif ; si la base de données refuse, la fiche reste et l'exécution s'arrête avec son motif | — |
| `copy` d'une fiche dans le dossier de sa table | crée une nouvelle fiche par la base de données comme la copie dans le panneau de zone : le nom de la cible comme clé, un nouvel identifiant, un justificatif de création ; si la base de données refuse, aucune copie n'est créée | — |
| `copy` d'une fiche dans un dossier sans table en fichier de fiches | copie le fichier ; aucun enregistrement n'y naît | — |
| `move` d'une fiche hors du dossier de sa table | s'arrête | `db-delete` et `db-create` |
| `rename` d'une fiche vers un nom sans extension Markdown (`.md`, `.markdown`, `.mdown`, `.mkd`) | s'arrête | `db-delete` |
| amener un fichier portant un identifiant d'enregistrement comme fichier Markdown dans le dossier d'une table en fichier de fiches : avec `create`, `copy` ou `move` vers ce dossier, ou avec `rename` vers une extension Markdown | s'arrête | `db-create` |
| `rename` d'une fiche dans le dossier de sa table, le nouveau nom a une extension Markdown | renomme le fichier comme à la main ; la clé et l'identifiant restent | — |
| `move` et `rename` d'un dossier entier sous la racine avec une table en fichier de fiches | comme à la main : la table et les fiches se déplacent ensemble | — |
| `move`, `rename` et `delete` d'un fichier de table ou de la fiche d'identité, `delete` d'un dossier qui en contient un | comme à la main, uniquement avec l'autorisation `define` : sur la table, pour la fiche d'identité sur toutes les tables de la base de données ; sans elle, l'exécution s'arrête avant tout changement, et un dossier reste entier | — |
| `create` et `copy` qui créent un fichier de table ou une fiche d'identité | uniquement avec l'autorisation `define`, comme au premier enregistrement d'une définition : sur la nouvelle table, pour la fiche d'identité sur toutes les tables de la base de données ; si elle manque ou ne peut pas être déterminée, l'exécution s'arrête, et ni fichier ni dossier n'est créé. Si `copy` copie la fiche d'identité dans la même base de données, celle-ci a ensuite deux fiches d'identité, et toutes les voies d'écriture la refusent jusqu'à ce que l'une d'elles soit supprimée | — |
| les autres commandes de fichier sur les fichiers de table et sur la fiche d'identité | comme à la main | — |

`delete` et `copy` d'une fiche écrivent avec vos autorisations, comme les commandes de base de données. `delete` reste ici aussi « Manuel uniquement », avec l'unique confirmation avant la première étape. Les fichiers de résultat de `db-query … into` sans `under` suivent `create`.

**Documents divisés.** Les commandes de texte travaillent dans un [document divisé](document-parts.md) sur le document entier, même avec la base de données désactivée : `append` ajoute à la fin de la dernière partie, `insert` et `replace` trouvent leur endroit dans chaque partie, et un chemin qui nomme une partie suivante désigne le document entier. `complete-task` trouve la tâche dans chaque partie et la coche à cet endroit. Une source `from-file` est elle aussi lue en entier, et une source `from-section` trouve sa section même dans une partie ultérieure d'un fichier de workflow divisé. Si une partie manque, l'étape ne modifie rien et l'exécution s'arrête. Si un workflow fait passer un document ordinaire pour la première fois au-dessus du seuil de division, il continue à l'écrire non divisé, sans question et sans s'arrêter ; il est divisé au prochain enregistrement à la main, avec la question habituelle. Un fichier de table, il le divise comme l'enregistrement à la main. Si un document volumineux reste entier parce qu'il ne contient aucun titre des deux premiers niveaux permettant de le diviser, ou parce que, pour un fichier de table, une partie aurait remplacé un autre fichier du dossier, la barre d'état nomme le document et le motif ; le même motif figure dans le journal de l'exécution sur la page « Exécutions des workflows ».

**Fichiers de requête et de workflow divisés.** Le fichier de requête de `db-query` et `db-for-each` est lu en entier, même si son bloc de requête se trouve dans une partie ultérieure. Un fichier de workflow divisé peut être armé et s'exécute selon une planification et lors d'événements comme un fichier non divisé. S'il manque une partie, il ne peut pas être armé, et le message nomme la partie manquante.

**Remarque précoce :** si une commande de texte nomme sa cible sans espace réservé et que la cible est un fichier de table ou une fiche, l'affichage de vérification au-dessus du bloc montre une remarque sur la ligne, avec la table et les commandes de base de données. Une remarque n'est pas une anomalie : elle ne colore pas l'affichage en rouge et n'empêche ni le lancement ni l'armement. Si la cible contient un espace réservé, seule l'exécution reconnaît le fichier.

**Workflows existants :** l'application ne réécrit aucun workflow. Un workflow qui veut modifier des enregistrements, des champs d'une fiche ou la structure d'une table avec une commande de texte ou de fichier s'arrête à cette ligne avec le motif, aussi selon une planification et lors d'événements ; remplacez la ligne par la commande que nomme le motif.

## Planification et armement

Un workflow avec `trigger: schedule` et une ligne `schedule` s'exécute de lui-même aux échéances de sa planification dès qu'il est **armé** :

```yaml
---
workflow: true
name: Note du jour
trigger: schedule
schedule: every weekday at 08:00
missed: skip
---
```

### La ligne de planification

La planification est une ligne en mots anglais, sur le modèle des [tâches récurrentes](tasks.md) :

| Forme | Signification | Exemple |
| --- | --- | --- |
| `every N minutes` | toutes les N minutes | `every 30 minutes` |
| `every N hours` | toutes les N heures | `every 2 hours` |
| `every day at HH:MM`, `every N days at HH:MM` | chaque jour ou tous les N jours à l'heure | `every day at 08:00` |
| `every weekday at HH:MM` | du lundi au vendredi à l'heure | `every weekday at 07:30` |
| `every <jours> at HH:MM` | les jours de la semaine indiqués | `every monday, thursday at 18:00` |
| `every N weeks on <jours> at HH:MM` | toutes les N semaines les jours indiqués | `every 2 weeks on monday at 08:00` |
| `every N months on the <jour> at HH:MM` | tous les N mois le jour indiqué | `every month on the 1st at 09:00` |
| `every month on the last at HH:MM` | le dernier jour du mois | `every month on the last at 17:00` |

- **Heure :** `at HH:MM` est obligatoire pour les jours, les jours ouvrés, les semaines et les mois, et interdit pour les minutes et les heures ; l'heure a exactement la forme `08:00`.
- **Écriture :** sans nombre, `1` s'applique (`every day`, `every week`, `every month`) ; singulier et pluriel valent de même. Les jours de la semaine s'écrivent en anglais (`monday` à `sunday`), séparés par une virgule ou `and`. Le jour du mois s'écrit `1st`, `2nd`, `3rd`, `15th` ou comme simple nombre. La casse ne compte pas.
- **Décompte :** un intervalle comme `every 30 minutes` ou `every 2 weeks` se compte à partir de la fin de la dernière exécution, avant la première exécution à partir de l'armement, et non sur une grille fixe de l'horloge.
- Un fichier porte exactement une ligne `schedule`. Une erreur dans celle-ci est une anomalie avec sa ligne dans l'en-tête, par exemple « Planification … illisible » ou « 'at' manquant ».

### Interprétation

- **Heure locale :** l'heure est celle de l'ordinateur, comme pour les rappels et les alarmes. `08:00` reste `08:00` au passage à l'heure d'été ou d'hiver ; si une heure n'existe pas quand l'horloge avance, par exemple `02:30`, le workflow s'exécute à la minute existante suivante.
- **Semaine :** la semaine commence le lundi.
- **Fin de mois :** `last` est le dernier jour du mois. Un jour qu'un mois n'a pas, par exemple `31st` en avril, est sauté ce mois-là ; qui veut dire la fin du mois écrit `last`.

### Quand un workflow s'exécute selon la planification

**Un workflow planifié s'exécute tant que l'application et sa zone sont ouvertes.** Il n'y a pas de service en arrière-plan, et l'application ne se lance pas d'elle-même. Elle vérifie toutes les 30 secondes si un workflow est dû ; une exécution commence donc jusqu'à une demi-minute après son échéance.

- Un workflow dû s'exécute dans exactement une fenêtre de sa zone, même si la zone est ouverte dans plusieurs fenêtres. Si un autre workflow est en cours, celui qui est dû attend qu'une fenêtre de la zone soit libre.
- Après chaque exécution, l'application calcule l'échéance suivante ; la page **Exécutions des workflows** l'affiche dans la colonne **Prochaine exécution**.
- Une exécution planifiée se déroule sans personne présente et ne pose pas de questions. Les espaces réservés de saisie et de choix, `confirm` et `delete` constituent donc l'anomalie **« Manuel uniquement »** dans un workflow avec `trigger: schedule` : il ne peut pas être armé, mais peut toujours être lancé à la main, et les dialogues apparaissent alors comme d'habitude. Si seul un modèle utilisé ou un workflow appelé demande une saisie, l'exécution planifiée s'interrompt avant la première étape avec cette anomalie.

### Exécutions manquées

Une échéance est manquée si elle est tombée alors que l'application ou la zone était fermée ou que l'ordinateur était en veille. Ce qui se passe alors est fixé par le champ `missed` :

- **`run-once`** (par défaut) : le workflow est rattrapé **une fois** à l'ouverture de la zone, même si plusieurs échéances ont été manquées. La barre d'état signale « Workflow ‹Nom› rattrapé », et la page **Exécutions des workflows** affiche « (rattrapé) » après la dernière exécution.
- **`skip`** : l'échéance manquée expire, et le workflow attend la suivante. La page affiche « expiré : » avec l'échéance expirée.

### Armer

Un workflow avec `trigger: schedule` ou `trigger: event` n'est **pas armé** après sa création, sa copie ou sa réception ; il ne s'exécute de lui-même qu'une fois que l'utilisateur l'a armé. L'état armé se trouve dans l'état d'exécution du fichier compagnon et ne suit pas lors d'une copie. L'armement se fait à trois endroits, qui n'apparaissent tous qu'avec `trigger: schedule` et `trigger: event` :

- **page « Exécutions des workflows »** : la case de la colonne **Armé**,
- **au-dessus du bloc** : le bouton « Armé » à côté de « Lancer », enfoncé « ✓ Armé »,
- **panneau de zone** : dans le menu contextuel du fichier de workflow, « Armer » ou « Désarmer ».

L'armement vérifie le workflow comme avant une exécution. En cas d'anomalie, il est refusé, et la barre d'état affiche « Non armé : » avec motif et ligne ; sinon, elle signale « Workflow ‹Nom› armé, prochaine exécution » avec l'échéance. Le désarmement est possible à tout moment, même en cas d'anomalie.

**Définition modifiée :** si, après l'armement, le bloc `workflow`, l'une des lignes `trigger`, `schedule`, `missed` et `event` ou un bloc de script qu'exécute une étape de script change, même sans enregistrement dans l'éditeur, le workflow compte comme « non armé : définition modifiée » et ne s'exécute plus de lui-même tant qu'il n'est pas armé de nouveau. Modifier le nom et la description reste sans effet. Ainsi, un contenu modifié que personne n'a approuvé ne s'exécute jamais sans personne présente.

### L'élément « Workflows » de la barre d'état

Tant qu'au moins un workflow de la zone est armé, l'élément **Workflows** se trouve dans la partie droite de la barre d'état. Il montre la dernière exécution planifiée ou déclenchée par un événement avec le signe du résultat, le nom et l'heure, par exemple « ✓ Note du jour 08:00 » ; une exécution d'un jour antérieur porte en plus le jour et le mois. Les signes sont `✓` pour réussi, `✗` pour interrompu, `■` pour arrêté et `–` pour une saisie annulée ; une interruption apparaît dans la couleur du message d'erreur. Sans une telle exécution jusqu'ici, il affiche « Workflows ». L'infobulle indique date, heure et résultat, un clic ouvre la page **Exécutions des workflows**. Dans une barre d'état étroite, l'élément se replie avec les autres éléments.

## Événements

Un workflow avec `trigger: event` et une ligne `event` s'exécute de lui-même quand son **événement** se produit dans la zone, dès qu'il est armé. On obtient ainsi par exemple une **règle de dossier** : chaque note qui arrive dans le dossier « Entrée » reçoit une étiquette, qu'elle ait été créée dans l'application, déposée avec le gestionnaire de fichiers ou apportée par une synchronisation.

````markdown
---
workflow: true
name: Étiqueter l'entrée
trigger: event
event: file-created in "Entrée" matching "*.md"
---

```workflow
add-tag "{{file}}" "entrée"
notify "Nouveau dans l'entrée : {{file}}"
```
````

### La ligne d'événement

La ligne a la forme `event: <événement> [in "<dossier ou fichier>"] [matching "<motif>"]` :

| Événement | se produit quand … | `{{file}}` est … | Exemple |
| --- | --- | --- | --- |
| `file-created` | un fichier est créé dans la zone, aussi de l'extérieur | le nouveau fichier | `event: file-created in "Entrée"` |
| `file-changed` | un fichier est modifié, aussi de l'extérieur ; l'enregistrement dans l'application compris | le fichier modifié | `event: file-changed in "Projets" matching "*.md"` |
| `file-moved` | un fichier est renommé ou déplacé dans l'application | le nouveau chemin ; l'ancien est `{{from}}` | `event: file-moved in "Archive"` |
| `task-done` | une tâche passe à l'état terminé | le fichier de la tâche ; son texte est `{{task}}` | `event: task-done in "Plan de la semaine.md"` |
| `area-opened` | la zone est ouverte et lue | (aucun fichier) | `event: area-opened` |
| `reminder-due` | un rappel de la zone arrive à échéance | le fichier du rappel | `event: reminder-due` |

- **`in`** restreint à un dossier avec ses sous-dossiers ou à un seul fichier, relatif à la racine de la zone ; un dossier `Entrée` ne désigne jamais un dossier dont le nom commence seulement par ce nom, comme `Entrées anciennes`. **`matching`** restreint à un motif du nom de fichier, avec `*` et `?`, sans dossier. Les deux sont facultatifs ; `in` précède `matching`, les valeurs figurent entre guillemets droits, et la casse ne compte pas. Avec `file-moved`, le nouvel emplacement s'applique.
- Avec `area-opened` et `reminder-due`, `in` et `matching` ne sont pas autorisés.
- **Exactement une ligne `event` par fichier.** Qui veut répondre à plusieurs événements écrit par événement un petit workflow qui en appelle un commun avec `workflow "Nom"`.
- **Déplacer :** un déplacement dans le gestionnaire de fichiers apparaît comme `file-created` au nouvel emplacement ; seule l'application connaît `file-moved`, car elle seule sait d'où vient un fichier.
- **Tâche terminée** signifie : une ligne de tâche passe à un statut du type « terminé », que ce soit par un clic sur la case, dans la [requête de tâches](tasks.md), par un `x` tapé ou par une modification de l'extérieur. Un clic ou un `x` tapé déclenche peu après, même avant l'enregistrement ; l'enregistrement qui suit ne déclenche pas une seconde fois. Une tâche annulée n'est pas terminée. `{{task}}` est le texte de la tâche sans case, dates ni priorité.

### Ce qu'une exécution lors d'un événement peut faire

- Une exécution déclenchée par un événement s'exécute **sans personne présente**, comme une exécution planifiée : les espaces réservés de saisie et de choix, `confirm`, `delete`, `db-delete` et `db-open` constituent l'anomalie « Manuel uniquement ». **Lors d'événements, rien n'est jamais supprimé.**
- `{{file}}`, `{{from}}` et `{{task}}` portent les valeurs de l'événement (tableau ci-dessus). La vérification signale un espace réservé que l'événement ne fournit pas : `{{file}}` avec `area-opened`, `{{from}}` sauf avec `file-moved`, `{{task}}` sauf avec `task-done`.

### Quand les événements agissent

**Les événements agissent tant que l'application et la zone sont ouvertes dans une fenêtre, et ils ne sont pas rattrapés.** Ce qui s'est passé pendant que la zone était fermée ne déclenche rien à l'ouverture ; qui veut ranger à l'ouverture écrit un workflow avec `area-opened` et `for-each`.

- **Anti-rebond :** les signalements d'un même fichier dans un intervalle de **2 secondes** donnent un seul événement ; un enregistrement qui produit plusieurs signalements ne lance ainsi un workflow qu'une fois. Un fichier écrit en continu déclenche au plus tard après 10 secondes.
- **Ce qui ne déclenche jamais :** les fichiers compagnons (`.mdd`, `.mddl`), le dossier de verrous ainsi que les fichiers et dossiers dont le nom commence par un point.
- **Ordre :** si un événement correspond à plusieurs workflows armés, chacun s'exécute une fois, l'un après l'autre dans l'ordre de leurs chemins. Par zone, les exécutions déclenchées par des événements se suivent une à une, dans l'ordre des événements et dans exactement une fenêtre ; si un workflow s'y exécute, l'événement attend. À la fermeture de la zone, les événements en attente expirent.
- `area-opened` se produit une fois par ouverture, y compris pour une zone que l'application rouvre au démarrage. `reminder-due` se produit quand le rappel arrive à échéance à son heure ; les rappels remis après coup à l'ouverture de la zone ne déclenchent rien.

### Pas de chaînes

**Un workflow réagit à ce que vous ou d'autres programmes faites, jamais à ce que fait un workflow.** Ce qu'une exécution crée, modifie, déplace ou coche, y compris un enregistrement qu'elle écrit dans la base de données, ne déclenche aucun événement ; un workflow qui, lors d'un nouveau fichier dans « Entrée », crée lui-même un fichier dans « Entrée » ne tourne donc pas en rond. Qui veut un enchaînement appelle explicitement le second workflow avec `workflow "Nom"`. Si une étape écrit dans un document ouvert et non enregistré, seul votre enregistrement est une modification du fichier et déclenche `file-changed` ; une tâche qu'une telle étape coche dans le document déclenche `task-done`.

**Frein d'urgence :** si le même workflow s'exécute par des événements plus de **20 fois en 5 minutes**, par exemple parce qu'un autre programme répond à ses modifications, la 21e exécution ne démarre plus. Le workflow est désarmé, les événements en attente pour lui expirent, et la barre d'état signale « Workflow ‹Nom› désarmé : plus de 20 exécutions déclenchées par des événements en 5 minutes », sans fenêtre au premier plan également comme notification du système d'exploitation. La page **Exécutions des workflows** affiche « non armé : frein d'urgence » sous la case et le motif dans la colonne **Résultat**. Après un nouvel armement, le frein recommence à compter.

### Armement et affichage

Un workflow avec `trigger: event` s'arme aux trois mêmes endroits qu'un workflow planifié (section « Armer ») ; la ligne `event` fait partie de la définition. Après l'armement, la barre d'état signale par exemple « Workflow ‹Nom› armé, s'exécute à la création d'un fichier dans ‹Entrée› ». Sur la page **Exécutions des workflows**, la colonne **Prochaine exécution** montre l'événement en mots, par exemple « à la création d'un fichier dans ‹Entrée› », et la colonne **Dernière exécution** l'origine, par exemple « événement : nouveau fichier ‹Entrée/Scan.md› ». `notify` et une interruption partent aussi comme notification du système d'exploitation, comme pour la planification, et l'élément **Workflows** de la barre d'état montre aussi la dernière exécution déclenchée par un événement.

## Dossier de workflows et menu

Comme pour les modèles, il existe un **dossier de workflows**, défini à deux niveaux sous « Fichier → Paramètres… » :

- **Pour toute l'application** dans la section **Extensions (internes) → Workflows**.
- **Par zone** dans la section **Zone actuelle → Workflows** avec l'interrupteur « Utiliser la configuration de zone » et le bouton « Parcourir… ». Le dossier est enregistré relativement à la racine de la zone dans le fichier de zone et **remplace** entièrement celui de l'application.

Le dossier de workflows de l'application voyage avec le fichier de configuration, comme type de données « Dossier de workflows » de la page [Exporter et importer les paramètres](setup-exchange.md), et agit dès l'import. Le dossier par zone figure dans le fichier de zone et voyage avec la zone.

Le sous-menu **Fichier → Workflows** se trouve juste après le sous-menu **Zone**. Il montre les fichiers du dossier qui portent la marque, par ordre alphabétique de nom à chaque niveau ; les sous-dossiers apparaissent comme sous-menus, les fichiers sans marque sont omis. Après les siens suivent, chacun derrière un séparateur, les workflows des zones liées avec consentement (section ci-dessous). Après un autre séparateur suivent :

- **Afficher les exécutions des workflows** — ouvre la page **Exécutions des workflows**.
- **Nouveau workflow…** — demande le nom, crée dans le dossier de workflows un fichier avec en-tête, ligne de description et un bloc `workflow` vide de deux lignes de commentaire, et l'ouvre. Sans dossier défini, il demande d'abord le dossier et le retient, dans les paramètres de la zone si une zone est ouverte. Il n'écrase jamais un fichier existant. L'entrée figure aussi dans la palette de commandes.
- **Définir le dossier de workflows…** — ouvre les paramètres à la section **Workflows**.

Sans dossier défini, le sous-menu affiche « Aucun dossier de workflows défini », pour un dossier vide « Aucun workflow dans le dossier de workflows », pour un dossier inaccessible « Dossier de workflows introuvable ». Le sous-menu et les commandes suivent chaque modification dans le dossier.

## Workflows des zones liées

Comme les modèles, les workflows d'une [zone liée](linking.md) peuvent être proposés à côté des siens. Pour cela, chaque lien sous **Paramètres → Zone actuelle → Liens entre zones** porte la case **Workflows** à côté de « Modèles » ; elle est d'abord désactivée et indépendante de celle des modèles. Si l'extension « Workflows » est désactivée, la case est masquée ; le choix enregistré est conservé et s'applique de nouveau dès que l'extension est réactivée.

- **Où ils apparaissent :** les workflows du dossier de workflows que la zone liée a défini pour elle-même apparaissent dans le sous-menu **Fichier → Workflows** après les siens, dans la palette de commandes et sur la page **Exécutions des workflows**, chacun sous la forme « Nom (@préfixe) » avec le préfixe du lien. Les nouveaux workflows de la source apparaissent sans redémarrage.
- **Où ils agissent :** un tel workflow s'exécute dans **sa propre** zone. Tous les chemins valent dans la racine de sa propre zone ; de la zone liée, seul le fichier de workflow lui-même est lu, y compris ses sections pour `from-section`. Un appel `workflow "Nom"` cherche dans sa propre zone.
- **Seulement à la main :** un workflow d'une zone liée ne peut pas être armé. L'application n'écrit aucun état d'exécution dans la zone étrangère ; la page affiche à sa place « de la zone ‹préfixe› », et la barre d'état signale une exécution réussie par « Workflow ‹Nom› de la zone ‹préfixe› exécuté avec succès ».
- **Sans accès :** si la zone liée, son fichier de zone ou son dossier de workflows est illisible, ses workflows sont omis sans message. Avec les liens entre zones désactivés, aucun workflow étranger n'apparaît.

## État d'exécution et la page « Exécutions des workflows »

Après chaque exécution, l'application consigne dans le **fichier compagnon** du workflow (`.mdd`, section `workflow`) l'instant, le résultat, le cas échéant la ligne interrompue, le nombre d'exécutions, l'origine de l'exécution et le journal de la dernière exécution, pour un workflow planifié ou déclenché par un événement en outre l'état armé, pour la planification l'échéance suivante et pour une exécution déclenchée par un événement l'événement déclencheur avec son fichier ; le texte du fichier de workflow reste intact. L'état d'exécution suit le fichier quand il est renommé ou déplacé, pas quand il est copié.

La page **Exécutions des workflows** s'ouvre par « Affichage → Afficher les exécutions des workflows », par « Fichier → Workflows → Afficher les exécutions des workflows », par la palette de commandes et par un clic sur l'élément **Workflows** de la barre d'état. Elle liste **tous les workflows de la zone**, y compris ceux hors du dossier de workflows, puis les workflows des zones liées avec consentement, avec ces colonnes et un bouton « Lancer » par ligne :

| Colonne | Contenu |
| --- | --- |
| **Workflow**, **Emplacement** | nom avec la description en infobulle, dossier du fichier |
| **Armé** | case pour armer, seulement avec `trigger: schedule` et `trigger: event` ; en cas de définition modifiée, en plus « non armé : définition modifiée », après une intervention du frein d'urgence « non armé : frein d'urgence » |
| **Prochaine exécution** | échéance de la prochaine exécution planifiée, pour un workflow avec événement l'événement en mots, dans les deux cas tant que le workflow est armé |
| **Dernière exécution** | instant de la dernière exécution, avec « (rattrapé) » pour une exécution rattrapée, avec l'événement et le fichier pour une exécution déclenchée par un événement, en dessous le cas échéant « expiré : » avec l'échéance ; en plus le bouton « Journal (N) » |
| **Résultat** | résultat de la dernière exécution, tableau ci-dessous |
| **Exécutions** | nombre d'exécutions |

Un workflow qui n'a jamais tourné figure avec « jamais exécuté ».

| Résultat | Signification |
| --- | --- |
| réussi | toutes les étapes se sont exécutées |
| interrompu à la ligne N : motif | une anomalie ou un échec a mis fin à l'exécution |
| arrêté à la ligne N | la commande `stop` ou un « Non » à `confirm` a mis fin à l'exécution |
| Saisie annulée, aucune étape exécutée | un dialogue ou la confirmation des cibles à supprimer a été annulé |

Après une exécution dans cette fenêtre, la page montre le même motif que la barre d'état. Le fichier compagnon ne retient que la ligne et le type de motif ; après un redémarrage et pour une exécution depuis une autre fenêtre, des détails comme un nom de fichier apparaissent donc sous la forme « … ». La page se met à jour après chaque exécution et chaque armement ; le bouton « Actualiser » la relit.

### Ce qu'une exécution a fait

Le bouton « Journal (N) » déplie sous la ligne le **journal** de la dernière exécution : chaque fichier et chaque dossier qu'elle a créé, modifié, déplacé, copié ou supprimé, sous la forme « Ligne N : commande – chemin », le chemin relatif à la racine de la zone ; une étape de base de données apparaît sous la forme « Ligne N : commande – table, enregistrement, opération » (section « Commandes de base de données »). Si l'exécution n'a rien touché, il affiche « Aucun fichier touché » ; avec un très grand nombre de fichiers touchés, le journal est tronqué et le signale.

Il n'y a pas d'annulation d'une exécution entière. On annule de façon ciblée, avec les moyens qui existent de toute façon : les modifications de contenu par l'[historique du document](history.md) du fichier touché, les éléments supprimés depuis la corbeille, les éléments créés, déplacés et copiés dans le panneau de zone.

## Aide dans l'éditeur

- **Mise en évidence :** dans les lignes de commande, le mot-clé apparaît en gras, le texte entre guillemets en couleur et les espaces réservés en italique, dans l'éditeur comme dans le rendu. Les mots de bloc des conditions et des boucles, `else` et `end` sont en outre soulignés en pointillé dans l'éditeur.
- **Affichage de vérification :** le mode direct, la vue rendue et la vue partagée affichent au-dessus du bloc le résultat de la vérification : en vert « prêt » ou en rouge « Ligne N : motif », avec « (+N autres) » en cas de plusieurs anomalies. Les messages sur plusieurs blocs et sur un déclencheur pas encore pris en charge y figurent aussi, de même que les anomalies de la planification avec leur ligne dans l'en-tête. Une **remarque**, par exemple sur une cible qui est un fichier de table ou une fiche, suit les anomalies sous la forme « Remarque sur la ligne N : … » ; sans anomalie, l'affichage reste vert avec « prêt ; Remarque sur la ligne N : … ». Une remarque n'empêche ni le lancement ni l'armement. L'affichage suit le texte peu après chaque modification et montre la même anomalie que celle signalée au lancement. Si la base de données n'est pas encore prête à l'ouverture, l'affichage est recalculé dès qu'elle l'est, sans modification du document. À l'impression, dans un export et pour un fichier intégré, la ligne d'en-tête n'apparaît pas.
- **Bouton « Armé » :** avec `trigger: schedule` et `trigger: event`, la ligne d'en-tête porte à côté de « Lancer » le bouton d'armement (section « Planification et armement »).

La mise en évidence et l'affichage ne modifient pas le texte du fichier.

## Limites

- **Seulement dans la zone :** aucune commande ne lit ni n'écrit hors de la racine de la zone dans laquelle le workflow a été lancé, pas même par un espace réservé ; cela vaut aussi pour un workflow d'une zone liée.
- **Pas de réseau, pas de programmes externes.** Les fichiers ne sont supprimés que par `delete`, les enregistrements que par `db-delete`, tous deux uniquement lors d'un lancement à la main et après une confirmation ; les fichiers vont dans la corbeille.
- **Pas d'exécution sans zone ouverte :** un workflow planifié ne s'exécute que tant que l'application et sa zone sont ouvertes ; il rattrape les échéances manquées selon les règles de `missed`. Les événements n'agissent de même que zone ouverte et ne sont pas rattrapés.
- **Pas de chaînes :** un workflow réagit à ce que vous ou d'autres programmes faites, jamais à ce que fait un workflow. Qui veut un enchaînement appelle le workflow suivant avec `workflow "Nom"` ; contre une boucle passant par d'autres programmes, le frein d'urgence arrête un workflow après plus de 20 exécutions par des événements en 5 minutes (section « Événements »).
- **Limites des blocs :** au plus trois niveaux d'imbrication, pas de boucle dans une boucle et au plus 500 fichiers ou enregistrements par boucle.
- **Base de données :** un workflow écrit dans la base de données avec vos autorisations ; selon une planification et lors d'événements, il crée et modifie, mais ne supprime jamais. Si un workflow s'interrompt, les enregistrements qu'il a déjà écrits restent. Ce qu'un workflow écrit dans la base de données ne déclenche aucun événement. Il ne modifie les enregistrements et les champs d'une fiche qu'avec les commandes de base de données, et ne modifie jamais la structure d'une table ni la fiche d'identité (section « Commandes de texte et fichiers de la base de données »).
- **Pas d'annulation d'une exécution :** les étapes exécutées le restent ; le journal montre ce que la dernière exécution a touché, et l'annulation se fait de façon ciblée.
- **Les macros** restent telles quelles et peuvent être appelées comme étape ; une macro est une suite de commandes dans les paramètres, un workflow une procédure sous forme de document. **Les [blocs de script](scripts.md)** restent en lecture seule, y compris comme étape de script ; un workflow n'est pas un langage de script général, mais un catalogue fixe de commandes.

## Étapes ultérieures

Une autre étape est prévue, sans que sa portée ni sa date soient fixées : des commandes pour l'échange de données de table de la [base de données](database.md), `db-export` et `db-import`. La vérification connaît déjà ces deux mots-clés et les signale comme « n'est disponible qu'à une étape ultérieure », afin qu'un tel fichier ne s'exécute pas en partie.
