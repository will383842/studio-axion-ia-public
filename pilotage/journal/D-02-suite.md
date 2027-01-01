# D-02-suite · journal

## Fait (base `master`)
- Sortie allumée à départ lent (`1 - (k/n)³`, `communs/mouvement.ts`) : à la dernière image dessinée il reste 42 % de l'objet, plus de queue presque invisible.
- `EclatChiffre`, mode allumé : sur l'aplat terracotta, le mot dit des sous-titres de la planche du lot 3 est blanc (5,8) au lieu du corail (2,2). Dans le montage réel, les sous-titres sont masqués pendant `EclatChiffre` : rien à changer là.
- Coches et flèches : l'encre sur terracotta vaut 3,18, au-dessus du seuil de 3. Rien changé ; un essai tient le seuil.
- `version-compositions.json` régénéré par son outil.
- Mode éteint : inchangé.

## Non fait
- Aucun rendu, aucune planche regardée.
- Image `studio-rendu` à reconstruire avant le site.
- Inscrits à la relecture et toujours là (éteint compris) : étiquette qui cache « EN LIGNE » et « DEMANDE DE DEVIS », « LE CHANTIER » au bord, « PLATEFORME » qui dépasse. Non vus : lot 6, vraie prise.

## Suite (geste de vie)
- `registre-v4.tsx`, `GesteVisible` : aucun geste quand `mouvementUni()` est vrai, rien ne change sinon ; essai sur `rendreElementV4`.
- `version-compositions.json` régénéré. `registre-v4.tsx` n'est pas dans la liste des fichiers de D-02 : à ajouter côté pilotage.
- `registre-v4-repli-lot6.test.ts` : les 2 lignes marquées `// D-02-suite` sont remises comme avant dans l'essai ; empreinte attendue inchangée.
