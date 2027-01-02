# CODE-167 · essais en échec sur master (981435c79), branche usine/LOT-AB

Conclusion : aucun défaut de fonctionnement trouvé dans les fichiers rejoués. Reste rouge : `garde-charte` (4).

## Essais périmés, corrigés (aucun code de `src/` changé)
- Plan de scènes allumé par défaut : `panne-passagere-rendu` joue ce pas avant d'interroger le rendu.
- Livraison partielle (une sortie refusée n'emporte pas les autres) : `rendu-garde` teste l'échec quand aucune sortie n'est prête, plus un cas neuf pour le partiel.
- Verrou X-16 : `k-chaine-effet-realiste` (essai neuf pour le verrou).
- Logos validés : `logos-cartes`, `logos-revelation` (refus « a-valider » prouvé sur des entrées fictives).
- Briques inscrites, table de mouvement D-02, imports des planches : `liste-cascade`, `courbes-camera`, `table-commune-courbes`, `texte-effets/effets`, `planches-effets-v4-racine`.
- Quatre effets ajoutés : `effets-deux-formats` (le verre n'a pas de géométrie propre : seul son flou est vérifié).
- Listes : `l3-0-garde-origine` (origine relue sur la vidéo quand elle n'est pas transmise), `schemas-claude-limites` (5 rôles).
- `j-options-payantes` : lit maintenant aussi le sous-dossier `parcours`.

## Environnement
- Sans les paquets de `studio-rendu` : `v2-cartes-geometrie` et `jetons-charte` ne se chargent pas, 1 essai de `recollage` échoue.
- Avec : 17 essais de `planches-effets-v4-racine` et 7 de `logos-cartes` échouent (`useContext` nul). Ils passent sans ces paquets.
- `interrupteurs-inventaire` : passe avec l'historique complet.

## Reste
- `garde-charte` : écarts à la charte dans le code (couleurs des logos tiers, noir et dégradés de l'habillage, police du terminal, `conformite-zone-sure.ts`, compositions au-dessus de la liste figée). Non corrigés : cela change l'image ou demande des exceptions à décider.
- Le contrôle des schémas ne couvre pas les rôles construits par une fonction (le schéma n'est envoyé que dans la consigne).
- Un commit de la branche convertissait `oneOf` en `anyOf` ; le suivant l'annule (inutile).

## Contrôles
- eslint des fichiers touchés : 0. Règles de fer : 0 défaut (liste `MOTS_FONDATEUR` non fournie). Zone interdite : vert.
- `tsc --noEmit` : 84 erreurs, aucune dans les fichiers touchés.
