# Historique du document

L'historique du document enregistre les modifications d'un document Markdown sous forme d'**historique de révisions** : qui entretient un document sur la durée voit quelles modifications ont été faites et quand, peut comparer deux états ligne par ligne et rétablir un état antérieur. L'historique vit dans un **fichier compagnon** à côté du document et voyage avec lui lorsque les deux fichiers sont copiés ou déplacés ensemble.

## Fichiers Markdown-Data (.mdd)

Au document `Notes.md` correspond le fichier compagnon `Notes.mdd` (« Markdown-Data ») dans le même dossier. Il est créé au premier enregistrement avec l'historique actif et contient l'historique complet : l'état initial, tous les paquets de modifications et, à intervalles, des états intermédiaires complets comme points d'ancrage. Le format est du texte lisible (JSON), volontairement transparent ; un fichier `.mdd` ne peut pas être ouvert comme document.

Le même fichier compagnon accueille aussi, à côté de l'historique, la [note du document](notes.md), dans une section propre. Contrairement à l'historique, la note n'a toutefois ni révisions ni restauration.

Deux points à connaître :

- Si le document est **renommé ou déplacé** en dehors de l'application, le fichier compagnon doit être emmené à la main, sinon l'historique perd le lien et repart de zéro.
- Dans les dossiers **synchronisés, sauvegardés ou versionnés** par d'autres programmes, les fichiers `.mdd` voyagent aussi. C'est voulu (l'historique appartient au document), mais il faut le savoir : l'historique complet des modifications d'un document voyage avec le fichier compagnon.

## Activer : trois niveaux

Par défaut, l'historique est **désactivé**. Il s'active sur trois niveaux ; le niveau le plus spécifique gagne, les niveaux non définis héritent du niveau plus général suivant :

| Niveau | Emplacement | Effet |
|---|---|---|
| Document | propriété YAML `history` dans le frontmatter | prime sur zone et application |
| Zone | fichier de zone `Area_Settings.mdda` dans le dossier racine de la zone | prime sur le réglage de l'application, vaut pour tous les documents de la zone |
| Application | Paramètres → Comportement → Historique du document | réglage de base pour tout le reste |

Le niveau document se trouve dans le frontmatter :

```yaml
---
history: true
---
```

`history: false` désactive ; une propriété absente hérite. Le plus simple est le menu du clic sur l'icône de la barre d'état (activer, désactiver, utiliser la valeur héritée). Le défaut de zone se règle dans l'entrée de paramètres « Historique du document » du groupe de navigation « Zone actuelle » (visible uniquement lorsqu'une zone est ouverte ; lorsqu'un livre est ouvert, le groupe s'appelle **Livre actuel**, lorsqu'une bibliothèque est ouverte **Bibliothèque actuelle**) ; le fichier de zone n'est créé qu'au premier réglage.

**Désactiver ne supprime rien.** L'enregistrement est seulement mis en pause ; le fichier compagnon est conservé. À la réactivation, l'écart est consigné comme un paquet regroupé, l'historique reste traçable sans rupture.

## Paquets de modifications

Pour que des enregistrements fréquents (par exemple avec l'enregistrement automatique) n'inondent pas l'historique de micro-étapes, l'application regroupe les enregistrements successifs en un **paquet de modifications**. Deux fenêtres de temps le contrôlent (Paramètres → Comportement) :

- **Durée maximale d'un paquet** (par défaut 5 minutes) : ensuite, un nouveau paquet commence, même en travaillant sans pause.
- **Clôture après inactivité** (par défaut 2 minutes) : après une pause sans modification, le prochain enregistrement ouvre un nouveau paquet.

Chaque paquet porte des horodatages et l'origine détectée : **Édition** (enregistré dans l'application) ou **Externe** (le fichier a été modifié par un autre programme ; l'application le détecte à l'ouverture et avant chaque enregistrement et consigne la différence au lieu de laisser l'historique se rompre).

**Avant chaque enregistrement, l'application vérifie en outre que le fichier est toujours tel qu'elle l'a lu en dernier**, que l'historique soit activé ou non. Si le fichier a été modifié entre-temps par une autre voie, par exemple par un autre programme ou sur un autre ordinateur, l'enregistrement n'écrit rien et affiche le dialogue « Fichier modifié entre-temps » avec « Recharger depuis le disque » et « Conserver ma version ». « Conserver ma version » n'écrase que l'état que le dialogue a trouvé. Si le fichier a été modifié pendant que le dialogue était ouvert et que « Conserver ma version » est ensuite choisi, l'application n'écrit pas, mais affiche le dialogue une nouvelle fois en indiquant que le fichier a de nouveau été modifié entre-temps ; rien n'est écrit avant la nouvelle réponse. Dans tous les autres cas, le dialogue indique le motif général. Avant d'écraser une version modifiée entre-temps ou d'écrire plusieurs fichiers d'un [document divisé](document-parts.md), l'application sauvegarde la version précédente dans l'historique, que l'historique soit activé ou non. Si la version précédente ne peut pas être sauvegardée, l'application n'écrit pas et affiche le dialogue « Sauvegarde impossible » avec le motif et trois possibilités : « Enregistrer sous… », « Enregistrer sans sauvegarde » et « Annuler ». L'enregistrement automatique n'écrit pas non plus dans ce cas et le signale dans la barre d'état.

**L'application ne demande que si le fichier porte vraiment un état étranger.** Si l'application remarque qu'un fichier a changé alors que son onglet contient des saisies non enregistrées, elle lit d'abord le fichier. Si le fichier porte l'état que l'application a chargé en dernier, ou exactement le texte de l'onglet, le dialogue n'apparaît pas et les saisies restent. Qui a choisi « Conserver ma version » n'est pas interrogé une seconde fois sur le même état étranger ; si le fichier porte plus tard à nouveau l'état chargé en dernier, l'enregistrement suivant écrit sans demander. Est aussi considéré comme étranger ce qu'un [workflow](workflows.md) de l'application ou l'ajout des [propriétés du journal](journals.md) a écrit dans le fichier pendant qu'une saisie commençait dans l'onglet ; le dialogue peut apparaître dans ce cas également. Si le fichier ne peut pas être lu à ce moment, l'onglet affiche son nom barré comme manquant, sans demander ; les saisies restent dans l'onglet.

Avec « Enregistrer sous », ce dialogue n'existe pas, car le remplacement du fichier cible a déjà été confirmé dans le dialogue d'enregistrement. Si le fichier cible change précisément à ce moment, l'application réessaie sans rien signaler, au plus trois fois, et n'indique qu'ensuite, dans le dialogue d'erreur, que rien n'a été écrit.

**Sous Windows**, l'enregistrement peut aussi signaler : « Le document est en cours d'enregistrement par un autre ordinateur ou un second EM4me en cours d'exécution. » Il s'agit d'un autre ordinateur sur le même partage réseau ou d'une seconde instance de l'application en cours d'exécution, par exemple la version portable à côté de la version installée ; ce verrou ne retient pas les autres programmes. Le message n'apparaît qu'après une attente vaine de huit secondes, et rien n'a alors été écrit. Le document reste marqué comme modifié, il suffit d'enregistrer de nouveau, et la fermeture comme la sortie de l'application demandent comme d'habitude ce qu'il faut faire des modifications non enregistrées. L'enregistrement automatique passe alors ce document sans rien signaler et réessaie la fois suivante.

Sous Linux, seule la vérification avant l'écriture protège un document lors de l'enregistrement. Si deux EM4me en cours d'exécution enregistrent presque simultanément le même document, par exemple sur deux ordinateurs Linux reliés à un partage réseau commun, il reste une courte fenêtre de temps, en général une fraction de seconde, avec de gros fichiers ou des partages réseau lents aussi quelques secondes, pendant laquelle l'une des deux modifications peut être perdue. Il faut supposer la même chose entre un ordinateur Windows et un ordinateur Linux sur le même partage.

**Si un fichier ne peut pas être écrit**, que ce soit à l'enregistrement, avec « Enregistrer sous », à l'export en Markdown portable ou à l'export d'une surface Canvas dans un format d'échange, le dialogue « Erreur d'écriture » affiche le chemin et une phrase dans la langue de l'application sur la cause, par exemple une autorisation d'écriture manquante ou un support plein.

**Si le dossier de la zone est introuvable** ou inaccessible, par exemple après sa suppression dans le gestionnaire de fichiers, par la commande de workflow `delete` avec `allow-root` ou avec un lecteur réseau déconnecté, l'enregistrement n'écrit rien. Un dialogue indique que le dossier est introuvable ou inaccessible et que le document n'a pas été enregistré, et propose trois voies : « Réessayer » enregistre à l'emplacement précédent dès que le dossier est de retour. « Enregistrer sous… » accepte un emplacement hors de la zone ; le nouveau fichier s'ouvre dans une application sans zone, et le document ici compte comme enregistré. « Annuler » laisse le texte dans l'éditeur et le document marqué comme modifié. L'enregistrement automatique n'affiche dans ce cas qu'un avis dans la barre d'état.

**Les voies qui écrivent dans un fichier sans demander**, comme cocher une tâche dans une requête de tâches, la maintenance des événements, le remplacement dans la zone, la mise à jour des liens lors d'un renommage ou la réunion des parties d'un document divisé, n'affichent aucun dialogue lors d'une telle collision. Elles relisent le fichier, appliquent leur modification au nouvel état et réessaient sans rien signaler, au plus trois fois. Ce n'est qu'ensuite qu'elles signalent que rien n'a été écrit, par exemple avec « Non écrit : le fichier a été modifié ailleurs plusieurs fois de suite. Rien n'a été écrasé, veuillez réessayer. » Si leur modification ne correspond plus au nouvel état, elles le signalent aussitôt. Une étape de workflow, en revanche, ne réessaie pas : elle n'écrit rien, et l'exécution s'interrompt avec le motif (page [Workflows](workflows.md)).

## Origine d'une modification

Chaque paquet de modifications retient en outre **sous quel nom de connexion** et **sur quel ordinateur** il est né. La vue de l'historique affiche les deux dans deux colonnes distinctes, afin que la distinction entre personne et appareil reste visible. Qui travaille sur plusieurs ordinateurs voit ainsi où une modification a eu lieu ; dès qu'un fonds est partagé, également par qui.

L'indication est un **constat au moment de la modification**, non un compte utilisateur géré. Elle est relevée, pas attribuée, et elle n'est jamais réécrite après coup : si un nom de connexion est renommé plus tard, les entrées existantes restent inchangées. Si l'une des deux valeurs ne peut être déterminée, la colonne reste vide au lieu d'inventer une valeur de remplacement.

Les entrées antérieures à cette fonction ne portent pas d'origine, et elle ne peut être ajoutée après coup car elle n'est pas reconstituable. Une modification effectuée **à l'extérieur** de l'application n'en porte pas non plus : l'application ne fait que la constater et ignore qui l'a faite.

**En transmettant un document, l'indication voyage avec lui.** Qui transmet le fichier compagnon avec le document transmet aussi les noms de connexion qu'il contient. Il n'existe pas de voie distincte pour les retirer au préalable ; qui ne le souhaite pas désactive l'historique (voir les trois niveaux ci-dessus). Sans historique, pas d'origine non plus.

## Barre d'état

L'icône horloge de la barre d'état montre l'état du document actif :

- **Actif** (rempli) : les modifications sont enregistrées.
- **En pause** (contour) : l'historique est effectivement désactivé, un fichier compagnon existe.
- **Inactif** : l'historique est désactivé, aucun fichier compagnon.

L'info-bulle nomme en plus le niveau qui détermine le réglage (fichier, zone ou application). Un clic ouvre le menu avec la vue de l'historique et les réglages du niveau document.

## Vue de l'historique

« Affichage → Historique du document » (ou le menu de la barre d'état) ouvre la liste des révisions du document actif dans un onglet en lecture seule : la révision la plus récente en haut, en dessous tous les paquets avec date, origine et ampleur (+lignes insérées/−lignes supprimées), tout en bas l'état initial. L'onglet se place immédiatement à droite de l'onglet du document. Il n'existe qu'une seule vue d'historique par fenêtre ; l'ouvrir pour un autre document déplace ce même onglet à côté de l'onglet de celui-ci.

- **Afficher** montre l'état complet d'une révision sous la liste.
- **Comparer** confronte deux états sélectionnés ligne par ligne (colonnes « De » et « À », au choix aussi contre l'état actuel) : lignes supprimées en rouge, insérées en vert, avec des marqueurs d'omission pour les passages inchangés.
- **Restaurer** charge l'état choisi dans l'onglet d'édition du document. Le document compte alors comme modifié ; seul l'enregistrement rend la restauration effective et crée ce faisant une **nouvelle** révision. Les révisions antérieures ne sont jamais supprimées ni écrasées.
