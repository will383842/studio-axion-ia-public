/**
 * FICHE 12 (effets V4) : plein cadre aux couleurs de la charte, icône animée et mots en pastilles (#3).
 *
 * Tests purs : 1, 2 et 3 mots (4 refusés), 9:16 (1080 × 1920) et 16:9 (1920 × 1080), zone sûre à 6 %, entrée de
 * 8 à 10 images, ordre d'apparition = ordre des mots, sortie de 6 images, déterminisme. Le composant est monté par
 * un chemin CALCULÉ (le tsc racine ne suit pas `studio-rendu`, cf. PIEGE-REMOTION-TSC.md) et rendu sans horloge.
 */
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { COULEURS_CHARTE, PALETTE } from "../../../src/briques/charte/axion-2026";
import {
  DEPLACEMENT_ENTREE_PCT,
  DEPLACEMENT_SORTIE_PCT,
  ECHELLE_ENTREE,
  ENTREE_IMAGES,
  ENTREE_IMAGES_MAX,
  ENTREE_IMAGES_MIN,
  FOND_PLEIN_ECRAN,
  FONDS_PLEIN_ECRAN,
  MARGE_PLEIN_ECRAN,
  MOTS_PLEIN_ECRAN_MAX,
  PLEIN_ECRAN_ICONE_ACTIF,
  SORTIE_IMAGES,
  couleursPleinEcran,
  facteurZone,
  geometriePleinEcran,
  pleinEcranAuTemps,
} from "../../../src/briques/motion/ecrans-couverture/plein-ecran-icone";

const IPS = 25;
const EPS = 1e-6;
const CADRES: readonly (readonly [number, number])[] = [
  [1080, 1920],
  [1920, 1080],
];

type Rect = { x: number; y: number; largeur: number; hauteur: number };

/** Vrai si le rectangle tient dans la zone sûre (marges de 6 %). */
const tient = (r: Rect, L: number, H: number): boolean =>
  r.x >= 0.06 * L - EPS && r.y >= 0.06 * H - EPS && r.x + r.largeur <= 0.94 * L + EPS && r.y + r.hauteur <= 0.94 * H + EPS;

const etat = (image: number, debuts: readonly number[], finImage?: number, ips = IPS) => pleinEcranAuTemps(image, ips, debuts, finImage);

/* ------------------------------------------------------------------ */
/* Interrupteur et couleurs                                             */
/* ------------------------------------------------------------------ */

describe("fiche 12 · interrupteur et couleurs de la charte", () => {
  it("l'interrupteur neuf est ÉTEINT", () => {
    expect(PLEIN_ECRAN_ICONE_ACTIF).toBe(false);
  });

  it("le fond par défaut est le noir de la charte ; les deux fonds admis sont noir et terracotta", () => {
    expect(FOND_PLEIN_ECRAN).toBe("noir");
    expect(FONDS_PLEIN_ECRAN).toEqual(["noir", "terracotta"]);
    for (const interdit of ["bleu", "blue", "jaune", "jaune"]) expect(FONDS_PLEIN_ECRAN as readonly string[]).not.toContain(interdit);
  });

  it("texte ivoire sur les deux fonds ; jamais terracotta sur noir", () => {
    for (const fond of FONDS_PLEIN_ECRAN) {
      expect(couleursPleinEcran(fond).texte).toBe(PALETTE.ivoire);
    }
    const noir = couleursPleinEcran("noir");
    expect(noir.fond).toBe(PALETTE.noir);
    expect(noir.texte).not.toBe(PALETTE.terracotta);
    expect(noir.accent).not.toBe(PALETTE.terracotta);
    expect(noir.pastille).not.toBe(PALETTE.terracotta);
    const terracotta = couleursPleinEcran("terracotta");
    expect(terracotta.fond).toBe(PALETTE.terracotta);
    expect(terracotta.texte).toBe(PALETTE.ivoire);
  });
});

/* ------------------------------------------------------------------ */
/* Géométrie : 1, 2, 3 mots ; 9:16 et 16:9                              */
/* ------------------------------------------------------------------ */

