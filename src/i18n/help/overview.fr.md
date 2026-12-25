# Manuel

![EM4me](../assets/em4me-logo.svg)

_extended memory for me_

Bienvenue dans le manuel d'EM4me. Cette page d'aperçu est le point d'entrée ; chaque section s'ouvre dans son propre onglet et se comporte comme n'importe quel autre onglet — déplacez-le, placez-le dans la deuxième colonne ou gardez-le ouvert à côté de votre travail.

**Première visite ?** La visite guidée parcourt onze étapes dans le programme en cours d'exécution : elle montre ce qui distingue cette application et désigne à chaque fois l'élément d'interface concerné. Elle démarre d'elle-même au premier lancement ; ensuite, « Aide → Visite guidée » la relance, et elle peut être interrompue à tout moment. Le manuel répond aux questions précises qui viennent ensuite.

## Référence

- [Utilité et façons de travailler](benefits.md) — à quoi sert l'application : les façons de travailler, de l'onglet à l'étagère, et l'étendue du langage Markdown.
- [Fonctionnalités](functions.md) — toutes les fonctionnalités de l'application sous forme de tableau : ce qu'elles font et comment y accéder.
- [Raccourcis clavier](shortcuts.md) — les raccourcis actuellement actifs, y compris vos propres réaffectations.

## Écrire en Markdown

