# Division des grands documents

Les documents très volumineux sont divisés en plusieurs fichiers lors de l'enregistrement et réunis en un seul document à l'ouverture. Dans l'onglet, vous travaillez comme d'habitude : vous voyez un texte continu, l'annulation franchit les limites et la recherche trouve le document dans son ensemble.

La raison est la maniabilité. Un document qui dépasse une certaine taille rend le passage en mode édition laborieux. La division garde chaque fichier maniable sans vous imposer de limite de taille.

## Quand la division a lieu

La division a lieu à l'**enregistrement**, dès que le document dépasse environ un mégaoctet. L'affichage et la lecture ne sont jamais concernés.

La première division d'un document est annoncée. Vous pouvez la refuser : le fichier reste alors entier et l'onglet passe en lecture seule jusqu'à la prochaine ouverture. Une fois les parties créées, les suivantes s'ajoutent sans question.

Si l'enregistrement automatique s'exécute en arrière-plan, rien n'est divisé sans être demandé. L'onglet reste simplement modifié jusqu'à ce que vous enregistriez une fois manuellement et répondiez à la question.

Un **workflow** continue d'écrire non divisé un document ordinaire qui atteint pour la première fois la taille de division, sans question ; il est divisé au prochain enregistrement manuel avec l'annonce habituelle (page [Workflows](workflows.md), section « Commandes de texte et fichiers de la base de données »).

**Pour les tables de base de données, tout cela fonctionne un peu différemment.** Un fichier de table de la [base de données](database.md) est un stockage technique et non votre texte : il est divisé dès environ 0,7 Mo, la coupure se situe entre deux enregistrements au lieu de précéder un titre, et rien n'est annoncé — ce fichier n'a jamais été un endroit où vous travaillez à la main. Tout le reste de cette page s'y applique sans changement, à une exception près : une recherche portant sur la zone prend un fichier de table sans ses enregistrements, quelle que soit la partie où ils se trouvent. S'y ajoute ceci : un fichier qui porte seulement le nom d'une partie bloque les modifications d'une table répartie tant que la situation n'est pas réglée (page [Base de données](database.md), section « Répartition des grands ensembles de données »).

## Où la coupure est faite

La coupure se fait uniquement avant un **titre des deux premiers niveaux**, c'est-à-dire avant une ligne commençant par un ou deux croisillons :

```markdown
# Premier chapitre

Texte …

## Une section
```

Ainsi, aucune construction ne franchit jamais une limite : aucun bloc de code, tableau, liste ou encadré n'est coupé en deux. Les titres à l'intérieur d'un bloc de code ou d'une citation ne comptent pas comme point de coupure.

**S'il n'existe aucun titre de ce type, rien n'est divisé.** Un document très volumineux sans titres reste un seul fichier ; la barre d'état vous indique une fois pourquoi. Ce prix est assumé : couper à un endroit quelconque tomberait au milieu d'un texte formant un tout.

## Comment les parties sont nommées

Le premier fichier conserve le nom du document tel quel. Les parties suivantes portent le même nom avec un complément :

```text
Carnet de voyage.md
Carnet de voyage•part-00002.md
Carnet de voyage•part-00003.md
```

Le séparateur est la **puce** `•`. Il est volontairement différent de celui des [sous-pages](subpages.md), qui utilisent la barre de division `∕` : une partie n'est pas une sous-page, et les deux doivent se distinguer au premier coup d'œil.

Si le dossier contient déjà un fichier dont le nom correspond à une partie mais qui n'appartient pas à ce document, la **première division** ne le remplace jamais. Le document reste alors entier dans son fichier, et la barre d'état vous en indique une fois la raison. Un workflow écrit lui aussi le document sans le diviser dans ce cas, sans avertissement. Une fois l'autre fichier renommé ou déplacé, l'enregistrement suivant divise comme d'habitude. Si le document est déjà divisé et qu'un tel fichier occupe le nom de sa partie suivante, l'enregistrement est refusé. Le message nomme le fichier, rien n'est écrit, et votre texte reste dans l'onglet.

Chaque fichier de partie est un fichier Markdown ordinaire, lisible en lui-même. Son en-tête contient une ligne technique qui note son appartenance et sa position :

```yaml
doc-part: v1|2|Carnet de voyage
```

Cette ligne est l'information qui fait foi sur ce qui va ensemble, et non le nom du fichier. Déplacez un fichier de partie dans un autre dossier et le document ne le retrouvera plus.

## Ce que vous en voyez dans le programme

Peu de choses, et c'est voulu :

