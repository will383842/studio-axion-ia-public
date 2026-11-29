# POLICES-P7-b-v20l — tableau animé, carte de fin et miniature de série en Manrope

Date : 2026-11-29 · base extraite : `f69fccc` (le planificateur annonçait `6d1ce305` ; voir « écart d'état »).
Branche : aucune (travail laissé dans l'arbre de travail, consignes fixes : pas de commit).

## 2e passe (même journée) — durcissement du test neuf + vérifications

- `tests/polices/p7-tableau.test.ts` étendu : les CINQ sources de la fiche sont lues (aucun « Montserrat » / « Inter »
  hors commentaire) ; `largeurEcrite` texte/détail comparée à une largeur MANROPE_BOLD / MANROPE_MEDIUM recalculée
  indépendamment ; `POLICES_V2` importé (`FAMILLE_CSS`, 800/700) ; les quatre hôtes appellent `chargerPoliceMarque()`
  (pas seulement l'import) ; détail 500 / chapitre 600, jamais 900 ni 400. 7 tests verts.
- Verts : `tests/polices/**` (94), `tests/briques/stylo/**`, `tests/briques/tableau-scene/**`,
  `tests/moteurs/montage-tableau/**`, `tests/briques/fins/**`, `tests/vignettes-lot1-socle.test.ts`,
  `tests/tableau/compositions/**`, `tests/segments-rendu/version-compositions.test.ts`, les quatre tests adaptés.
- `eslint` sur tous les fichiers modifiés : OK.
- `tsc --noEmit` : OOM (~4 GB) de nouveau ; `NODE_OPTIONS=…` refusé par la politique de commandes. `regles-de-fer.mjs`
  hors liste blanche de la session. Planche avant/après impossible (aucun rendu autorisé) : à joindre par la fiche de
  suivi. Détail et réponse à la relecture automatique : `RESTE.md`.
- `tests/charte/garde-charte.test.ts` : mécanisme `tests/charte/polices-restantes/charte-video.json` du planificateur
  ABSENT de la base f69fccc ; resserrement fait par la ligne explicitement autorisée (`charte-video.ts: 4` retiré),
  effet vérifié. Les 4 échecs restants sont HÉRITÉS (autres fichiers).
- Run complet `tests/tableau` : 226 fichiers, **9 rouges / 12 tests rouges / 3650 verts** (fichiers non autorisés,
  listés dans `RESTE.md`). `trois-styles/dessin-choisi.test.ts`, annoncé rouge en 1re passe, est VERT.

## DEFAUT VU : aucun défaut de police ne subsiste dans les six fichiers du format. Restent des suites hors périmètre (ci-dessous).

## Ce qui est livré

- `src/briques/habillage/charte-video.ts` : `POLICES_VIDEO` → « Axion Manrope », 800 (titre) / 700 (texte). Nom en
  clair pour garder le module PUR (le test « aucun import » de `charte-video.test.ts` reste vert ; l'attente vérifie
  l'égalité avec `FAMILLE_CSS`).
- `src/briques/tableau-scene/v2/charte.ts` : `POLICES_V2` → `FAMILLE_CSS`, 800 / 700.
- `src/briques/tableau-scene/reference/charte.ts` : commentaires seulement (Manrope, Medium, SemiBold).
- `src/briques/stylo/metriques-ecriture.ts` : régénéré — `MANROPE_EXTRABOLD`, `MANROPE_BOLD`, `MANROPE_MEDIUM`,
  `MANROPE_SEMIBOLD` lus dans `src/briques/sous-titres/polices/Manrope-*.ttf` (unités 2000). Anciens noms supprimés
  (nom trompeur interdit).
- `src/briques/stylo/mesure-ecriture.ts` : tables titre / texte / detail → ExtraBold / Bold / Medium. API publique
  `largeurEcrite`, `motsEcrits`, `STYLE_ECRITURE_EXACTE` inchangée ; `mise-en-page-v3.ts` non touché.
- `tests/tableau/polices/tables.ts` + `generer-metriques.mts` : constantes `FICHIER_MANROPE_*` ajoutées ; les anciennes
  `FICHIER_INTER*` restent pour `tests/briques/ecrans-motion/**` (hors fiche) ; `lire-ttf.ts` intact.
- Compositions : `TableauScene.tsx`, `PageReference.tsx`, `PageReference3.tsx`, `EcranV2.tsx`, `Fin.tsx`,
  `MiniatureSerie.tsx` → `chargerPoliceMarque()` et `FAMILLE_CSS` (EcranV2 passe le texte de 400 à la graisse réelle 700).
- Tests adaptés : `charte-video.test.ts:89-94` (Manrope 800/700 + chargeur unique), `tableau/reprise/polices.test.ts`
  (tables Manrope), `tableau/reference-3/ecriture-a-l-heure.test.ts:120` (commentaire ; « Contrôles des données » tient
  bien sur une ligne en Manrope Medium), `charte/garde-charte.test.ts` (cliquet `charte-video.ts` retiré = resserrement).
- NEUF `tests/polices/p7-tableau.test.ts` : lecture de texte (chemins calculés), aucun « Montserrat »/« Inter » hors
  commentaire, et `largeurNiveau("Idées","titre",100)` = Manrope ExtraBold.
- Couloir VC : `tests/segments-rendu/version-compositions.json` réécrit par la logique du test (empreintes par fichier).

## Vérifications

- Verts : `tests/polices/**`, `tests/segments-rendu/version-compositions.test.ts`, les quatre tests adaptés,
  `tests/briques/stylo/**`, `tests/briques/fins/**`, `tests/tableau/compositions/**`, `tests/tableau/fabriquer/**`,
  `tests/tableau/regles/**`, `tests/tableau/rythme/**`, `tests/tableau/formats/**`, `tests/tableau/mise-en-page/**`,
  `tests/vignettes-lot1-socle.test.ts`.
- `pnpm exec eslint <fichiers modifiés>` : OK.
- `pnpm exec tsc --noEmit` : OOM (« JavaScript heap out of memory », ~4 GB) — environnement ; un tsc ciblé sur les
  trois modules purs modifiés passe.
- `node outils/gardes/regles-de-fer.mjs` : refusé par la politique de commandes de la session.

## Écart d'état et suites hors périmètre

Le dépôt est à `f69fccc`, pas `6d1ce305` : `tests/charte/compositions-restantes.json` existe en un seul fichier et les
fichiers touchés n'y comptent que des défauts de COULEUR (la police n'y entre pas) — il n'a donc pas été régénéré, ce
qui aurait fait grossir des entrées hors fiche. Les fichiers `tests/charte/compositions-restantes/` et
`tests/charte/polices-restantes/` du planificateur n'existent pas ici.

La bascule des largeurs vers Manrope décale les mises en page ; plusieurs tests qui figent l'état d'avant échouent et
demandent une régénération dans des fichiers NON autorisés par la fiche (aucun n'a été touché) :
`studio-rendu/compositions/tableau/exemples.ts` (généré ; `tests/tableau/reprise/exemples.test.ts`),
empreintes `MASTER` de `tests/tableau/reference-3/visuels-peps.test.ts`, `tests/tableau/objets/objets-branches.test.ts`,
`tests/tableau/bouton/bouton-mots.test.ts`, `tests/tableau/cle-composition-mots-importants.test.ts`, et seuils de
taille `tests/tableau/style-v2/relecture-2.test.ts`, `tests/tableau/reference-2/reference-2.test.ts`,
`tests/tableau/gabarit-finitions/gabarit-finitions.test.ts`, `tests/tableau/gabarit-pages-chargees/pages-chargees.test.ts`,
`tests/tableau/trois-styles/dessin-choisi.test.ts`. Détail et liste exhaustive dans `RESTE.md`.

Échecs hérités indépendants (non réparés, comme demandé) : `tests/charte/garde-charte.test.ts` (couleur
`src/moteurs/conformite-zone-sure.ts`, `src/briques/motion/habillage-commun/**`, `controle-piece-neuve.ts`, cliquet
compositions déjà grossi), `tests/briques/habillage/controle-piece-neuve.test.ts` (un fichier `motion-v4/**` de la
session en cours contient déjà « Manrope »), `tests/briques/habillage-commun/sequence-appel.test.ts` (garde statique
sans rapport), `tests/tableau/creation/creation.test.ts` (TypeError sans rapport), et
`tests/services/miniatures-serie.test.ts` (`origin/master` absent du clone). Planche avant/après non produite (aucun
rendu local autorisé, 0 €).

## OK demandés

2 OK + AUDIT + seconde lecture du pilote + planche avant/après + annonce au canal (RECOUVERT, VC). Rien n'est poussé :
les consignes fixes interdisent le commit.