- [Bases de Markdown](markdown-basics.md) — le cœur Markdown : titres, emphase, listes, tableaux, liens, plus les spécificités CommonMark.
- [Menu contextuel de l'éditeur](context-menu.md) — mettre en forme par clic droit : structure du menu, sémantique de sélection, bascules avec coches, lecture seule et mode direct.
- [Barre de format](toolbar.md) — mettre en forme par bouton : visibilité en mode édition, affichage de l'état, menu Titre, grille de tableau, affectation personnalisée.
- [Constructions de bloc](blocks.md) — callouts, conteneurs personnalisés, listes de définitions, blocs de lignes, notes de bas de page, bloc table des matières.
- [Constructions en ligne](inline.md) — surlignage, indice/exposant, soulignement, spoiler, Critic Markup, spans et abréviations.
- [Images](images.md) — syntaxe des images, tailles, figures implicites, agrandir une image.
- [Pièces jointes](attachments.md) — coller et glisser des fichiers : emplacement et réglage, nommage, ouverture dans le programme par défaut.
- [Mathématiques et diagrammes](math-diagrams.md) — formules KaTeX, diagrammes Mermaid, blocs de code avec coloration syntaxique.
- [Emoji](emoji.md) — fonctionnement des shortcodes et sélection de codes.
- [Perspective Table](perspective-table.md) — tableaux avec cellules-bloc multilignes : syntaxe, exemples, tri, export.

## Tâches, rendez-vous et temps

- [Listes de tâches](tasks.md) — listes de tâches avec statuts standard et étendus.
- [Rappels](reminders.md) — moments de notification sur les tâches avec ⏰ : dialogue de notification et de rattrapage dans toutes les fenêtres avec la provenance, liste des rappels ; l'annonce ne fonctionne que lorsque l'application est ouverte.
- [Événements](events.md) — rendez-vous, anniversaires et commémorations dans le document : bloc d'événements avec écarts de temps échelonnés, jalons, filtres et quatre vues, agrégation via le frontmatter, liens.
- [Systèmes de calendrier](custom-calendars.md) — chronologies librement définissables par zone : blocs avec calendriers parallèles, niveaux avec cinq types de relation, époques, conversion, modèles fournis, syntaxe de valeur dans le document et sélecteur.

## Métadonnées, données et requêtes

- [Frontmatter et propriétés](frontmatter.md) — métadonnées YAML et barre Propriétés.
- [Profils de propriétés](property-profiles.md) — définitions de champs centralisées avec type, plage de valeurs et valeur par défaut : fichiers de profil, association par champ, étiquette et dossier, profil standard, héritage entre profils, réservoirs de valeurs par note et requête, symbole du profil sur le document, effet dans les deux éditeurs de propriétés.
- [Propriétés de bloc](block-properties.md) — propriétés typées par ancre de bloc : panneau qui suit le curseur, données orphelines, renommage d'ancres, indicateur sur le bloc.
- [Requête Perspective](frontmatter-query.md) — listes et tableaux dynamiques de fichiers, blocs, tâches et enregistrements : langage à clauses, sources avec l'exclusion des modèles, champs de fichier, le niveau enregistrement avec la liaison par les champs de référence et les hiérarchies, fonctions, tri, regroupement et agrégation avec `GROUP BY` et `HAVING`, multi-colonnes, forme de présentation avec l'arbre et les graphiques, export.
- [Tableaux de bord](dashboards.md) — tuiles de résultats de requête en rangées : filtres en tête avec espaces réservés dans les requêtes, chiffre clé, liste, tableau, barres, secteurs et texte, largeurs en douzièmes, tuile avec fichier de requête, lignes de commentaire, remarques et tuiles d'erreur, vues, impression et export, distinction avec la vue « Tableau de bord » des événements.
- [Perspective Datatable](datatable.md) — table de données typée avec fonctions de calcul : types de colonnes, agrégats, colonnes calculées, édition en grille, tri et filtrage.
- [Bibliothèque de formules](formula-library.md) — des formules prêtes à l'emploi pour chaque endroit qui calcule : humidité et point de rosée, mathématiques financières, pourcentages, conversion d'unités, indice de masse corporelle et constantes physiques, chacune avec valeurs, unités, exemple, source et domaine de validité, ainsi que les fonctions de base et constantes du noyau et l'interrupteur de l'extension.
- [Graphiques de tables](charts.md) — les valeurs d’une table de données en courbes, en barres, en secteurs ou en anneau : nom de la table, indications du bloc, séries de données issues des colonnes ou des lignes, table dans un autre document, avis, couleurs, impression et export.
- [Base de données](database.md) — des tables avec leur propre fichier : définition dans le frontmatter, huit types de colonne avec indications propres au type, étiquettes en plusieurs langues, identifiant d'enregistrement avec clé fonctionnelle, les relations entre tables avec protection contre la suppression, les règles de contrôle et la modification sous condition, la fiche d'identité de la base de données, les enregistrements dans le bloc de données ainsi que leur affichage, leur trouvabilité par la recherche, les liens et les requêtes, le fichier de requête comme requête nommée, le formulaire pour créer, modifier et supprimer des enregistrements isolés ainsi que le formulaire comme fichier, le formulaire de liste pour la saisie de nombreux enregistrements dans une grille et les autorisations par des rôles dans la fiche d'identité, la sauvegarde par l'application, les justificatifs de modification et les verrous, le contrôle de cohérence de l'ensemble des données et l'utilisation des tables et des enregistrements, la répartition des grands ensembles sur plusieurs fichiers, la forme en fichier de fiches avec un document propre par enregistrement, la zone en tant que base de données avec sa vue d'ensemble et sa section des requêtes, la désactivation de la base de données, la modification des champs après coup avec le niveau du schéma, l'export et l'import en fichier CSV, le passage de la table de données à la table de base de données, le changement de la forme de stockage et la transmission en paquet avec l'import et la mise à jour.
- [Blocs de script](scripts.md) — JavaScript dans le document : bac à sable isolé, modèle de confiance désactivé par défaut, API pq en lecture seule avec fonctions de données, de sortie et d'aide, exemples.

## Relier et organiser

- [Liens](linking.md) — liens wiki, ancres, incorporations, tags et autocomplétion.
- [Sous-pages](subpages.md) — hiérarchie de pages via les noms de fichiers : séparateur ∕ (U+2215), liens relatifs, fil d'Ariane et renommage en cascade.
- [Division des grands documents](document-parts.md) — les documents très volumineux résident dans plusieurs fichiers et sont traités comme un seul : seuil, coupure aux titres, nommage avec • (U+2022), parties manquantes et réunion.
- [Vue graphe](graph.md) — relations de liens sous forme de graphe interactif : graphe de la zone en onglet, graphe du fichier en panneau avec profondeur et direction.
- [Signets](bookmarks.md) — mémoriser des fichiers en deux sections : signets généraux et de zone avec chemins relatifs, création, conversion, ordre.
- [Modèles](templates.md) — appliquer des modèles Markdown : dossier de modèles avec priorité de zone, exclusion des modèles hors des requêtes, espaces réservés avec dialogues, cible du curseur, règles de dossier.
- [Journaux](journals.md) — documents périodiques par zone : étagères et granularités, schémas de dossier et de nom, panneau calendrier, bloc de navigation, propriétés de date automatiques.
- [Livres](books.md) — plusieurs fichiers comme un livre à l'ordre de lecture déclaré : dossier du livre avec fichier compagnon, table des matières et entretien de la structure, lecture au-delà des limites de chapitre, déplacement avec mise à jour, réparation des chapitres manquants, paramètres du livre et de la bibliothèque avec leurs informations propres.
- [Applications, fenêtres et zones](apps-windows.md) — démarrage multiple, gestion des fenêtres et systématique des titres.
- [My Extended Memory](my-extended-memory.md) — une vue commune sur les espaces de travail, zones, livres et bibliothèques ajoutés par vos soins : ajout depuis une proposition ou un dialogue de dossier, chiffres clés avec leur état, vue de détail par type de conteneur, accès à l'export et à l'import de votre propre installation.
- [Historique du document](history.md) — enregistrer les modifications : fichier compagnon Markdown-Data, réglages sur trois niveaux, comparer et restaurer des révisions.
- [Notes du document](notes.md) — une note par document : panneau de barre latérale avec aperçu commutable, enregistrement automatique dans le fichier compagnon, distinction avec l'historique.

## Interface, outils et extensions

- [Vues et affichage](views-display.md) — vues par onglet et apparence de l'application : les huit vues dont le mode direct, l'affichage de l'éditeur, thème et mode focus, zoom, largeur du contenu et polices, barre d'état, paramètres, langue et barre de menus.
- [Vue carte mentale](mindmap.md) — les titres et les listes d'un document sous forme de carte : position de la racine dans cinq directions, repli, zoom, notes sur le nœud, saut vers la source, recherche dans la carte, valeur par document.
- [Surface Canvas](canvas.md) — des cartes et des connexions disposées librement sur une surface dans le document : créer une surface, la vue canevas, les onglets de plusieurs surfaces, manipuler cartes et connexions, le bloc hors de la vue, le format de stockage.
- [Tableau Kanban](kanban.md) — les tâches d'un document en tableau : créer et convertir un tableau, manipuler colonnes et cartes, déplacer à la souris, la colonne qui marque comme terminé, échéances et tags sur la carte, la limite par colonne, l'archive, le filtre des cartes, les paramètres du tableau, la note créée à partir d'une carte, les informations de la note liée, les liens et la date sur la carte, le format d'enregistrement, la distinction d'avec la requête de tâches.
- [Présentation](presentation.md) — un document comme suite de diapositives : indicateur et règle de séparation, clés de pilotage dans l'en-tête, trois thèmes et valeurs propres, image d'arrière-plan et partage en deux, numéro de page, en-tête et pied de page, indications par diapositive et séparation aux titres, thèmes propres et boîte de dialogue de mise en forme, notes de l'orateur, la vue Diapositives, vue d'ensemble des diapositives, diaporama en plein écran, dévoilement des listes, diaporama dans une fenêtre séparée et mode présentateur, export en PDF et en pages HTML avec notes au choix, en fichier PowerPoint toujours avec les notes et en images, compatibilité avec d'autres outils.
- [Barre latérale](sidebar.md) — organiser les panneaux : côté, ordre, groupes d'onglets, largeurs.
- [Jeux de couleurs](color-schemes.md) — couleurs via des emplacements nommés : affectation par mode, jeux personnels comme copies, aperçu en direct, limites.
- [Outils](tools.md) — linter Markdown, recherche avec regex, rechercher et remplacer, éditeur de tableaux.
- [Placement des commandes](command-placement.md) — les commandes comme accès personnalisés durables : boutons de barre d'état, liste de masquage, entrées de menu contextuel, macros.
- [Workflows](workflows.md) — des manipulations récurrentes sous forme de fichier Markdown à commandes fixes : structure et lignes de commande, vérification avant exécution, les commandes pour les fichiers, le contenu et l'application, commandes d'entretien, sources et espaces réservés, moyens de lancement, conditions et répétitions, étape de script, commandes de base de données, commandes de texte et fichiers de la base de données, planification et armement, événements, dossier de workflows et menu, workflows des zones liées, état d'exécution avec journal et page Exécutions des workflows, limites.
- [Extensions](extensions.md) — activer ou désactiver les fonctions individuellement : catégories, modes de travail y compris les modes personnalisés, dépendances, effet de l'état désactivé.
- [Exporter et importer les paramètres](setup-exchange.md) — emporter sa propre installation : choix des types de données jusqu'aux blocs de calendrier individuels, structure du fichier d'échange, aperçu avant la reprise, fusion avec les valeurs existantes, compatibilité des versions.
- [Votre propre langue d'interface](custom-locale.md) — traduire l'interface soi-même : télécharger le modèle, le traduire dans son propre éditeur, le charger et le vérifier, le choisir, repli sur l'anglais, mise à jour et suppression, dépôt du fichier de langue.
- [Version installée](installed-version.md) — EM4me avec l'assistant d'installation : les pages de l'assistant, l'association de fichiers comme choix avant l'installation, installation par-dessus une version antérieure, modifier l'association plus tard dans Windows, suppression.
- [Version portable](portable-version.md) — EM4me sans installation : démarrer le fichier du programme, le dossier de données à côté et son transport, emplacement des données sous « Aide → À propos… », premier démarrage et transport de sa propre configuration, comportement à un emplacement sans droits d'écriture, ce qui reste sur l'ordinateur, différences avec la version installée.
- [Créer des extensions](extensions-dev.md) — développer ses propres extensions externes : manifeste, API d'extension, exemple de référence, consignes de sécurité.

## Conseils d'utilisation

- Toutes les pages du manuel sont en lecture seule ; les vues (Rendu, Partagé, Source, Direct et Carte mentale) restent librement sélectionnables.
- La **vue partagée** montre la source Markdown et le rendu côte à côte — idéal pour comparer les exemples de syntaxe des pages thématiques avec leur résultat.
- La **table des matières** dans la barre latérale permet de naviguer dans une page ; la **recherche plein texte** (défaut `Ctrl+F`) la parcourt.
- Lors d'un changement de langue dans la barre d'état, les pages du manuel ouvertes changent immédiatement.
- Les nouveautés, la feuille de route et la version actuelle se trouvent sur le site du produit [em4me.ch](https://em4me.ch/fr/). Le lien s'ouvre dans le navigateur par défaut.