describe("geometriePleinEcran", () => {
  it("1, 2 et 3 mots tiennent dans la zone sûre en 9:16 et en 16:9", () => {
    for (const [L, H] of CADRES) {
      for (const mots of [1, 2, 3]) {
        const g = geometriePleinEcran({ largeur: L, hauteur: H, mots });
        expect(g, `${L}×${H} · ${mots} mots`).not.toBeNull();
        expect(g!.ratio).toBe(H >= L ? "9:16" : "16:9");
        expect(g!.pastilles).toHaveLength(mots);
        expect(tient(g!.zone, L, H)).toBe(true);
        expect(tient(g!.icone, L, H)).toBe(true);
        for (const p of g!.pastilles) expect(tient(p, L, H)).toBe(true);
        // Icône carrée, au plus 30 % de la petite dimension.
        expect(g!.icone.largeur).toBeCloseTo(g!.icone.hauteur, 10);
        expect(g!.icone.cote).toBeCloseTo(g!.icone.largeur, 10);
        expect(g!.icone.cote).toBeGreaterThan(0);
        expect(g!.icone.cote).toBeLessThanOrEqual(0.3 * Math.min(L, H) + EPS);
        // L'icône est au-dessus des pastilles.
        expect(g!.icone.y + g!.icone.hauteur).toBeLessThanOrEqual(g!.pastilles[0].y + EPS);
      }
    }
  });

  it("la zone sûre est exactement à 6 % : x = 0,06 L, y = 0,06 H, taille = 0,88 × la toile", () => {
    expect(MARGE_PLEIN_ECRAN).toBe(0.06);
    for (const [L, H] of CADRES) {
      const g = geometriePleinEcran({ largeur: L, hauteur: H, mots: 2 })!;
      expect(g.zone.x).toBeCloseTo(0.06 * L, 10);
      expect(g.zone.y).toBeCloseTo(0.06 * H, 10);
      expect(g.zone.largeur).toBeCloseTo(0.88 * L, 10);
      expect(g.zone.hauteur).toBeCloseTo(0.88 * H, 10);
      // L'icône et les pastilles restent DANS cette zone exacte.
      for (const r of [g.icone, ...g.pastilles]) {
        expect(r.x).toBeGreaterThanOrEqual(g.zone.x - EPS);
        expect(r.y).toBeGreaterThanOrEqual(g.zone.y - EPS);
        expect(r.x + r.largeur).toBeLessThanOrEqual(g.zone.x + g.zone.largeur + EPS);
        expect(r.y + r.hauteur).toBeLessThanOrEqual(g.zone.y + g.zone.hauteur + EPS);
      }
    }
  });

  it("une toile carrée est traitée en 9:16 (colonne)", () => {
    const g = geometriePleinEcran({ largeur: 1080, hauteur: 1080, mots: 3 })!;
    expect(g.ratio).toBe("9:16");
    // Colonne : même x, y croissants.
    expect(new Set(g.pastilles.map((p) => p.x)).size).toBe(1);
    for (let i = 1; i < g.pastilles.length; i++) expect(g.pastilles[i].y).toBeGreaterThan(g.pastilles[i - 1].y);
  });

  it("facteurZone : réduit un bloc trop haut, laisse intact ce qui tient, ignore l'illisible", () => {
    expect(facteurZone(200, 100)).toBeCloseTo(0.5, 10);
    expect(facteurZone(100, 100)).toBe(1);
    expect(facteurZone(50, 100)).toBe(1);
    expect(facteurZone(0, 100)).toBe(1);
    expect(facteurZone(-10, 100)).toBe(1);
    expect(facteurZone(Number.NaN, 100)).toBe(1);
    expect(facteurZone(200, 0)).toBe(1);
    expect(facteurZone(200, Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("9:16 : les pastilles forment une colonne (même x, y croissants)", () => {
    for (const mots of [1, 2, 3]) {
      const g = geometriePleinEcran({ largeur: 1080, hauteur: 1920, mots })!;
      expect(new Set(g.pastilles.map((p) => p.x)).size).toBe(1);
      for (let i = 1; i < g.pastilles.length; i++) expect(g.pastilles[i].y).toBeGreaterThan(g.pastilles[i - 1].y);
    }
  });

  it("16:9 : les pastilles forment une ligne (même y, x croissants)", () => {
    for (const mots of [1, 2, 3]) {
      const g = geometriePleinEcran({ largeur: 1920, hauteur: 1080, mots })!;
      expect(new Set(g.pastilles.map((p) => p.y)).size).toBe(1);
      for (let i = 1; i < g.pastilles.length; i++) expect(g.pastilles[i].x).toBeGreaterThan(g.pastilles[i - 1].x);
    }
  });

  it("l'ordre des pastilles est l'ordre des mots (index 0 à 2)", () => {
    const g = geometriePleinEcran({ largeur: 1080, hauteur: 1920, mots: 3 })!;
    expect(g.pastilles.map((p) => p.index)).toEqual([0, 1, 2]);
  });

  it("4 mots (ou plus), 0 mot, nombre non entier ou toile illisible → null", () => {
    for (const mots of [4, 5, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(geometriePleinEcran({ largeur: 1080, hauteur: 1920, mots }), String(mots)).toBeNull();
    }
    expect(MOTS_PLEIN_ECRAN_MAX).toBe(3);
    for (const p of [
      { largeur: 0, hauteur: 1920, mots: 1 },
      { largeur: 1080, hauteur: 0, mots: 1 },
      { largeur: Number.NaN, hauteur: 1920, mots: 1 },
      { largeur: 1080, hauteur: Number.POSITIVE_INFINITY, mots: 1 },
    ]) {
      expect(geometriePleinEcran(p)).toBeNull();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Animation : entrée, mots dans l'ordre, sortie                        */
/* ------------------------------------------------------------------ */

describe("pleinEcranAuTemps", () => {
  it("entrée de l'icône en 8 à 10 images", () => {
    expect(ENTREE_IMAGES).toBeGreaterThanOrEqual(ENTREE_IMAGES_MIN);
    expect(ENTREE_IMAGES).toBeLessThanOrEqual(ENTREE_IMAGES_MAX);
    expect(ENTREE_IMAGES_MIN).toBe(8);
    expect(ENTREE_IMAGES_MAX).toBe(10);

    const zero = etat(0, [0])!;
    expect(zero.icone.opacite).toBe(0);
    // À l'image 0, l'icône part à l'échelle d'entrée, décalée d'autant (la sortie n'a pas commencé).
    expect(zero.icone.echelle).toBeCloseTo(ECHELLE_ENTREE, 10);
    expect(zero.icone.decalageYPct).toBeCloseTo(DEPLACEMENT_ENTREE_PCT, 10);
    const avant = etat(ENTREE_IMAGES - 1, [0])!;
    expect(avant.icone.opacite).toBeGreaterThan(0);
    expect(avant.icone.opacite).toBeLessThan(1);
    const fin = etat(ENTREE_IMAGES, [0])!;
    expect(fin.icone.opacite).toBe(1);
    expect(fin.icone.echelle).toBe(1);
    expect(fin.icone.decalageYPct).toBe(0);
  });

  it("chaque pastille apparaît au début de SON mot, puis entre en 9 images", () => {
    const debuts = [20, 40, 60];
    const avant = etat(39, debuts, 200)!;
    expect(avant.pastilles.map((p) => p.apparue)).toEqual([true, false, false]);
    expect(avant.pastilles[1].opacite).toBe(0);
    expect(avant.motsVisibles).toBe(1);

    const debut = etat(40, debuts, 200)!;
    expect(debut.pastilles[1].apparue).toBe(true);
    expect(debut.pastilles[1].opacite).toBe(0); // l'entrée commence à cette image
    expect(debut.pastilles[1].decalageYPct).toBeGreaterThan(0);
    expect(debut.motsVisibles).toBe(2);

    const apres = etat(40 + ENTREE_IMAGES, debuts, 200)!;
    expect(apres.pastilles[1].opacite).toBe(1);
    expect(apres.pastilles[1].echelle).toBe(1);
    expect(apres.pastilles[1].decalageYPct).toBe(0);
    expect(apres.pastilles[2].apparue).toBe(false);
    expect(apres.pastilles[2].opacite).toBe(0);
  });

  it("l'ordre d'apparition est l'ordre des mots (jamais un mot avant un plus tôt)", () => {
    const debuts = [20, 40, 60];
    for (const image of [0, 19, 20, 25, 39, 40, 59, 60, 100]) {
      const s = etat(image, debuts, 200)!;
      expect(s.pastilles.map((p) => p.apparue)).toEqual([image >= 20, image >= 40, image >= 60]);
      expect(s.motsVisibles).toBe(s.pastilles.filter((p) => p.apparue).length);
    }
  });

  it("1, 2 et 3 mots : une pastille par début, dans l'ordre", () => {
    for (const debuts of [[0], [0, 20], [0, 20, 40]] as const) {
      const s = etat(100, debuts, 200)!;
      expect(s.pastilles).toHaveLength(debuts.length);
      expect(s.pastilles.map((p) => p.index)).toEqual(debuts.map((_, i) => i));
      expect(s.pastilles.map((p) => p.debutImage)).toEqual([...debuts]);
    }
  });

  it("sortie en 6 images : 1 au début, 0,5 au milieu, 0 à la fin", () => {
    const debuts = [0, 10, 20];
    const fin = 100;
    expect(SORTIE_IMAGES).toBe(6);

    const avant = etat(fin - SORTIE_IMAGES, debuts, fin)!;
    expect(avant.sortie).toBe(0);
    expect(avant.termine).toBe(false);
    expect(avant.icone.opacite).toBe(1);
    for (const p of avant.pastilles) expect(p.opacite).toBe(1);

    const milieu = etat(fin - SORTIE_IMAGES / 2, debuts, fin)!;
    expect(milieu.sortie).toBeCloseTo(0.5, 10);
    expect(milieu.icone.opacite).toBeCloseTo(0.5, 10);
    for (const p of milieu.pastilles) expect(p.opacite).toBeCloseTo(0.5, 10);

    const fini = etat(fin, debuts, fin)!;
    expect(fini.sortie).toBe(1);
    expect(fini.termine).toBe(true);
    expect(fini.icone.opacite).toBe(0);
    for (const p of fini.pastilles) expect(p.opacite).toBe(0);
    expect(etat(fin + 1, debuts, fin)!.termine).toBe(true);
  });

  it("sans fin fournie, l'appel à TROIS arguments entre en 8 à 10 images puis sort en 6", () => {
    const debuts = [20, 40, 60];
    // Fin déduite : le dernier mot (60) entre, puis tout sort en 6 images → fin = 60 + 9 + 6 = 75.
    const fin = 60 + ENTREE_IMAGES + SORTIE_IMAGES;

    const debutDernier = etat(60, debuts)!;
    expect(debutDernier.icone.opacite).toBe(1); // l'icône a fini d'entrer en 9 images (8 à 10)
    expect(debutDernier.pastilles[2].apparue).toBe(true);
    expect(debutDernier.pastilles[2].opacite).toBe(0); // le dernier mot commence son entrée
    expect(debutDernier.sortie).toBe(0);

    const avantSortie = etat(fin - SORTIE_IMAGES, debuts)!;
    expect(avantSortie.sortie).toBe(0);
    expect(avantSortie.termine).toBe(false);
    expect(avantSortie.icone.opacite).toBe(1);

    const milieu = etat(fin - SORTIE_IMAGES / 2, debuts)!;
    expect(milieu.sortie).toBeCloseTo(0.5, 10);
    expect(milieu.icone.opacite).toBeCloseTo(0.5, 10);
    for (const p of milieu.pastilles) expect(p.opacite).toBeCloseTo(0.5, 10);

    const fini = etat(fin, debuts)!;
    expect(fini.sortie).toBe(1);
    expect(fini.termine).toBe(true);
    expect(fini.icone.opacite).toBe(0);
    for (const p of fini.pastilles) expect(p.opacite).toBe(0);
  });

  it("la sortie réutilise le flou de mouvement : une copie nette à l'arrêt, des échos en sortie", () => {
    const repos = etat(50, [0], 200)!;
    expect(repos.icone.echos).toEqual([{ dx: 0, dy: 0, drot: 0, opacite: 1 }]);

    const sortie = etat(197, [0], 200)!;
    expect(sortie.sortie).toBeCloseTo(0.5, 10);
    expect(sortie.icone.echos.length).toBeGreaterThan(1);
    for (const e of sortie.icone.echos) {
      expect(Number.isFinite(e.dx) && Number.isFinite(e.dy) && Number.isFinite(e.opacite)).toBe(true);
      expect(Math.hypot(e.dx, e.dy)).toBeLessThanOrEqual(12 + EPS);
    }
    // Les pastilles sortent ensemble : mêmes échos que l'icône.
    for (const p of sortie.pastilles) expect(p.echos).toEqual(sortie.icone.echos);
  });

  it("débuts vides, illisibles ou désordonnés, fin invalide, plus de 3 mots → null", () => {
    expect(etat(0, [])).toBeNull();
    expect(etat(0, [0, 10, 20, 30])).toBeNull(); // quatre mots
    expect(etat(0, [0, 10, 20, 30, 40])).toBeNull();
    expect(etat(0, [0, Number.NaN])).toBeNull();
    expect(etat(0, [0, Number.POSITIVE_INFINITY])).toBeNull();
    expect(etat(0, [30, 20])).toBeNull();
    expect(etat(0, [0, 10], Number.NaN)).toBeNull();
    expect(etat(0, [0, 10], 5)).toBeNull();
    expect(etat(0, [0, 10, 20, 15])).toBeNull(); // les débuts doivent rester croissants
    for (const debuts of [[0], [0, 10], [0, 10, 20]]) expect(etat(0, debuts)).not.toBeNull();
  });

  it("quatre débuts valent quatre mots : null (aucune sentinelle dans cette fiche)", () => {
    expect(etat(0, [0, 10, 20, 30])).toBeNull();
    expect(etat(0, [0, 10, 20, 30, 40])).toBeNull();
  });

  it("l'échelle et le décalage sortent aussi : 1 → 0,94 et 0 → 10 % à la fin", () => {
    const fin = 200;
    const milieu = etat(fin - SORTIE_IMAGES / 2, [0], fin)!;
    expect(milieu.sortie).toBeCloseTo(0.5, 10);
    // Échelle de sortie à mi-parcours : 1 - (1 - 0,94) × 0,5 = 0,97 (entre 0,94 et 1).
    expect(milieu.icone.echelle).toBeCloseTo(0.97, 10);
    expect(milieu.icone.echelle).toBeGreaterThan(0.94);
    expect(milieu.icone.echelle).toBeLessThan(1);
    // Part sortie du décalage : 0,5 × 10 % = 5 % de la hauteur de l'élément.
    expect(milieu.icone.decalageYPct).toBeCloseTo(0.5 * DEPLACEMENT_SORTIE_PCT, 10);
    expect(milieu.pastilles[0].echelle).toBeCloseTo(0.97, 10);
    expect(milieu.pastilles[0].decalageYPct).toBeCloseTo(0.5 * DEPLACEMENT_SORTIE_PCT, 10);
  });

  it("la fin de tenue doit être STRICTEMENT après le dernier début de mot", () => {
    const debuts = [0, 10, 20];
    expect(etat(0, debuts, 20)).toBeNull(); // fin = dernier début : le dernier mot ne serait jamais visible
    expect(etat(0, debuts, 19)).toBeNull();
    expect(etat(0, debuts, 21)).not.toBeNull();
    expect(etat(0, [0, 10], 10)).toBeNull();
  });

  it("cadence et image illisibles : sortie finie, sans exception", () => {
    for (const ips of [0, -25, Number.NaN, Number.POSITIVE_INFINITY]) {
      for (const image of [Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]) {
        const s = etat(image, [0, 10], 100, ips);
        expect(s).not.toBeNull();
        expect(Number.isFinite(s!.icone.opacite)).toBe(true);
        expect(Number.isFinite(s!.icone.echelle)).toBe(true);
        for (const p of s!.pastilles) {
          expect(Number.isFinite(p.opacite) && Number.isFinite(p.echelle) && Number.isFinite(p.decalageYPct)).toBe(true);
        }
      }
    }
  });

  it("9:16 et 16:9, durée courte (2 s) et longue (20 s)", () => {
    for (const [L, H] of CADRES) {
      for (const fin of [50, 500]) {
        const debuts = [0, Math.round(fin * 0.2), Math.round(fin * 0.4)];
        const g = geometriePleinEcran({ largeur: L, hauteur: H, mots: 3 })!;
        expect(g.pastilles).toHaveLength(3);

        const milieu = etat(Math.round(fin * 0.7), debuts, fin)!;
        expect(milieu.termine).toBe(false);
        expect(milieu.sortie).toBe(0);
        expect(milieu.pastilles.every((p) => p.opacite === 1)).toBe(true);

        const fini = etat(fin, debuts, fin)!;
        expect(fini.termine).toBe(true);
        expect(fini.pastilles.every((p) => p.opacite === 0)).toBe(true);
      }
    }
  });

  it("déterministe : même entrée, même état", () => {
    const a = etat(123, [0, 10, 20], 200);
    expect(etat(123, [0, 10, 20], 200)).toEqual(a);
  });
});

/* ------------------------------------------------------------------ */
/* Composant                                                            */
/* ------------------------------------------------------------------ */

type Composant = (p: Record<string, unknown>) => React.ReactElement | null;
let PleinEcranIcone: Composant;

beforeAll(async () => {
  // Chemin CALCULÉ : le tsc racine exclut studio-rendu (comme les autres tests de composants).
  const chemin = ["..", "..", "..", "studio-rendu", "compositions", "commune", "ecrans-couverture", "PleinEcranIcone"].join("/");
  PleinEcranIcone = ((await import(/* @vite-ignore */ chemin)) as { PleinEcranIcone: Composant }).PleinEcranIcone;
});

const rendre = (props: Record<string, unknown>): string =>
  renderToStaticMarkup(React.createElement(PleinEcranIcone as React.FC<Record<string, unknown>>, props));

const stylePastille = (html: string, index: number): string =>
  new RegExp(`data-pastille-plein-ecran="${index}"[^>]*style="([^"]*)"`).exec(html)?.[1] ?? "";

/** Texte exact du premier bloc de la pastille `index` (hors sortie : une seule copie par mot). */
const textePastille = (html: string, index: number): string =>
  new RegExp(`<div data-pastille-plein-ecran="${index}"[^>]*>([^<]*)</div>`).exec(html)?.[1] ?? "";

/** Ordre de rendu des pastilles (indice de chaque copie, dans l'ordre du HTML). */
const ordrePastilles = (html: string): number[] =>
  [...html.matchAll(/data-pastille-plein-ecran="(\d+)"/g)].map((m) => Number(m[1]));

/** Tous les styles portant l'attribut donné (icône ou copies d'écho des pastilles). */
const stylesDe = (html: string, attribut: string): string[] =>
  [...html.matchAll(new RegExp(`${attribut}[^>]*style="([^"]*)"`, "g"))].map((m) => m[1]);

const MOTS_TROIS = ["Tout", "de suite", "avec nous"];
const DEBUTS_TROIS = [100, 120, 140];

describe("composant PleinEcranIcone", () => {
  it("1, 2 et 3 mots : un plein cadre, une pastille par mot, textes exacts et dans l'ordre", () => {
    for (const n of [1, 2, 3]) {
      const mots = MOTS_TROIS.slice(0, n);
      const html = rendre({ mots, debutsMotsImages: DEBUTS_TROIS.slice(0, n), image: 130, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 });
      expect(html, String(n)).toContain("data-plein-ecran-icone");
      expect((html.match(/data-pastille-plein-ecran=/g) ?? []).length).toBe(n);
      expect((html.match(/data-icone-plein-ecran=/g) ?? []).length).toBe(1);
      // Chaque pastille porte EXACTEMENT son mot, et l'ordre rendu est l'ordre des mots.
      for (let i = 0; i < n; i++) expect(textePastille(html, i), `pastille ${i}`).toBe(mots[i]);
      expect(ordrePastilles(html)).toEqual(mots.map((_, i) => i));
    }
  });

  it("9:16 et 16:9 : le même dessin, trois pastilles", () => {
    for (const [largeur, hauteur] of CADRES) {
      const html = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 130, ips: IPS, largeur, hauteur, finImage: 200 });
      expect(html).toContain("data-plein-ecran-icone");
      expect((html.match(/data-pastille-plein-ecran=/g) ?? []).length).toBe(3);
    }
  });

  it("4 mots ou aucun mot : rien n'est dessiné", () => {
    expect(rendre({ mots: ["a", "b", "c", "d"], debutsMotsImages: [0, 10, 20, 30], image: 100, ips: IPS, largeur: 1080, hauteur: 1920 })).toBe("");
    expect(rendre({ mots: [], debutsMotsImages: [], image: 100, ips: IPS, largeur: 1080, hauteur: 1920 })).toBe("");
    expect(rendre({ mots: ["a", "b"], debutsMotsImages: [0, 10], image: 100, ips: IPS, largeur: 0, hauteur: 1920 })).toBe("");
  });

  it("mots et débuts de longueurs différentes : rien n'est dessiné (ni pastille vide, ni mot sans début)", () => {
    // 3 mots mais 2 débuts : la 3e pastille n'aurait pas de début.
    expect(rendre({ mots: ["a", "b", "c"], debutsMotsImages: [0, 10], image: 100, ips: IPS, largeur: 1080, hauteur: 1920 })).toBe("");
    // 1 mot mais 3 débuts : deux pastilles vides seraient rendues.
    expect(rendre({ mots: ["a"], debutsMotsImages: [0, 10, 20], image: 100, ips: IPS, largeur: 1080, hauteur: 1920 })).toBe("");
  });

  it("couleurs de la charte seulement ; texte ivoire, jamais terracotta sur noir", () => {
    const html = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 130, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 });
    const hex = [...html.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());
    expect(hex.length).toBeGreaterThan(0);
    for (const c of hex) expect(COULEURS_CHARTE).toContain(c);
    expect(html).toContain(PALETTE.ivoire);
    expect(html).not.toContain(PALETTE.terracotta);
    expect(html).not.toMatch(/color:#B23F16/i);

    const terracotta = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 130, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200, fond: "terracotta" });
    expect(terracotta).toContain(PALETTE.terracotta);
    expect(terracotta).not.toMatch(/color:#B23F16/i); // le fond terracotta n'est jamais une couleur de texte
    expect(terracotta).toContain(PALETTE.ivoire);
  });

  it("chaque pastille suit le début de son mot ; elle est cachée avant", () => {
    const debut = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 120, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 });
    expect(stylePastille(debut, 0)).toContain("opacity:1");
    expect(stylePastille(debut, 1)).toContain("opacity:0");
    expect(stylePastille(debut, 2)).toContain("opacity:0");

    const apres = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 130, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 });
    expect(stylePastille(apres, 1)).toContain("opacity:1");
  });

  it("les transforms portent l'échelle et le décalage, à l'entrée comme à la sortie", () => {
    const geo = geometriePleinEcran({ largeur: 1080, hauteur: 1920, mots: 3 })!;

    const entree = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 0, ips: IPS, largeur: 1080, hauteur: 1920 });
    const iconeEntree = stylesDe(entree, 'data-icone-plein-ecran=""')[0] ?? "";
    expect(iconeEntree).toContain(`scale(${ECHELLE_ENTREE})`);
    expect(iconeEntree).toMatch(/translateY\([1-9][\d.]*px\)/);

    const milieu = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 197, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 });
    const iconeMilieu = stylesDe(milieu, 'data-icone-plein-ecran=""')[0] ?? "";
    expect(iconeMilieu).toContain("scale(0.97)");
    const dyIcone = Number(/translateY\(([-\d.]+)px\)/.exec(iconeMilieu)?.[1]);
    expect(dyIcone).toBeCloseTo((0.5 * DEPLACEMENT_SORTIE_PCT * geo.icone.cote) / 100, 6);

    const pastilleMilieu = stylePastille(milieu, 0);
    expect(pastilleMilieu).toContain("scale(0.97)");
    const dyPastille = Number(/translateY\(([-\d.]+)px\)/.exec(pastilleMilieu)?.[1]);
    expect(dyPastille).toBeCloseTo((0.5 * DEPLACEMENT_SORTIE_PCT * geo.pastilles[0].hauteur) / 100, 6);
  });

  it("sortie de 6 images : opacité 0,5 au milieu, échos de flou sur l'icône ET les pastilles", () => {
    const milieu = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 197, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 });
    expect(stylePastille(milieu, 0)).toContain("opacity:0.5");
    expect((milieu.match(/data-icone-plein-ecran=/g) ?? []).length).toBeGreaterThan(1);
    // Autant de copies de pastille que d'échos, pour chaque mot.
    const nombreEchos = etat(197, DEBUTS_TROIS, 200)!.icone.echos.length;
    expect(nombreEchos).toBeGreaterThan(1);
    expect((milieu.match(/data-pastille-plein-ecran=/g) ?? []).length).toBe(MOTS_TROIS.length * nombreEchos);
    // La première copie est nette (dx = dy = 0), les suivantes portent un décalage d'écho.
    const copieNette = stylesDe(milieu, 'data-pastille-echo="0"');
    expect(copieNette).toHaveLength(MOTS_TROIS.length);
    for (const s of copieNette) expect(s).toMatch(/translate\((?:0|-0)px, (?:0|-0)px\)/);
    const copieFloue = stylesDe(milieu, 'data-pastille-echo="1"');
    expect(copieFloue).toHaveLength(MOTS_TROIS.length);
    for (const s of copieFloue) {
      const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(s)!;
      expect(Math.abs(Number(m[2]))).toBeGreaterThan(0);
      expect(Math.hypot(Number(m[1]), Number(m[2]))).toBeLessThanOrEqual(12 + EPS);
    }

    const fini = rendre({ mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 200, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 });
    expect(stylePastille(fini, 0)).toContain("opacity:0");
  });

  it("déterministe : même entrée, même balisage", () => {
    const props = { mots: MOTS_TROIS, debutsMotsImages: DEBUTS_TROIS, image: 130, ips: IPS, largeur: 1080, hauteur: 1920, finImage: 200 };
    expect(rendre(props)).toBe(rendre(props));
  });
});

