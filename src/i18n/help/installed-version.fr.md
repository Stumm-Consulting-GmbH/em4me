# Version installée

EM4me existe en version installée et en version portable. La version installée est mise en place sous Windows par l'assistant d'installation `EM4me-<Version>-Setup.exe`. Elle apparaît ensuite dans la liste des programmes de Windows, dans le menu Démarrer et sous forme de raccourci sur le bureau. Ce que la version sans installation fait autrement est décrit à la page [Version portable](portable-version.md).

## Installer

L'assistant d'installation guide à travers ses pages dans cet ordre :

1. **Pour qui l'installation a lieu :** uniquement pour vous ou pour tous les utilisateurs de l'ordinateur.
2. **Dossier de destination :** l'assistant propose un dossier ; vous pouvez en choisir un autre.
3. **Association de fichiers :** le choix d'ouvrir ou non les fichiers Markdown avec EM4me (section « Association de fichiers »).
4. **Installation :** c'est seulement à ce moment que l'assistant copie le programme et établit l'association, si elle a été choisie.
5. **Fin :** la dernière page permet de démarrer EM4me aussitôt.

## Association de fichiers

La page **« Association de fichiers »** apparaît après le choix du dossier de destination et avant l'étape d'installation. Elle nomme les extensions de fichier `.md`, `.markdown`, `.mdown` et `.mkd` et porte l'interrupteur **« Enregistrer EM4me pour les fichiers Markdown »**, qui est présélectionné. La page apparaît dans la langue de l'assistant d'installation si celle-ci est l'allemand, l'anglais, l'espagnol, le français ou l'italien, et en anglais pour toute autre langue.

- **Interrupteur activé :** EM4me est inscrit comme programme d'ouverture pour ces quatre extensions et apparaît en outre dans leur liste « Ouvrir avec ». Un double-clic sur un fichier Markdown dans le gestionnaire de fichiers l'ouvre alors dans EM4me. L'association prend effet immédiatement, sans nouvelle connexion.
- **Interrupteur désactivé :** l'assistant n'établit aucune association. Les fichiers Markdown continuent de s'ouvrir avec le programme qui en était chargé jusque-là ; dans EM4me, vous les ouvrez via « Fichier → Ouvrir un fichier… ».

L'association ne vaut que pour le compte Windows sous lequel s'exécute l'assistant d'installation, même si EM4me est installé pour tous les utilisateurs ; c'est en général l'utilisateur connecté.

## Installation par-dessus une version antérieure

Si vous installez une nouvelle version par-dessus une version déjà installée, l'assistant affiche le choix du dossier de destination, comme lors d'une première installation. La page « Association de fichiers » apparaît elle aussi de nouveau, avec l'interrupteur présélectionné, et son choix vaut pour la nouvelle version :

- Si l'interrupteur reste activé, l'association existe ensuite comme auparavant.
- Si vous le désactivez, il n'existe ensuite plus aucune association d'EM4me. L'assistant ne retire que ce qu'EM4me a lui-même inscrit, selon les mêmes règles que lors de la suppression (section « Supprimer EM4me »).

Vos paramètres sont conservés lors d'une installation par-dessus une version antérieure.

## Modifier l'association plus tard

Le choix fait à l'installation peut être modifié à tout moment dans Windows, sans réinstaller EM4me :

- **Pour tous les fichiers d'une extension :** dans les paramètres de Windows, sous **« Applications → Applications par défaut »**. Vous y choisissez, pour une extension comme `.md`, le programme qui doit l'ouvrir, par exemple EM4me ou un autre.
- **Pour un seul fichier :** dans le gestionnaire de fichiers, via le menu contextuel du fichier, **« Ouvrir avec »**. Si l'installation a inscrit EM4me, il figure dans cette liste.

## Supprimer EM4me

EM4me se supprime via la liste des programmes de Windows. La désinstallation ne retire alors que ses propres entrées de l'association de fichiers :

- Le choix par défaut d'une extension n'est vidé que s'il pointe encore vers EM4me. Si vous avez entre-temps choisi un autre programme par défaut, ce choix est maintenu.
- Les entrées des autres programmes dans la liste « Ouvrir avec » sont conservées.

Vos paramètres et vos documents sont conservés lors de la suppression d'EM4me. Les paramètres se trouvent dans le profil utilisateur ; une installation ultérieure continue de les utiliser.

## La version portable

La version portable n'établit aucune association de fichiers et n'apparaît pas dans la liste des programmes de Windows. Détails à la page [Version portable](portable-version.md).
