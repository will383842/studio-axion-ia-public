# CODE-171 — l'image `studio-aligneur` ne se construisait pas

## Fichiers de la fiche
- `deploiement/studio-aligneur/Dockerfile` : copie des fichiers lus par les essais hors du dossier, effacés ensuite.
- `deploiement/studio-aligneur/Dockerfile.dockerignore` : ces mêmes chemins envoyés à la construction.
- `tests/image-aligneur-fichiers.test.ts` : garde (rouge avant correctif : 5 sur 6).

## Prouvé (reconstitution des `COPY`, sans torch)
- Avant : 726 essais, 16 erreurs, 105 sautés. Après : 726 essais, 0 erreur, 96 sautés.
- Les nouveaux `COPY` et le fichier d'exclusion passent dans un `docker build` réduit à ces lignes.
- Rendu : contrôle au chargement et `controle-ffmpeg.ts` (33) passent avec les seuls fichiers copiés.
- Site : `controle-ffmpeg-iv.mjs` passe ; `next typegen` puis `tsc --noEmit` passent sur le contexte envoyé à Docker.

## Non prouvé
- Construction complète des images : `download.pytorch.org` refusé par le réseau de la session (non contourné).
- `next build` non lancé.

## Ce qui reste
- Publier la liste `pilotage/autorises/CODE-171.json` sur `master` (la garde la lit sur la base).
- Échecs déjà présents sur `master`, non traités : 3 dans `tests/v5-serveur-scripts.test.ts`,
  2 dans `tests/organisation/image-autonome.test.ts`.