/* ------------------------------------------------------------------ */
/* Gardes statiques                                                     */
/* ------------------------------------------------------------------ */

describe("gardes statiques de la fiche", () => {
  const SRC = "src/briques/motion/ecrans-couverture/plein-ecran-icone.ts";
  const COMPOSANT = "studio-rendu/compositions/commune/ecrans-couverture/PleinEcranIcone.tsx";

  it("le module pur : aucun alias, ni React/Remotion, ni horloge, ni hasard, ni réseau, imports relatifs", () => {
    const s = readFileSync(SRC, "utf8");
    expect(s).not.toMatch(/from\s+["']@\//);
    expect(s).not.toMatch(/from\s+["'](react|remotion)/);
    expect(s).not.toMatch(/Math\s*\.\s*random|Date\s*\.|performance\s*\.|fetch\s*\(/);
    expect(s).not.toMatch(/\brequire\s*\(/);
    const imports = [...s.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const chemin of imports) expect(chemin.startsWith(".")).toBe(true);
    expect(s).toMatch(/from\s+["']\.\.\/camera-couverture\/flou-mouvement["']/);
    expect(s).toContain("PLEIN_ECRAN_ICONE_ACTIF = false");
    expect(s).toContain('FOND_PLEIN_ECRAN = "noir"');
  });

  it("le composant : aucun alias, aucune horloge, aucun hexadécimal, réutilise l'icône et les rôles", () => {
    const s = readFileSync(COMPOSANT, "utf8");
    expect(s).not.toMatch(/from\s+["']@\//);
    expect(s).not.toMatch(/useCurrentFrame|useVideoConfig|Math\s*\.\s*random|Date\s*\.|performance\s*\.|fetch\s*\(/);
    expect(s).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    expect(s).toContain("IconeAnimee");
    expect(s).toContain("icones-objets");
  });
});
