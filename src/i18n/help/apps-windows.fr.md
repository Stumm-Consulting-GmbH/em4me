# Applications, fenêtres et zones

L'app organise le travail sur trois niveaux : les **applications** (contextes de travail indépendants), les **fenêtres** (autant que souhaité par application) et les **onglets**. Cette page décrit le démarrage multiple, la gestion des fenêtres, la systématique des titres, les **zones** (un dossier comme espace de travail exclusif d'une application) et les **espaces de travail** (applications nommées et enregistrées durablement avec toutes leurs fenêtres).

## Applications

Le programme peut être démarré plusieurs fois : chaque démarrage supplémentaire du fichier programme crée une nouvelle application — un contexte de travail indépendant avec ses propres fenêtres et sa propre numérotation. « Fichier → Nouvelle application » fait de même. Une **fenêtre** supplémentaire de la même application vient en revanche de « Fichier → Nouvelle fenêtre » ; la section « Fenêtres » distingue les deux.

Toutes les applications s'exécutent dans un même processus et partagent les réglages. La restauration de session (Aide → Restaurer la session) rouvre au prochain lancement toutes les applications avec leurs fenêtres et onglets.

## Brouillons non enregistrés

Les nouveaux documents jamais enregistrés (onglets sans titre avec contenu) survivent à la fermeture de l'application : leur contenu est conservé à la fermeture et rouvert sous forme d'onglets sans titre au prochain démarrage. Cela fonctionne indépendamment de la restauration de session, donc aussi lorsque celle-ci est désactivée.

La mémoire tampon n'agit qu'à la fermeture de l'application ou d'une fenêtre, pas à la fermeture d'un seul onglet (Ctrl+W) ; un brouillon isolé est délibérément abandonné via la boîte de dialogue d'enregistrement. Les fichiers déjà enregistrés ne sont pas concernés et conservent leur boîte de dialogue d'enregistrement à la fermeture.

Désactivation sous « Paramètres → Comportement » avec « Conserver les nouveaux documents non enregistrés à la fermeture » (par défaut : activé).

## Fichiers qui ne sont pas en UTF-8

L'application modifie les fichiers texte dans l'encodage **UTF-8**, la norme actuelle. Un fichier dans un autre encodage, par exemple Windows-1252 provenant d'un programme plus ancien, s'ouvre **en lecture seule** : les lettres accentuées et les autres caractères spéciaux y apparaissent comme caractères de remplacement (�), et l'écriture les ferait perdre. La barre d'état en indique la raison à l'ouverture.

Un tel fichier reste toujours inchangé, même s'il n'est pas ouvert. Cela vaut pour l'enregistrement et l'enregistrement automatique, pour la mise à jour des liens lors d'un renommage, pour le remplacement dans la zone, ainsi que pour les workflows, les tâches, les événements, les journaux et la base de données. Si une opération modifie plusieurs fichiers, elle ignore ce fichier et le nomme dans son message. Toutefois, l'application ne reconnaît pas dans un tel fichier un lien dont la cible porte une lettre accentuée dans son nom, et elle ne nomme alors pas non plus le fichier. Un document divisé dont une partie est un tel fichier ne peut pas être renommé. Un workflow et une modification de la base de données s'arrêtent. « Enregistrer sous… » ne remplace pas un tel fichier et n'en écrit pas non plus de copie, car la copie contiendrait les caractères de remplacement. La copie dans le panneau de zone et le dépôt comme pièce jointe restent possibles, car le fichier est alors repris octet par octet ; les fiches d'une base de données et les documents divisés font exception.

**Pour rendre le fichier modifiable :** ouvrez-le dans un programme qui connaît son encodage, par exemple le Bloc-notes de Windows, et enregistrez-le avec l'encodage UTF-8. L'application l'ouvre ensuite comme tout autre fichier. Pour un document divisé, un seul fichier de partie dans un autre encodage suffit pour que tout le document s'ouvre en lecture seule.

## Fenêtres

Au sein d'une application, on peut ouvrir autant de fenêtres que souhaité : via le menu contextuel de l'onglet (« Déplacer vers » / « Copier vers » → « Nouvelle fenêtre »), un onglet passe dans une nouvelle fenêtre de la même application. Avec plusieurs fenêtres ouvertes, le sous-menu liste toutes les autres fenêtres comme destinations ; dès que plusieurs applications sont en cours, les entrées cibles portent le contexte d'application.

**« Fichier → Nouvelle fenêtre » ouvre une deuxième fenêtre vide** de la même application — sans qu'un document doive d'abord être ouvert. Elle hérite de tout ce qui appartient à l'application : sa liaison à un dossier, son espace de travail et sa session. Son titre porte le suffixe de fenêtre selon la systématique ci-dessous, les onglets se déplacent entre elle et les autres fenêtres de l'application, et elle revient avec la restauration de session comme toute autre fenêtre.

**La différence avec « Nouvelle application » est le contexte.** Une nouvelle fenêtre reste dans le contexte en cours et partage sa liaison, son espace de travail et sa session ; une nouvelle application en commence un propre — avec sa liaison, sa numérotation de fenêtres et son titre à elle. Qui cherche seulement une deuxième surface pour le même travail prend « Nouvelle fenêtre » ; c'est pourquoi l'entrée figure **avant** « Nouvelle application » dans le menu Fichier.

La même fonction est disponible comme commande dans la palette de commandes et peut recevoir un raccourci sous Paramètres → Raccourcis clavier ; il n'y a pas d'affectation par défaut.

## Position des nouveaux onglets

