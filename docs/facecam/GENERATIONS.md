# À quelle étape l'image perd du détail

## La chaîne d'aujourd'hui

| Étape | Encodage | Où c'est écrit |
|---|---|---|
| passe image | 10 bits, CRF 8 | `studio-aligneur/aligneur/image.py`, `commande_encodeur` |
| cadrage | 10 bits, CRF 8 | `image.py`, `executer_cadrage` |
| habillage, avant le texte | 10 bits, CRF 8, `ultrafast` | `studio-rendu/src/composition/image-ffmpeg.ts` |
| export | 8 bits, CRF 17, 20 Mb/s au plus | `studio-rendu/src/composition/ffmpeg.ts`, `reglagesVideo` |

Quatre encodages, un seul à forte perte : l'export.

Aucun encodage n'est retiré. La passe image est gardée pour refaire les coupes et les autres formats sans retoucher
l'image ; la fondre avec le cadrage obligerait à tout recalculer à chaque retouche.

## Lancer la mesure

```
node outils/mesures-facecam/generations.mjs
node outils/mesures-facecam/generations.mjs --prise-privee <dossier hors du dépôt>
```

Cinq secondes par prise, environ une minute de calcul sur quatre cœurs. La note est le VMAF si FFmpeg a `libvmaf`,
sinon le PSNR et le SSIM ; le rapport dit laquelle. Avec `--prise-privee`, seuls des nombres sortent, avec le rang de
la prise, jamais un nom de fichier.

## Résultats sur la mire du banc (prise « verticale », image fabriquée)

Note : PSNR et SSIM (`libvmaf` absent du FFmpeg de cette mesure). Plus haut = plus proche de l'original.

| Étape | Grain | PSNR | SSIM |
|---|---|---|---|
| passe | 0 % | 49.57 | 0.9996 |
| cadrage | 0 % | 49.55 | 0.9996 |
| habillage | 0 % | 49.53 | 0.9996 |
| export | 0 % | 49.16 | 0.9990 |
| export seul, depuis l'original | 0 % | 49.29 | 0.9992 |
| habillage | 2 % | 44.63 | 0.9953 |
| export | 2 % | 44.92 | 0.9965 |

Cette mire est très simple (un fond uni, un ovale) : elle ne dit rien d'une vraie image détaillée.

## Vraies prises

Non mesuré.

## Comment lire

- Chaque ligne compare l'image à l'original APRÈS cette étape : la perte d'une étape est l'écart avec la ligne d'avant.
- Le cadrage se juge en VMAF : moins de 0,5 point de perte, on le garde ; au-delà, on ouvre une fiche. Sans VMAF, il
  n'est pas jugé.
- Les images comparées sont alignées (même taille, même cadence, temps remis à zéro). Si un décalage d'une image est
  détecté, l'outil refuse de noter.
- La passe est rejouée sans détourage ni retouche : seul son encodage est mesuré.

## L'effet du grain

L'habillage ajoute 2 % de grain exprès. La note le compte comme un défaut : sur la mire, environ 4 à 5 dB de PSNR en
moins à l'habillage et à l'export, sans que l'image soit moins nette. Pour juger la netteté, lire les lignes « 0 % ».

## Au bilan d'une vidéo

Avec le réglage de style `sortie.exportSoigne` (éteint), le contrôle de fin ajoute une ligne « netteté » par format :
nette à 93 de moyenne et 90 au 5e centile ou plus, « un peu moins nette par endroits » en dessous, « non vérifiée »
sans note. Jamais un arrêt ni un export de plus.

À brancher : le style n'est pas encore recopié dans l'état de la chaîne (champ `exportSoigne`), la ligne n'apparaît
donc pas encore.
