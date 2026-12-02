# Diagnostic — « une seule carte par épingle » : les 4 tests rouges de `tests/calendrier/sans-doublon-envoi.test.ts`

## Symptôme

Quatre tests rouges, tous dans le second `describe` (« calendrier : une seule carte par épingle ») :

- `listerCalendrier : seule la publication d'envoi reste`
- `listerCalendrier : sans envoi, la ligne reste visible`
- `listerEntrees : une seule entrée de publication`
- `rien n'est supprimé du dépôt`

Les 4 tests **purs** de `ecarterDoublonsEnvoi` / `estLigneDeProgrammation` passaient déjà.

## Cause : la fixture, pas le code

Le code de production faisait déjà son travail. Dans les sorties reçues, la ligne de programmation
`pub_envoi:vis_ep-1:pinterest:v0` **disparaissait bien** devant l'envoi `pub-abc123` : le doublon était écarté
correctement. Ce qui restait en trop, c'était **les publications de démonstration** :

```
Received: [ "pub-abc123", "pub-6", "pub-5", "pub-7", "pub-8" ]
```

`reinitialiserDepots()` recharge le jeu de démonstration (`src/donnees/memoire/demo.ts`), qui contient 8 publications
dont 4 (`pub-5` à `pub-8`) sont datées **relativement à aujourd'hui** (`dans(0,5)`, `dans(1,2)`, `dans(2)`, `dans(4)`).
La plage testée est figée au `2026-11-30 → 2026-12-06` : dès que « aujourd'hui » tombe dans cette fenêtre (c'était le
cas le 30/11/2026), ces 4 publications entrent dans le calendrier et faussent les 4 assertions :

- `listerCalendrier` rendait 5 cartes au lieu d'une ;
- `listerEntrees` rendait 5 entrées `publication:` au lieu d'une ;
- `depots().publications.lister()` comptait 10 lignes (8 de démo + 2 du test) au lieu de 2.

C'est donc un défaut d'**isolement du test** (une bombe à retardement : il ne rougissait qu'à l'approche de la date
figée), pas un défaut du branchement `listerCalendrier` / `listerEntrees` ni de la signature des dépôts.

## Correctif

`tests/calendrier/sans-doublon-envoi.test.ts` : le `beforeEach` vide le dépôt des publications après
`reinitialiserDepots()`, idiome déjà utilisé par les autres tests de la zone
(`tests/calendrier/synchro-date-verite.test.ts:54`, `synchro-visuel.test.ts:78`, `retour-published.test.ts:98`).

```ts
beforeEach(async () => {
  reinitialiserDepots();
  for (const p of await depots().publications.lister()) await depots().publications.supprimer(p.id);
});
```

Aucune assertion n'a été touchée : « une seule carte », « la ligne reste si l'envoi a échoué / refusé » et « rien n'est
supprimé du dépôt » sont vérifiées telles quelles, sur un dépôt vide au départ. Aucun fichier de production n'a été
modifié (le comportement voulu était déjà en place).

## Vérifications

- `pnpm exec vitest run tests/calendrier/sans-doublon-envoi.test.ts` : **8/8 vert** (4 rouges avant).
- `pnpm exec vitest run tests/calendrier/` : 64 fichiers, **989/989 vert**.
- Tests des autres appelants de `listerCalendrier` / `listerEntrees` (`tests/calendrier-*.test.ts`,
  `tests/pinterest/*`, `tests/zernio/rapatriement-pinterest.test.ts`, `tests/r1-envoi-reel.test.ts`, …) : 261/262 vert.
- `pnpm exec eslint tests/calendrier/sans-doublon-envoi.test.ts` : propre.
- `pnpm exec tsc --noEmit` : **non concluant dans cet environnement** (dépassement de tas Node à 4 Go :
  `FATAL ERROR: Ineffective mark-compacts near heap limit`), pas une erreur de type.

## Hors périmètre (à signaler, pas corrigé ici)

`tests/cal-02-vue-jour.test.tsx` › « un essai n'est jamais montré comme programmé » est rouge pour une raison
**indépendante** : ce test double `@/services/publications`, et son assertion `expect(h).not.toContain("Programmé")`
tombe sur le libellé « Programmé » du panneau de filtres de la page, présent dans tout le HTML rendu. Rien à voir avec
les doublons ; ce fichier n'est pas concerné par cette fiche.
