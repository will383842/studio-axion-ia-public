# L'ancienne face caméra animée : ce qui marche, ce qui reste à l'ancien

Pour qui allumera le générateur face caméra unique. Le détail, fichier par fichier, est dans `SORTS-ANIMEE.json`. La garde `tests/facecam/sorts-animee.test.ts` refuse un fichier qui cite l'ancien format sans sort écrit.

## Les trois sorts

| Sort | Veut dire |
|---|---|
| `ancien` | fait vivre l'ancien format : reste tant que ses vidéos existent |
| `liste` | une table qui cite plusieurs formats, dont l'ancien ; le nouveau n'y est pas forcément |
| `unique` | sert au générateur unique ; dit la fiche qui l'a fait |

Le sort `a-brancher` n'existe plus : la garde le refuse depuis que `facecam.unifie` peut être allumé.

Une demande qui ajoute un fichier citant l'ancien format ajoute sa ligne.

## Ce qui marche pour la face caméra
- Le texte du post sans script relié s'écrit d'après les sous-titres de la version choisie (20 mots au moins).
- L'archive des extraits connaît l'accroche et les éléments posés de la version. Sans `elements` ni cartes : « à vérifier ».
- La mémoire des animations lit le bloc d'animation d'une version, pour ne pas montrer deux fois la même ; sans effet tant que rien n'écrit ce bloc.
- Refaire la voix, la page du site, les réglages, les plafonds, les profils : les fichiers classés `liste` le sont d'après les lignes qui citent l'ancien format ; la présence du nouveau n'y est pas vérifiée table par table.
- Les calculs des animations (A-10a, A-10b, A-10c, A-11b, D-06) réemploient le catalogue et les règles de l'ancien moteur : écrits et essayés, la chaîne ne les appelle pas encore (voir leurs journaux).

## À traiter au retrait de l'ancien (A-16)
- Les sons réservés à l'ancien moteur, et le type que la démo lui emprunte.

## Ce qui n'est pas réuni
- Les plaquettes de la face caméra dans l'archive des extraits et le compte rendu : non vérifié.
- Le chat des générateurs et celui de la face caméra restent deux.

## Ce qui reste à l'ancien
- « Changer un extrait » n'est pas porté : le générateur unique n'emploie aucune vidéo d'illustration.
- Reconnaître une prise déjà traitée : l'unique n'a pas de clé exacte, refaire une vidéo d'une même prise est permis.

## À savoir avant d'allumer la mention « IA »
La phrase par défaut, « Voix et image générées par IA », serait fausse pour une vraie prise. Elle est éteinte partout.