- **L'onglet et l'éditeur** montrent un document continu.
- **La liste de fichiers de la zone** ne montre que le document, pas ses parties.
- **La recherche** signale un résultat d'une partie ultérieure comme résultat du document ; le saut l'ouvre à l'endroit trouvé.
- **Le renommage, le déplacement et la suppression** emmènent toutes les parties, y compris lors du déplacement d'un fichier de chapitre dans un livre et dans un workflow. Si la cible contient déjà un fichier portant le nom du document ou de l'une de ses parties, l'opération est refusée, et aucun fichier ne bouge. Le message nomme le fichier qui occupe le nom. Il peut s'agir d'une partie restante d'un document divisé supprimé auparavant ; renommer ou déplacer ce fichier, ou le supprimer s'il n'est plus utile, règle le problème. Un fichier situé à côté du document et qui porte seulement le nom d'une de ses parties arrête lui aussi le renommage et le déplacement, même si le document n'est pas divisé : le message le nomme, et aucun fichier ne bouge. Si une partie reste en place lors de la suppression, le message la nomme.
- **Les requêtes** avec `LIST` ou `TABLE` et l'instantané de données des blocs de script présentent le document sur une seule ligne, avec les mots-clés et les liens de toutes les parties ; la taille et la date de modification valent pour le document entier.
- **Les rétroliens** nomment un lien provenant d'une partie ultérieure sous le nom du document. Un clic sur ce lien ou sur le texte d'une tâche dans une requête ouvre le document à l'endroit trouvé, sans second onglet.
- **L'en-tête du premier fichier** porte la ligne d'appartenance. Elle est la trace visible de la division et apparaît aussi dans les propriétés.

Dans le gestionnaire de fichiers de votre système, vous voyez toujours les parties : ce sont de vrais fichiers dans votre dossier.

## Lorsqu'une partie manque

Si une partie manque à l'ouverture, parce qu'elle a été supprimée, déplacée ou pas encore synchronisée, le document s'ouvre **en lecture seule** et nomme la position manquante. L'enregistrement est bloqué tant que la lacune subsiste : écrire à partir du texte incomplet perdrait définitivement la partie absente.

Récupérez d'abord le fichier manquant, depuis la corbeille ou une sauvegarde, et remettez-le dans le dossier du document. À la prochaine ouverture, le document sera complet et modifiable, sans que vous ayez à réinitialiser quoi que ce soit.

Ce n'est que si le fichier est définitivement perdu qu'un fichier de remplacement vide est utile. Copiez auparavant tous les fichiers du document à titre de sauvegarde, y compris le fichier compagnon `.mdd`. Créez ensuite un fichier texte portant le nom de la partie manquante et ne contenant que le frontmatter avec la ligne d'appartenance. Pour la deuxième partie de `Carnet de voyage.md`, il s'appelle `Carnet de voyage•part-00002.md` et a ce contenu :

```yaml
---
doc-part: v1|2|Carnet de voyage
---
```

Pour une autre partie, son numéro remplace le `2` : dans le nom du fichier toujours sur cinq chiffres, donc `part-00012` pour la douzième partie, et dans la ligne comme simple nombre, donc `12`. À la prochaine ouverture, le document sera de nouveau modifiable ; seul le texte de la partie perdue y manquera. Laissez le fichier compagnon à sa place : il contient aussi l'historique, la note et les propriétés de bloc du document.

Si le dossier contient un fichier qui porte le nom d'une partie mais n'a pas de ligne d'appartenance correspondante, l'application le laisse de côté et le nomme à l'ouverture. S'il s'agit du dernier fichier, le document reste modifiable ; s'il manque ainsi une partie au milieu, il s'ouvre en lecture seule. Si le fichier n'appartient pas au document, renommez-le ou déplacez-le ; s'il en fait partie, rétablissez la ligne d'appartenance dans son en-tête ; le message donne la ligne exacte.

Si une partie a été **modifiée** en dehors de l'application, l'enregistrement signale un conflit et n'écrase rien.

## Enregistrer sous et copies autonomes

**« Enregistrer sous… »** fait d'un document divisé un fichier autonome : il contient le texte entier, mais aucune ligne d'appartenance, et n'appartient donc plus à l'original. Ce que vous y modifiez et enregistrez ensuite laisse tous les fichiers de l'original inchangés. Si vous choisissez comme cible le fichier du document lui-même, la commande agit comme « Enregistrer ». Si la cible appartient à un autre document divisé, l'application ne le remplace pas ; un message l'indique, et la boîte de dialogue d'enregistrement réapparaît.

Si une partie manquait déjà à l'ouverture, « Enregistrer sous… » n'écrit rien et nomme la partie manquante. Si une partie ne disparaît qu'après l'ouverture complète du document, le texte de l'onglet est encore entier : « Enregistrer sous… » à un autre emplacement le sauvegarde alors comme document autonome, même si l'enregistrement a été refusé auparavant.

L'export en Markdown portable, un nouveau fichier créé à partir d'un modèle lui-même divisé et un document divisé rangé comme pièce jointe naissent eux aussi autonomes et avec le texte entier. S'il manque alors une partie, aucun fichier n'est créé.

## Réunir les parties

L'entrée de menu **Fichier → Autres fonctions de fichier → Réunir les parties…** refait un fichier unique à partir des parties et supprime les fichiers de partie. Cela n'a lieu que sur cette demande, jamais de soi-même.

Si le document réuni dépasse le seuil, la commande avertit au préalable : le prochain enregistrement le diviserait immédiatement de nouveau. Aucun contenu n'est perdu, mais la commande resterait sans effet durable.

S'il manque une partie, la commande refuse de s'exécuter : elle supprimerait les parties restantes et rendrait la perte définitive.
