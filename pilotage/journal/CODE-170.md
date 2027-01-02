# CODE-170 · garde des compositions nommées dans `src/` (#2314)

Fichier : `tests/studio-rendu/planches-effets-v4-racine.test.tsx`.

- Défaut : le retrait des commentaires prenait le `/*` de `accepte="video/*"` pour un début de commentaire et effaçait le code qui suivait, que la garde ne lisait plus.
- Correctif : seuls les commentaires qui commencent une ligne sont retirés.
- Preuve : nom `ZoomMot-9x16` ajouté après la ligne 219 de `src/assistant/etapes/Distribution.tsx` (ajout temporaire, non commité) : 23 verts avant, 1 rouge après ; sans l'ajout : 23 verts.

## Reste
- Un nom cité dans un commentaire placé en fin de ligne de code fait désormais rougir la garde (aucun cas aujourd'hui).