Un onglet créé **depuis un autre** s'ouvre immédiatement à sa droite. Cela concerne chaque clic dans le contenu d'un document — lien wiki, résultat de requête, source d'un événement, navigation de journal, lien de diagramme — ainsi que l'historique du document, qui apparaît à côté de l'onglet de son document. Le lien entre l'origine et la cible reste visible, et le retour est court.

Si une action ouvre plusieurs fichiers à la fois, ils se rangent derrière l'origine dans leur propre ordre. Si le fichier cible est déjà ouvert, seul son onglet est activé ; l'ordre de la barre n'en est jamais modifié.

Toutes les ouvertures **sans** origine se placent comme d'habitude en fin de barre : boîte de dialogue de fichier, palette de commandes, signets, panneaux, liste des fichiers de la zone, ainsi que le manuel et les réglages.

Lorsque le document actif est fermé, le document de la même colonne qui était actif avant lui redevient actif ; s'il a lui aussi été fermé entre-temps, celui qui était actif auparavant, et seulement si aucun d'eux n'est plus ouvert, le document voisin dans la barre. Il en va de même pour le manuel et les réglages : après « OK » ou « Annuler », le document qui était actif avant eux redevient actif.

## Groupes d'onglets

Les onglets peuvent être réunis en groupes nommés et colorés : les membres se tiennent ensemble derrière un **en-tête de groupe** coloré dans la barre d'onglets, et leurs onglets portent un soulignement dans la couleur du groupe.

