# LOT-N : réunion

Réunis sur `usine/LOT-M` : LOT-AN1, LOT-V20a, LOT-V20b, LOT-V21a, LOT-V21b, LOT-V21c, LOT-V21d, D-08b, puis la dernière tête de LOT-M. D-10b n'est pas réunie.

Fichiers propres à la réunion (à part de ceux des bases) : ce journal ; conflits réglés dans `MonStyle.tsx`, `CapturesFacecam.tsx`, `montage-facecam/index.ts`, `retouche.ts`, `journal/D-20d.md` ; essais ajustés `mon-style`, `joindre-image`, `ordres-version` (chemin ou service simulé, aucun attendu retiré).

Essayé à la tête `08fbd832d` (avant les corrections poussées ensuite par une autre session) :
- 35 fichiers d'essais touchés : 476 réussis, 2 échecs réglés ensuite, 83 passés.
- 23 fichiers en échec d'une sélection large interrompue : 676 réussis, 47 échecs, les mêmes que sur la base `daa069b77`.
- eslint : 0 erreur, 8 avertissements. Règles de fer : 0 défaut (liste des mots privés non fournie).
- tsc : des erreurs restent (paquets de `studio-rendu` non installés, types de routes non générés, essais). `rendu-animation.test.ts` en a une sur `vmaf`, ce fichier et sa source étant alors identiques à LOT-AN1.

Après la dernière réunion de LOT-M : 4 fichiers d'essais des conflits, 73 réussis. tsc, eslint et les essais des corrections de l'autre session n'ont pas été rejoués ici.

Reste :
- `MonStyleDetaille.tsx` (venu de LOT-V20a) n'est posé dans aucune page ; `MonStyle.tsx` est celui affiché.
- Le garde de zone répond « sans-fiche » sur ce lot tant qu'aucune ligne « Fiche: <ID> » n'est donnée.
- Rien n'a été vu dans un navigateur. Suite complète et `next build` non lancés.