- **Créer :** menu contextuel d'un onglet → « Nouveau groupe avec cet onglet ». Le groupe reçoit un nom par défaut et la prochaine couleur libre ; la boîte de dialogue de renommage avec choix de couleur (palette fixe de huit couleurs, adaptée aux thèmes clair et sombre) s'ouvre aussitôt.
- **Remplir :** « Ajouter au groupe » dans le menu contextuel de l'onglet, ou glisser un onglet sur l'en-tête du groupe ou entre deux membres. « Retirer du groupe » ou tirer un onglet hors du bloc met fin à l'appartenance ; les groupes restent toujours contigus.
- **Déplacer par lots :** lorsque plusieurs onglets sont sélectionnés (voir « Sélection multiple d'onglets »), les trois entrées de groupe du menu contextuel agissent sur toute la sélection, et glisser un onglet sélectionné sur l'en-tête fait rejoindre le lot entier. Il se place à la fin du bloc du groupe dans son ordre de la barre ; à la sortie, il se tient juste derrière le bloc.
- **Fichiers dérivés :** lorsqu'un clic dans le contenu d'un document groupé ouvre un autre fichier (lien wiki, résultat de requête, ligne d'événement, navigation de journal), le nouvel onglet rejoint le même groupe, à sa position à côté de l'origine (voir « Position des nouveaux onglets »). Le bloc reste d'un seul tenant. Les ouvertures en dehors du contenu du document — liste des fichiers, panneaux, signets, palette de commandes, boîtes de dialogue — restent non groupées ; les fichiers cibles déjà ouverts sont seulement activés.
- **Replier :** un clic sur l'en-tête replie le groupe — seul l'en-tête avec le nombre de membres reste visible. Cela vaut aussi lorsque l'onglet actif se trouve dans le groupe : il reste actif, son contenu reste dans la fenêtre, et l'en-tête porte le même marquage qu'un onglet actif. Le groupe ne se déplie que sur un clic ; une activation venue d'ailleurs (lien wiki, palette de commandes, changement d'onglet au clavier) le laisse replié.
- **Survoler au lieu de déplier :** survoler l'en-tête d'un groupe replié fait apparaître, après un court délai, la liste de ses onglets ; un clic dedans passe à ce fichier sans déplier le groupe. L'onglet actif est marqué dans la liste et les fichiers non enregistrés portent leur point de modification. Au bord droit de chaque entrée se trouve une croix qui ferme le fichier ; en cas de modifications non enregistrées, la même question apparaît que lors d'une fermeture dans la barre d'onglets. La liste reste ensuite ouverte et montre les fichiers restants, de sorte que plusieurs peuvent être fermés à la suite ; avec le dernier, le groupe disparaît.
- **Gérer :** menu contextuel de l'en-tête — « Renommer et couleur… », « Dissocier le groupe » (les onglets restent ouverts) et « Fermer le groupe » (tous les membres avec les demandes d'enregistrement habituelles). Glisser l'en-tête déplace le groupe entier dans la barre.

Les groupes appartiennent à leur barre d'onglets (une par côté en vue partagée) ; un onglet qui change de barre quitte son groupe. Le nom, la couleur, les membres et l'état replié survivent à la restauration de session. La fonction peut être désactivée en tant qu'extension « Groupes d'onglets » ; les groupes sont conservés et réapparaissent inchangés à la réactivation.

## Sélection multiple d'onglets

Plusieurs onglets peuvent être sélectionnés à la fois, puis déplacés en une seule fois.

- **Sélectionner :** **Ctrl** et clic ajoute un onglet à la sélection et l'en retire, **Maj** et clic sélectionne la plage allant de l'onglet actif à l'onglet cliqué. Les onglets sélectionnés sont mis en évidence ; la sélection devient visible à partir de deux membres.
- **Déplacer :** glisser un onglet sélectionné déplace tout le lot, dans la barre comme sur un en-tête de groupe. Au-delà de la limite de colonne, en revanche, seul l'onglet glissé se déplace.
- **Menu contextuel :** les entrées de groupe agissent sur la sélection dès que l'onglet cliqué en fait partie. Les entrées qui désignent exactement un fichier — renommer, signet, déplacer ou copier vers une fenêtre — restent liées à l'onglet cliqué, tout comme le clic milieu pour fermer.
- **Fin de la sélection :** un clic sans touche de modification, le changement de colonne ou la fermeture de la session. La sélection appartient à une seule barre d'onglets et n'est pas enregistrée.

## Étiquette des onglets

Un onglet porte le nom du fichier **sans son extension Markdown** : `Concept.md` devient `Concept`. Markdown est le format standard de l'application, et répéter son extension sur chaque onglet coûte de la place là où elle est rare — avec de nombreux documents ouverts, la barre d'onglets raccourcit d'abord les étiquettes. Toutes les extensions considérées comme Markdown sont retirées, pas seulement `.md`.

- **Les autres types de fichiers conservent leur extension.** Si vous avez ouvert un fichier d'un autre type, l'onglet le montre.
- **Seul l'affichage est raccourci.** Le fichier, son chemin, l'enregistrement et le renommage travaillent toujours avec le nom complet, et l'infobulle de l'onglet indique encore le chemin entier — pour deux fichiers de même nom venant de dossiers différents, c'est elle qui les distingue.
- **La même étiquette en trois endroits.** L'onglet, la liste des membres d'un groupe replié et le titre de la fenêtre puisent à la même source et se lisent donc toujours de la même façon ; la ligne de titre au-dessus du document emploie la même forme.
- **Les panneaux de la barre latérale adoptent la même forme.** Dans la liste de fichiers de la zone, dans les rétroliens, dans les signets, dans les rappels et dans la liste de fichiers d'un tag, un fichier Markdown apparaît sans son extension, et partout l'info-bulle indique le chemin complet.

## Forme des onglets

Les onglets et les en-têtes de groupes ont au choix des coins supérieurs droits ou arrondis (Fichier → Paramètres… → Apparence). En mode arrondi, un espace étroit remplace le séparateur vertical entre les onglets ; le repère de l'onglet actif, les bandes de couleur des groupes et le marquage de la colonne active restent inchangés. Le réglage vaut pour toute l'application et prend effet immédiatement dans toutes les fenêtres ouvertes.

## Systématique des titres

Devant la parenthèse figure le nom du document actif, sans son extension Markdown comme sur l'onglet. Le titre de la fenêtre indique entre parenthèses où appartient une fenêtre — seulement ce qui est nécessaire :

| Situation | Suffixe du titre |
|---|---|
| Une application, une fenêtre | *(aucun suffixe)* |
| Une application, plusieurs fenêtres | `(Fenêtre 2)` |
| Plusieurs applications, une fenêtre chacune | `(App 2)` |
| Plusieurs applications et fenêtres | `(App 2, Fenêtre 3)` |
| Application de zone | `(Zone Notes)` ou `(Zone Notes, Fenêtre 2)` |
| Espace de travail | `(Espace de travail Alpha)` ou combiné `(Espace de travail Alpha, Zone Notes, Fenêtre 2)` |

Les numéros se resserrent à la fermeture : si l'application 1 se ferme, l'application 2 devient le nouveau numéro 1 ; il en va de même pour les numéros de fenêtre au sein d'une application. Les applications de zone ne portent pas de numéro ; elles affichent toujours le nom de leur dossier de zone. Les espaces de travail affichent leur nom, combiné avec le nom de la zone lorsqu'une zone est liée.

## Zones

Une **zone** lie une application à un dossier : tout ce qui se trouve dans ce dossier, sous-dossiers compris, constitue l'espace de travail, rien d'autre. « Fichier → Zone → Ouvrir une zone… » choisit le dossier ; « Fichier → Zone → Fermer la zone » termine le travail dans la zone et ferme toutes les fenêtres de **cette** application de zone (avec les demandes d'enregistrement habituelles) ; si le même dossier est ouvert en plus dans une deuxième application, celle-ci reste ouverte avec ses documents. Le lien est fixe : une zone ne peut pas être changée, seulement fermée.

Deux règles s'appliquent à l'ouverture d'une zone qui n'est pas encore ouverte :

- Si l'application est vide (aucun fichier ouvert), elle adopte la zone.
- Si l'application a déjà un fichier ouvert, une nouvelle application est créée pour la zone.

**Si la zone est déjà ouverte**, tout dépend de la présence d'un espace de travail (voir plus bas) sur l'application en cours :

- **Sans espace de travail**, le focus passe sans question à une fenêtre de l'application de zone existante. Cela vaut aussi lorsque le même dossier est ouvert en même temps dans un espace de travail : le focus va alors à l'application sans espace de travail.
- **Avec un espace de travail**, l'application pose la question, à condition que la fonction « Espaces de travail » soit activée ; si elle est désactivée, le focus passe comme sans espace de travail. « Passer à la fenêtre ouverte » met au premier plan la dernière fenêtre active de l'espace de travail. « Ouvrir en plus » ouvre la zone une deuxième fois, dans une nouvelle application avec sa propre fenêtre et ses propres onglets ; elle n'appartient pas à l'espace de travail. « Annuler » laisse tout en l'état.

La question apparaît sur chaque chemin qui ouvre une zone, par exemple via « Ouvrir une zone… » ou « Zones récentes ». Deux applications sur le même dossier travaillent indépendamment l'une de l'autre, et les limites strictes de la zone s'appliquent dans les deux. On les distingue au titre de la fenêtre : l'une nomme l'espace de travail, l'autre non. Lorsque la restauration de session est activée, toutes deux reviennent au démarrage suivant comme deux applications, et chacune retrouve ses propres brouillons non enregistrés.

**Demo-Area :** « Fichier → Zone → Créer la Demo-Area… » copie une collection d'exemples fournie en anglais — des pages Markdown accompagnées de pièces jointes image et PDF qui montrent les fonctions les plus importantes — dans un dossier vide et l'ouvre directement comme zone : un bac à sable pour expérimenter sans risque. Les dossiers cibles non vides sont refusés, et les fichiers existants ne sont jamais écrasés. La fonction peut être désactivée en tant qu'extension « Demo-Area » ; les dossiers de démo déjà créés sont des zones ordinaires et restent intacts.

**Ce que la collection apporte :** Deux espaces de travail nommés sont créés comme entrées sous « Fichier → Espaces de travail », sans s'ouvrir d'eux-mêmes. « Astronomy » comprend deux fenêtres avec les groupes d'onglets colorés « Hierarchy » et « Scales », « Getting Started » une fenêtre pour débuter. Le domaine thématique consacré à l'astronomie illustre en même temps une hiérarchie de sous-pages à quatre niveaux, de la galaxie à la lune en passant par l'étoile et la planète, ainsi que des pages sur la vitesse de la lumière, les distances et les âges.

### Limites strictes

Au sein d'une application de zone, la zone est la limite : le dialogue d'ouverture démarre dans la zone et rejette une sélection extérieure, « Récents » n'affiche que les fichiers de la zone, « Enregistrer sous » n'accepte que des cibles dans la zone, et aucun fichier étranger n'entre par glisser-déposer. La seule exception : si le dossier de la zone est introuvable ou inaccessible, « Enregistrer sous » accepte aussi une cible hors de la zone, afin qu'aucun texte ne soit perdu. Le nouveau fichier s'ouvre dans une application sans zone ; dès que le dossier est de retour, la limite s'applique de nouveau. Les fichiers ouverts depuis le gestionnaire de fichiers s'ouvrent toujours dans une application sans zone.

Les liens dont la cible se trouve hors de la zone sont marqués d'un soulignement d'avertissement ; l'info-bulle indique le chemin complet de la cible. Un clic n'ouvre pas la cible mais signale la raison dans la barre d'état. Les images intégrées, elles aussi, n'apparaissent que si leur fichier se trouve dans la zone ; détails sur la page [Images](images.md).

### Espace de recherche et index

Dans une application de zone, l'espace de recherche des rétroliens, des tags, de l'autocomplétion et du linter couvre **toute** la zone au lieu du seul dossier du fichier actif. Pour que la zone soit prête rapidement à l'ouverture, l'application crée le fichier **`Area_Cache.mdda`** dans le dossier racine de la zone. C'est un simple cache de l'index, qui peut être supprimé sans risque ; il est reconstruit à la prochaine ouverture de la zone.

### Panneau de zone

Le panneau « Zone » affiche la zone comme structure de dossiers dans la barre latérale (ancrable à gauche ou à droite comme tout panneau ; le commutateur est l'icône de dossier dans la barre d'état ou Affichage → Barre latérale → Panneaux → Zone) : l'arborescence en haut, en dessous les fichiers Markdown du dossier sélectionné ; les autres types de fichiers n'apparaissent pas. Une ligne de fichier porte son nom sans l'extension Markdown, la même forme que sur l'onglet : `Concept.md` devient `Concept` ; deux fichiers dont les noms ne diffèrent que par l'extension Markdown se distinguent par l'info-bulle. Un clic sur un fichier l'ouvre comme onglet, toutes les entrées affichent le chemin complet en info-bulle, et les modifications externes (fichier créé, supprimé, renommé) apparaissent automatiquement ; sur un lecteur réseau au plus tard lors de la comparaison régulière suivante, après 30 secondes pour les petites zones et plus tard pour les très grandes. Le bouton « + » en tête de la liste crée un nouveau fichier Markdown dans le dossier sélectionné et l'ouvre. Dans une application de zone fraîchement ouverte et encore vide, le panneau est visible automatiquement.

### Gestion des fichiers dans le panneau de zone

Le clic droit gère l'arborescence sans quitter l'application. Une **ligne de dossier** propose deux entrées : **Nouveau sous-dossier…** et **Nouveau fichier Markdown…**. Toutes deux demandent le nom sur place — le nom du dossier dans une ligne sous le dossier cliqué, le nom du fichier en tête de la liste des fichiers — et créent l'élément dans le dossier **sur lequel vous avez cliqué**, même si un autre est actuellement sélectionné. Un nom de fichier sans extension reçoit l'extension Markdown ; le nouveau fichier est ouvert et passe par la règle de dossier des modèles comme toute autre création. Un nom déjà pris, un nom que le système de fichiers n'autorise pas et un nom vide sont signalés avant que quoi que ce soit ne soit créé ; Échap annule et ne laisse rien. Si l'arborescence change pendant que la saisie est ouverte, celle-ci reste en place avec le nom tapé, et vous continuez à taper au même endroit ; si son dossier cible n'est plus affiché, par exemple parce qu'il a été supprimé entre-temps, la saisie est abandonnée avec un message.

Une **ligne de fichier** propose **Copier**, **Renommer…** et **Supprimer…** à la fin du menu, séparés des entrées au-dessus. Ils sont classés par intervention croissante : copier laisse le modèle intact, renommer change son nom, supprimer l'enlève.

**Copier** crée aussitôt une copie dans le même dossier — sans demande de confirmation et sans boîte de dialogue de nom ; c'est pourquoi l'entrée ne porte pas de points de suspension. Le nom est celui du modèle, complété par un tiret et un numéro courant **avant** l'extension : `Konzept.md` devient `Konzept-1.md`, la fois suivante `Konzept-2.md`. C'est toujours le prochain numéro **libre** qui est pris, afin qu'aucun fichier existant ne soit écrasé ; si le modèle porte déjà un numéro, le nouveau est ajouté au lieu d'être incrémenté — `Konzept-1.md` devient `Konzept-1-1.md` et non `Konzept-2.md`. Pour donner un autre nom à la copie, renommez-la avec l'entrée située en dessous.

**Les propriétés de bloc du modèle et sa note de document voyagent avec lui, son historique des modifications non.** La copie est ainsi complète quant au contenu et neuve quant à l'histoire : elle ne raconte pas un parcours qui n'est pas le sien. Elle apparaît immédiatement dans la liste des fichiers à sa position de tri et n'est **pas** ouverte — vous l'ouvrez quand vous en avez besoin. La copie va toujours dans le dossier du modèle et reste donc à l'intérieur de la zone. Un **document scindé** n'est pas copié ; un message le signale, car une copie de son fichier de tête revendiquerait les mêmes parties suivantes que l'original. Si la copie échoue, un message apparaît et aucune copie à moitié faite ne subsiste.

**Renommer** emprunte le même chemin que par le menu, avec la même adaptation des liens internes et le même aperçu des endroits concernés. La seule différence tient à ce sur quoi il s'applique : ici tout fichier de la zone, y compris un fichier non ouvert, et non le seul fichier ouvert. Si le fichier est ouvert et modifié, il est enregistré au préalable ; son onglet affiche ensuite le nouveau nom. Si le fichier porte des justificatifs de modification, comme c'est le cas d'une table de base de données, ceux-ci suivent. Si cela échoue, ou si des justificatifs de modification existent déjà sous le nouveau nom, le fichier n'est pas renommé ; il garde son nom précédent, et rien ne s'est produit.

**Supprimer déplace le fichier vers la corbeille du système d'exploitation** au lieu de le supprimer définitivement. Une demande de confirmation apparaît auparavant et nomme le fichier. **La restauration a lieu dans la corbeille du système d'exploitation, pas dans l'application** — l'application ne tient pas de corbeille propre. Si aucune corbeille n'est disponible ou si le déplacement échoue pour une autre raison, cela est signalé et le fichier reste intact ; il n'est jamais supprimé définitivement en remplacement.

**Les justificatifs de modification d'une table de base de données partent eux aussi à la corbeille**, et la demande de confirmation le dit expressément. Depuis la corbeille, vous les récupérez tous les deux ensemble. Si, exceptionnellement, les justificatifs ne peuvent pas suivre, le fichier de table se trouve dans la corbeille tandis que le fichier des justificatifs reste dans le dossier ; l'application en indique alors le nom.

Si le fichier est ouvert, son onglet est fermé ; les modifications non enregistrées passent d'abord par la demande d'enregistrement habituelle. **Annuler cette demande annule aussi la suppression** — rien ne s'est alors produit.

**Les liens vers un fichier supprimé ne sont pas adaptés.** Contrairement au renommage, il n'existe pas de cible de remplacement ; les liens subsistent et deviennent des liens rompus. C'est voulu et non un dysfonctionnement : un lien rompu montre qu'il y avait là quelque chose et peut être résolu en connaissance de cause.

Renommer, supprimer et copier des **dossiers** ainsi que déplacer des fichiers ne font pas encore partie du périmètre ; le gestionnaire de fichiers du système d'exploitation reste l'endroit pour cela.

### Statistiques de la zone

« Affichage → Statistiques de la zone » ouvre une page d'indicateurs de la zone ouverte dans un onglet dédié ; le même point d'entrée se trouve dans le menu contextuel du panneau de zone. La page est en lecture seule et présente six sections : **Fichiers et espace occupé** (fichiers Markdown et non Markdown répartis en images, PDF et autres, nombre de dossiers, espace occupé avec ses parts), **Propriétés** et **Tags** (le nombre de fichiers par entrée, triable par nom ou par nombre), **Fichiers d'accompagnement** (le `.mdd` de chaque document, les fichiers de zone `.mdda` et les justificatifs de modification `.mddl` des tables de base de données), **Contenu** (tâches par état, liens wiki et Markdown, alias, fichiers sans lien entrant, liens sans cible) et **Fichiers remarquables** (les plus volumineux, les plus récemment modifiés, les plus liés et les fichiers sans lien entrant, ainsi que les liens sans cible). Un clic sur un nom de fichier dans ces cinq listes ouvre le fichier ; dans la liste des liens sans cible, il l’ouvre à la ligne du lien.

Ce sont les **fichiers qui sont comptés, non les occurrences** : si le tag `#projet` affiche 180, cela signifie que 180 fichiers portent ce tag ; sa fréquence dans le texte n'est pas indiquée. Les listes longues commencent par 25 lignes et se déplient entièrement.

La liste « Sans lien entrant » est la contre-épreuve de l’indicateur du même nom dans la section « Contenu » : elle nomme chaque fichier vers lequel rien ne pointe dans la zone. Contrairement aux trois listes qui la précèdent, elle est **complète** au lieu d’être limitée à dix entrées — à la question de savoir ce qui reste isolé, une réponse tronquée n’en serait pas une. La valeur de l’indicateur est cliquable et mène à la liste ; au clavier, Tabulation y accède et Entrée déclenche le saut. Si la zone ne contient aucun fichier de ce type, la liste reste vide et la valeur sans effet.

**La page de démarrage de la zone n’est pas comptée ici.** Si une page de démarrage est définie (voir la section suivante), elle n’apparaît ni dans la liste ni dans l’indicateur : elle est le point d’entrée de la zone et n’a pas besoin d’un lien qui pointe vers elle. **L’indicateur est donc inférieur d’une unité par rapport aux versions précédentes** — il s’agit d’une correction du décompte, non d’un fichier perdu. Dans tous les autres chiffres, la page de démarrage reste un fichier comme les autres. Un lien provenant d’une zone liée ne compte toujours pas ; le décompte s’arrête à la frontière de la zone.

La liste **« Liens sans cible »** nomme chaque lien dont la cible n’existe pas, avec le document, la ligne, le lien et le motif, triée par document et par ligne. Elle vérifie les liens wiki et les incorporations wiki, y compris dans le frontmatter, les liens Markdown vers des documents Markdown, les liens vers un titre ou une ancre de bloc, y compris dans le même document, ainsi que les liens issus des cartes d’un canevas, des graphiques de tables et des tuiles d’un tableau de bord. Pour les documents, la liste juge comme le marquage des liens non valides dans l’éditeur ; une image ou une pièce jointe manquante n’est marquée que dans l’éditeur. La liste indique le motif : « Document manquant » si la cible n’existe pas dans la zone ; « Titre manquant » ou « Ancre de bloc manquante » si le document existe, mais pas l’endroit visé ; « Hors de la zone » si le chemin d’un lien sort de la zone, de sorte que l’application ne l’ouvre pas.

Un lien vers une [zone liée](linking.md) est jugé d’après le contenu de cette zone : si le document y manque, le motif est « Introuvable dans la zone liée » ; si le préfixe est inconnu ou si la zone a été déplacée, le motif est « Préfixe de zone inutilisable ». Si une zone liée est momentanément inaccessible, ses liens ne sont pas jugés, et une ligne sous la liste en indique le nombre.

Les liens vers une cible existante n’apparaissent pas dans la liste, qu’ils l’atteignent par le nom, par un alias, par un chemin ou comme sous-page ; un nom présent deux fois dans la zone a lui aussi une cible. Un lien vers un enregistrement d’une table de base de données est considéré comme existant selon les mêmes règles que dans l’éditeur. N’apparaissent pas non plus les adresses web, les liens dans les blocs de code et dans le code en ligne, ni les liens dont la cible contient un espace réservé de modèle entre doubles accolades : leur cible n’existe qu’une fois le modèle appliqué.

Contrairement au reste de cette page, le décompte se fait ici **par lien**, et non par fichier : le même lien mort à trois endroits donne trois lignes. Cette liste aussi est **complète** et non tronquée. L’indicateur « Liens sans cible » de la section « Contenu » en donne le nombre ; sa valeur mène à la liste, au clavier comme l’indicateur des fichiers sans lien entrant. Un clic sur une ligne ouvre le document à la ligne du lien ; au clavier, Tabulation atteint le nom du document et Entrée l’ouvre. S’il n’existe aucun lien de ce type, la liste affiche « Aucun » et la valeur de l’indicateur reste sans effet. La liste ne fait qu’ouvrir : elle ne crée aucun document manquant et ne modifie aucun lien.

**Ne relèvent pas de la liste** les liens vers des images et d’autres pièces jointes, les titres et ancres de bloc dans une zone liée, et les liens qui n’apparaissent qu’à l’exécution, par exemple issus de requêtes. Une [extension](extensions.md) désactivée retire ses liens de la vérification : si « Liens wiki » est désactivée, les liens entre doubles crochets sont du texte ordinaire et n’apparaissent pas, tandis que les liens Markdown restent vérifiés. Sans « Vue canevas », « Tableau de bord » ou « Graphique d’une table de données », leurs cartes, tuiles et indications de graphique ne sont pas jugées ; sans « Perspective Datatable », aucun lien dans les cellules d’une table de données ne l’est. Si « Base de données » est désactivée, un lien vers un enregistrement n’est pas signalé ; si « Liens entre zones » est désactivée, aucun lien vers une zone liée n’est jugé.

Les chiffres portent en haut un horodatage et sont calculés **à la demande**, non en continu : le bouton « Actualiser » les recalcule, tout comme un nouvel appel de l'entrée de menu. Si la zone est encore en cours de lecture à l'ouverture de la page, celle-ci recalcule les chiffres une fois d'elle-même dès que la lecture est terminée. Ils indiquent l'état **enregistré** : ce qui est écrit dans un document ouvert sans avoir été enregistré n'entre pas dans les chiffres. La page le précise au-dessus d'eux et indique combien de documents ouverts comportent actuellement des modifications non enregistrées. Sans zone ouverte, il n'y a pas d'ensemble de fichiers délimité ; l'entrée est alors grisée. La fonction peut être désactivée en tant qu'extension « Statistiques de la zone ».

Cette page concerne toujours **une** zone, celle qui est ouverte. Une vue succincte des chiffres clés portant sur **plusieurs** conteneurs côte à côte — y compris des zones, des livres et des bibliothèques qui ne sont pas ouverts à l'instant — se trouve sur la page [My Extended Memory](my-extended-memory.md) ; de là, un chemin ramène à ces statistiques détaillées.

### Zones récentes

« Fichier → Zone → Zones récentes » liste les zones récemment ouvertes par leur nom de dossier. Un clic ouvre la zone selon les règles habituelles. Les zones sont restaurées avec la session ; si un dossier de zone manque au démarrage, l'application correspondante n'est pas restaurée et un avis s'affiche. Une fenêtre sans zone qui prend sa place s'ouvre avec la position, la taille et l'état maximisé de la première fenêtre de cette application ; les onglets et la zone ne suivent pas.

### Page d'accueil d'une zone

Une zone peut désigner l'un de ses fichiers comme **page d'accueil** : il s'ouvre de lui-même à l'ouverture de la zone, comme un livre s'ouvre à sa première page. Vous la définissez et la retirez depuis le menu contextuel d'un fichier dans le panneau de zone ; le fichier désigné y est reconnaissable à un symbole en tête et à une police semi-grasse.

**La restauration de session est prioritaire** : si une application de zone revient au démarrage avec les documents que vous aviez ouverts, la page d'accueil reste fermée — vous reprenez là où vous vous étiez arrêté. Elle s'ouvre lorsqu'il n'y a rien à restaurer : à l'ouverture d'une zone en cours d'exécution, et au démarrage pour une application de zone sans documents enregistrés. La bascule vers une zone déjà ouverte, y compris le passage via la question, ne la rouvre pas et laisse la page d'accueil intacte ; « Ouvrir en plus » l'ouvre en revanche comme à la première ouverture, page d'accueil comprise.

La désignation appartient à la zone et voyage avec son dossier. Si le fichier est renommé ou déplacé dans l'application, la désignation suit ; s'il quitte la zone, elle est abandonnée. Si elle ne pointe nulle part, la zone s'ouvre normalement et l'application le signale — une zone sans page d'accueil se comporte comme auparavant.

## Espaces de travail

Un **espace de travail** est une application nommée et enregistrée durablement : il comprend toutes ses fenêtres avec les volets, les onglets et leurs réglages d'affichage, les groupes d'onglets, une éventuelle liaison de zone et les brouillons non enregistrés. Un espace de travail ouvert maintient son état à jour **automatiquement**, sans étape d'enregistrement manuelle ; à la réouverture, le travail reprend exactement au dernier état. Accès : le sous-menu « Fichier → Espaces de travail » avec la liste de tous les espaces de travail (le point de couleur indique aussi l'état : plein = ouvert, anneau = fermé) et les quatre actions en dessous ; les mêmes actions sont disponibles comme commandes dans la palette de commandes.

**La liste nomme le dossier lié.** Si un espace de travail est lié à un dossier, son entrée se lit sur une seule ligne : « Nom — nom du dossier ». Seul le nom du dossier est indiqué, pas le chemin entier : une étiquette de menu tient sur une ligne, et un chemin complet ferait éclater toute largeur de menu utilisable — c'est la gestion qui le montre. Un espace de travail **sans** liaison ne porte que son nom, sans séparateur et sans marque de remplacement. Les parties très longues sont raccourcies partie par partie, afin qu'un nom long ne prenne pas la place du nom de dossier. La liaison est seulement affichée ; elle ne peut être ni établie ni levée, ni ici ni dans la gestion.

**Zone et espace de travail sont deux choses différentes :** une *zone* lie une application à un **dossier** et délimite son espace de travail (voir plus haut). Un *espace de travail* est une **collection de fenêtres** nommée et réouvrable, autrement dit un état de travail enregistré. Les deux se combinent : un espace de travail dont l'application a lié une zone emporte cette liaison dans son enregistrement.

**Couleur de la barre de titre :** les fenêtres d'un espace de travail ouvert portent sa couleur dans la barre de titre — une variante vive dans le thème clair, une variante pastel de la palette dans le thème sombre, chacune avec une couleur de texte de titre assortie. La coloration suit le cycle de vie : elle apparaît à l'ouverture, change aussitôt avec la couleur dans la gestion, disparaît à la fermeture ou à la suppression, et cesse à la désactivation de l'extension « Espaces de travail ». Elle nécessite Windows 11 et ne s'applique donc pas sous Linux ; sans cette prise en charge, la barre de titre standard demeure et l'application n'en est pas affectée. L'espace de travail lui-même, sa pastille de couleur dans le menu et la gestion, ainsi que le titre de la fenêtre restent inchangés sur chaque plateforme.

### Cycle de vie

- **Créer :** « Enregistrer comme espace de travail… » nomme l'application en cours avec toutes ses fenêtres (le dialogue demande le nom et la couleur ; les couleurs proviennent de la palette de huit couleurs des groupes d'onglets). « Nouvel espace de travail… » crée un espace de travail vide et ouvre aussitôt sa première fenêtre.
- **Ouvrir :** un clic sur une entrée de la liste restaure toutes les fenêtres au dernier état. Le même espace de travail n'est jamais ouvert deux fois ; s'il est déjà ouvert, le focus passe à sa fenêtre active la plus récente.
- **Fermer :** « Fermer l'espace de travail » (ou la fermeture de la dernière fenêtre) fige l'état et ferme toutes les fenêtres de l'espace de travail. Les modifications non enregistrées de fichiers nommés passent par les demandes d'enregistrement habituelles ; une annulation arrête la fermeture. Les onglets sans titre non enregistrés rejoignent l'enregistrement sans demande et reviennent à la prochaine ouverture de l'espace de travail.
- **Renommer et couleur :** à tout moment via « Gérer les espaces de travail… » ; le titre de la fenêtre suit immédiatement.
- **Supprimer :** après confirmation, retire uniquement l'enregistrement, jamais les fichiers Markdown. Un espace de travail actuellement ouvert n'est pas fermé pour autant ; il continue comme application ordinaire sans nom, et ses brouillons encore enregistrés passent dans la réserve générale de brouillons.

### Gestion

« Gérer les espaces de travail… » ouvre la page **« Espaces de travail »** dans un onglet propre. Elle affiche une ligne par espace de travail : à gauche le point de couleur, qui indique aussi l'état, à côté le nom en gras, pour un espace de travail lié à un dossier le **chemin complet** de celui-ci en dessous, et tout en bas l'état (ouvert ou fermé) et le moment de la dernière ouverture. Le nom et le chemin figurent toujours en entier ; ce qui ne tient pas sur une ligne passe à la ligne. À droite se trouvent les actions **Ouvrir**, **Renommer et couleur…** et **Supprimer** ; lorsque la page est étroite, par exemple dans une fenêtre étroite ou à côté d'une barre latérale ouverte, elles passent sous les indications. Avec de nombreux espaces de travail, la page défile verticalement ; sans espace de travail, elle affiche à la place de la liste un avis indiquant qu'aucun n'a encore été créé. La page ne nomme pas le livre ni la bibliothèque d'un espace de travail ; ils figurent, avec toutes les autres indications, sur la page [My Extended Memory](my-extended-memory.md).

**Chaque action prend effet aussitôt.** La page ne connaît aucune étape pour appliquer ou annuler, ni de boutons pour cela ; on la ferme par son onglet. « Renommer et couleur… » ouvre la petite fenêtre du nom et de la couleur au-dessus de la page, « Supprimer » demande d'abord confirmation. Si un espace de travail change pendant que la page est ouverte — même depuis une autre fenêtre —, elle affiche le nouvel état sans que vous ayez à la rouvrir.

**C'est ici aussi que l'ordre se règle.** Chaque ligne porte deux boutons fléchés, « Déplacer vers le haut » et « Déplacer vers le bas » ; chaque clic déplace l'entrée d'une position. Le nouvel ordre s'applique **aussitôt**, et de même dans le sous-menu « Fichier → Espaces de travail » ; il est enregistré immédiatement et survit à la fermeture de la page comme au redémarrage de l'application — il n'y a pas d'étape de confirmation. À la première entrée, « vers le haut » est estompé, à la dernière « vers le bas » ; les boutons restent en place, afin qu'un deuxième clic au même endroit de l'écran signifie encore la même chose. Les deux chemins sont accessibles au clavier, et après le déplacement le focus reste sur l'entrée déplacée — un espace de travail traverse ainsi la liste en plusieurs frappes. Le glisser-déposer à la souris n'est pas prévu.

Un espace de travail nouvellement créé s'ajoute à la **fin**. Il n'existe pas de tri par nom, par état ou par dernière ouverture : il y a exactement un ordre, et c'est celui que vous avez défini.

**La page figure au plus une fois par fenêtre.** Choisir de nouveau « Gérer les espaces de travail… » ramène au premier plan la page déjà ouverte au lieu d'en ouvrir une deuxième. Comme les paramètres et My Extended Memory, elle ne revient **pas** avec la session : après un redémarrage, rouvrez-la au besoin par l'élément de menu ou la palette de commandes.

**Si l'extension « Espaces de travail » est désactivée pendant que la page est ouverte,** la page reste ouverte et affiche un avis à la place de la liste ; aucune action n'est alors utilisable. Les espaces de travail restent enregistrés, et après la réactivation la liste est de nouveau là, sans que vous ayez à rouvrir la page.

### Restauration de session et cas limites

Avec la restauration de session active, le prochain démarrage ramène les applications sans nom **et** tous les espaces de travail ouverts au moment de la fermeture. Si la restauration est désactivée, une fenêtre vide s'ouvre comme d'habitude ; les enregistrements restent intacts et peuvent être ouverts à tout moment depuis le sous-menu. Si le dossier de zone lié d'un espace de travail manque à l'ouverture, un avis s'affiche et l'ouverture n'a pas lieu ; l'enregistrement reste inchangé.

La fonction peut être désactivée en tant qu'extension « Espaces de travail » : le sous-menu et les commandes disparaissent alors, la page « Espaces de travail » ne peut plus être ouverte, et une page déjà ouverte affiche un avis à la place de la liste (voir « Gestion »), tandis que les enregistrements et les espaces de travail ouverts restent intacts ; à la réactivation, tout est là, inchangé.

## Position de lecture

Chaque document s'ouvre à l'endroit où vous l'avez quitté en dernier. La première ligne visible et le curseur sont mémorisés. C'est le même endroit dans chaque vue : si vous passez de la vue rendue à la vue source ou au mode direct, la même ligne se trouve en haut, et il en va de même au retour. Si vous passez d'un document ouvert à un autre, le curseur revient lui aussi à sa place. Il n'y a rien à régler.

L'endroit est mémorisé dès que vous marquez une courte pause, et au plus tard à la fermeture de l'onglet, de la fenêtre ou de l'application. Il survit à un redémarrage : les onglets restaurés au démarrage s'ouvrent eux aussi à leur endroit, et si la restauration de session est désactivée, un document s'ouvre à son endroit la prochaine fois que vous l'ouvrez. Un signet ouvre un document fermé à son endroit ; si le document est déjà ouvert, il passe au premier plan et reste là où il est.

**Une cible visée a la priorité.** Si vous ouvrez un document avec une cible précise, il s'ouvre à la cible et non à l'endroit mémorisé : par un lien vers un titre ou un bloc, un résultat de recherche, une entrée du panneau « Rétroliens », un rappel ou un résultat de tâche avec une ligne.

**Limites :**

- Si un document est devenu plus court entre-temps, il s'ouvre à sa fin.
- Les 500 documents lus le plus récemment sont mémorisés ; un document qui n'a pas été lu depuis longtemps recommence en haut.
- Si vous renommez un document dans l'application, y compris avec ses sous-pages, il conserve son endroit ; il en va de même lorsque l'application déplace elle-même un fichier. S'il est renommé ou déplacé en dehors de l'application, il recommence en haut.
- Les documents sans titre, les pages du manuel et les pages système comme les paramètres n'ont pas de position de lecture.
- L'application conserve les endroits dans ses propres données, pas dans le document ; les documents eux-mêmes restent inchangés.

Comment revenir à l'endroit précédent après un saut est décrit dans la section « Précédent et suivant » de la page [Liens](linking.md).
