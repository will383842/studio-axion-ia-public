/**
 * DÉFAUTS DES PLANCHES DE CONTRÔLE VUS LE 03/12 — un test par correction :
 * 1. X1-01 (le mot qui grossit) : la taille du mot est bornée à la largeur de sa case — en 4:5 et en 1:1, le mot
 *    n'est plus coupé à droite, hors cadre.
 * 2. Planche d'attente des petits objets : chaque format a SES dimensions (9:16 = 1080 × 1920, 4:5 = 1080 × 1350,
 *    16:9 = 1920 × 1080) et ses propres images — le 4:5 n'est plus le 9:16 recopié octet pour octet.
 * 3. X1-05 (le zoom sur le mot) : 0, 50 et 100 % montrent une PROGRESSION jusqu'au plafond validé (125 %).
 * 4. X1-08 (le croquis) : DEUX flèches nettes relient le rectangle et l'ellipse, trait plus épais. L'effet reste ÉTEINT.
 * Balisage statique et géométrie pure, aucun rendu Remotion, rien n'est allumé.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  COTE_MIN_PLANCHE_OBJETS,
  FORMATS_ATTENTE,
  PlancheObjetsAttente,
  compositionsPlancheObjets,
  dimensionsPlancheObjets,
  pagesPlancheObjets,
} from "../../outils/planche-objets/PlancheObjetsAttente";
import {
  EPAISSEUR_TRAIT_CROQUIS_PLANCHE,
  FORMATS_PLANCHE,
  PLAFOND_ZOOM_X105,
  POINTE_FLECHE_PLANCHE,
  PlancheTendances2027,
  casesDeLaPlanche,
  contenuCase,
  echelleMotX105,
  geometrieMotX105,
  tailleMotX101,
  type FormatPlanche,
} from "../../outils/tendances-2027/PlancheTendances2027";
import { EPAISSEUR_CROQUIS, TOILE_CROQUIS } from "../../src/briques/motion/petits-objets/croquis";
import { largeurMot, type NomPolice } from "../../src/briques/sous-titres/mesure";
import { tailleMotQuiTient } from "../../src/briques/sous-titres/poids-variable";
import { DIMENSIONS_PLANCHE } from "../../studio-rendu/compositions/petits-objets/planche/PlancheTraits";

const FORMATS = Object.keys(FORMATS_PLANCHE) as FormatPlanche[];
const MOT_X101 = "relancer";
/** Les quatre graisses de la charte : la place réservée se mesure à la plus large (800). */
const GRAISSES: readonly NomPolice[] = ["Manrope Medium", "Manrope SemiBold", "Manrope Bold", "Manrope ExtraBold"];

const planche = (format: FormatPlanche, graine = 1) => renderToStaticMarkup(createElement(PlancheTendances2027, { format, graine }));
const page = (format: (typeof FORMATS_ATTENTE)[number], numero = 1) => renderToStaticMarkup(createElement(PlancheObjetsAttente, { fond: "ivoire", format, page: numero }));

/** Balisage de la case `id` : de son `data-case` jusqu'au suivant. */
function caseDe(html: string, id: string): string {
  const i = html.indexOf(`data-case="${id}"`);
  expect(i, id).toBeGreaterThanOrEqual(0);
  const j = html.indexOf("data-case=", i + 10);
  return html.slice(i, j < 0 ? undefined : j);
}

const point = (p: string): [number, number] => p.split(",").map(Number) as [number, number];
const points = (trait: string): [number, number][] => trait.split(" ").map(point);
/** Produit en croix de deux vecteurs : son SIGNE dit de quel côté de la hampe tombe une barbe. */
const croix = (a: [number, number], b: [number, number]): number => a[0] * b[1] - a[1] * b[0];

/* ------------------------------------------------------------------ */
/* Défaut 1 · X1-01 : le mot ne déborde plus de sa case                */
/* ------------------------------------------------------------------ */

describe("défaut 1 · X1-01 : la taille du mot est bornée à la largeur de sa case", () => {
  const caseX101 = (format: FormatPlanche) => casesDeLaPlanche(format).find((c) => c.piece === "X1-01")!;

  it("la règle vit dans l'effet : jamais agrandi, et la place réservée vaut à TOUTE graisse", () => {
    // Un mot court garde sa taille : la règle ne fait que ramener ce qui déborde.
    expect(tailleMotQuiTient(MOT_X101, 10_000, 64)).toBe(64);
    const reduite = tailleMotQuiTient(MOT_X101, 238, 64);
    expect(reduite).toBeLessThan(64);
    expect(reduite).toBeGreaterThan(0);
    for (const graisse of GRAISSES) expect(largeurMot(MOT_X101, graisse, reduite), graisse).toBeLessThanOrEqual(238);
    // La largeur réservée (graisse 800) est bien la plus large des quatre.
    for (const graisse of GRAISSES) expect(largeurMot(MOT_X101, graisse, 64)).toBeLessThanOrEqual(largeurMot(MOT_X101, "Manrope ExtraBold", 64));
  });

  it("dans les quatre formats, le mot écrit tient dans la largeur de sa case", () => {
    for (const format of FORMATS) {
      const c = caseX101(format);
      const taille = tailleMotX101(c, format);
      expect(taille, format).toBeLessThanOrEqual(64);
      expect(largeurMot(MOT_X101, "Manrope ExtraBold", taille), format).toBeLessThanOrEqual(contenuCase(c, format).largeur);
      for (const id of ["x1-01-a", "x1-01-b", "x1-01-c"]) {
        const morceau = caseDe(planche(format), id);
        expect(morceau, `${format} ${id}`).toContain(`data-taille-mot="${taille}"`);
        expect(morceau, `${format} ${id}`).toContain(`font-size:${taille}px`);
      }
    }
  });

  it("le 4:5 et le 1:1 (cases étroites) réduisent la taille, le 9:16 la garde entière", () => {
    const en916 = tailleMotX101(caseX101("9x16"), "9x16");
    expect(en916).toBe(64);
    expect(tailleMotX101(caseX101("4x5"), "4x5")).toBeLessThan(en916);
    expect(tailleMotX101(caseX101("1x1"), "1x1")).toBeLessThan(en916);
  });
});

/* ------------------------------------------------------------------ */
/* Défaut 2 · planche d'attente : chaque format a ses dimensions       */
/* ------------------------------------------------------------------ */

describe("défaut 2 · planche d'attente : chaque format a ses vraies dimensions", () => {
  it("la page a la taille RÉELLE du format, pas le plus grand nombre de lignes sous le plafond", () => {
    expect(dimensionsPlancheObjets("9x16")).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(dimensionsPlancheObjets("4x5")).toEqual({ largeur: 1080, hauteur: 1350 });
    expect(dimensionsPlancheObjets("16x9")).toEqual({ largeur: 1920, hauteur: 1080 });
    for (const format of FORMATS_ATTENTE) expect(dimensionsPlancheObjets(format), format).toEqual(DIMENSIONS_PLANCHE[format]);
  });

  it("le 4:5 n'est plus le 9:16 recopié : taille de page et images différentes", () => {
    const compositions = compositionsPlancheObjets();
    const en916 = compositions.filter((c) => c.format === "9x16");
    const en45 = compositions.filter((c) => c.format === "4x5");
    expect(en916.length).toBe(28);
    expect(en45.length).toBe(28);
    // L'ancien défaut : 9:16 et 4:5 rendaient tous deux des images de 1080 × 7560, identiques octet pour octet.
    expect(new Set(en916.map((c) => `${c.largeur}x${c.hauteur}`))).toEqual(new Set(["1080x1920"]));
    expect(new Set(en45.map((c) => `${c.largeur}x${c.hauteur}`))).toEqual(new Set(["1080x1350"]));
    for (const c of en916) expect([c.largeur, c.hauteur], c.id).toEqual([1080, 1920]);
    for (const c of en45) expect([c.largeur, c.hauteur], c.id).toEqual([1080, 1350]);
    // Une image par page ET par fond, toutes à la taille de leur format, et jamais deux fois le même fichier.
    for (const c of compositions) expect([c.largeur, c.hauteur], c.id).toEqual([DIMENSIONS_PLANCHE[c.format].largeur, DIMENSIONS_PLANCHE[c.format].hauteur]);
    expect(new Set(compositions.map((c) => c.fichier)).size).toBe(compositions.length);
    expect(new Set(compositions.map((c) => c.id)).size).toBe(compositions.length);
  });

  it("deux formats différents ne rendent jamais la même page (ni la même image)", () => {
    // Le balisage d'une page porte la taille de la page : deux formats ne peuvent pas donner la même image.
    expect(page("9x16")).toContain("width:1080px;height:1920px");
    expect(page("4x5")).toContain("width:1080px;height:1350px");
    expect(page("16x9")).toContain("width:1920px;height:1080px");
    expect(page("9x16")).not.toBe(page("4x5"));
    const tailles = compositionsPlancheObjets().map((c) => `${c.largeur}x${c.hauteur}`);
    expect(new Set(tailles)).toEqual(new Set(["1080x1920", "1080x1350", "1920x1080"]));
  });

  it("aucune case ne rétrécit sous le côté lisible, et aucune page ne dépasse le plafond de capture", () => {
    for (const format of FORMATS_ATTENTE) {
      for (const p of pagesPlancheObjets(format)) {
        expect(p.cote, `${format} p${p.numero}`).toBeGreaterThanOrEqual(COTE_MIN_PLANCHE_OBJETS);
        expect(p.hauteur, `${format} p${p.numero}`).toBeLessThanOrEqual(8000);
        for (const [x, y, cote] of [...page(format, p.numero).matchAll(/data-case="([^"]+)"/g)].map((m) => m[1]!.split(",").map(Number) as [number, number, number])) {
          expect(x + cote, `${format} p${p.numero}`).toBeLessThanOrEqual(p.largeur);
          expect(y + cote, `${format} p${p.numero}`).toBeLessThanOrEqual(p.hauteur);
        }
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* Défaut 3 · X1-05 : le zoom montre une progression                   */
/* ------------------------------------------------------------------ */

describe("défaut 3 · X1-05 : 0, 50 et 100 % montrent une progression", () => {
  it("l'échelle montrée va de 1 au plafond validé, sans jamais sortir de la case", () => {
    expect(PLAFOND_ZOOM_X105).toBe(1.25);
    for (const format of FORMATS) {
      const g = geometrieMotX105(format);
      const echelles = [0, 0.5, 1].map((t) => echelleMotX105(format, t));
      expect(echelles[0], format).toBe(1);
      expect(echelles[1], format).toBeGreaterThan(echelles[0]!);
      expect(echelles[2], format).toBeGreaterThan(echelles[1]!);
      expect(echelles[2], format).toBe(PLAFOND_ZOOM_X105);
      for (const e of echelles) expect(g.largeurMot * e, format).toBeLessThanOrEqual(g.largeurCadre - 2 * g.marge + 1e-9);
      // Monotone sur toute la durée, et jamais au-dessus du plafond.
      let prec = 0;
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const e = echelleMotX105(format, t);
        expect(e, `${format} ${t}`).toBeGreaterThanOrEqual(prec);
        expect(e, `${format} ${t}`).toBeLessThanOrEqual(PLAFOND_ZOOM_X105);
        prec = e;
      }
    }
  });

  it("les trois cases de la planche montrent trois échelles différentes, dans l'ordre", () => {
    for (const format of FORMATS) {
      const h = planche(format);
      const echelles = ["x1-05-a", "x1-05-b", "x1-05-c"].map((id) => Number(/data-echelle-mot="([\d.]+)"/.exec(caseDe(h, id))![1]));
      expect(echelles[0], format).toBe(1);
      expect(echelles[1], format).toBeGreaterThan(echelles[0]!);
      expect(echelles[2], format).toBeGreaterThan(echelles[1]!);
      // Le libellé de la dernière case dit le plafond, et les trois libellés sont distincts.
      const legendes = ["x1-05-a", "x1-05-b", "x1-05-c"].map((id) => /data-legende-echelle=""[^>]*>échelle ([\d.,]+) \/ 8</.exec(caseDe(h, id))?.[1]);
      expect(legendes[2], format).toBe("1.25");
      expect(new Set(legendes).size, format).toBe(3);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Défaut 4 · X1-08 : deux flèches nettes, trait plus épais            */
/* ------------------------------------------------------------------ */

describe("défaut 4 · X1-08 : deux flèches nettes relient les deux formes", () => {
  const groupes = (graine = 1): string[][] =>
    caseDe(planche("9x16", graine), "x1-08")
      .split("<g transform=")
      .slice(1)
      .map((g) => [...g.matchAll(/points="([^"]+)"/g)].map((m) => m[1]!));

  it("les deux traits qui relient les formes portent chacun une pointe", () => {
    for (const graine of [1, 7, 12]) {
      const g = groupes(graine);
      expect(g).toHaveLength(4);
      for (const k of [2, 3]) {
        const [hampe, aile1, aile2] = g[k]!;
        expect(g[k], `graine ${graine} groupe ${k}`).toHaveLength(3);
        const h = points(hampe!);
        const pointe = h.at(-1)!;
        // Les deux barbes partent EXACTEMENT de la pointe de la hampe (aucune pointe décollée).
        expect(point(aile1!.split(" ")[0]!), `graine ${graine} groupe ${k}`).toEqual(pointe);
        expect(point(aile2!.split(" ")[0]!), `graine ${graine} groupe ${k}`).toEqual(pointe);
        // Elles s'ouvrent de part et d'autre de la hampe : la pointe se lit comme une flèche.
        // FICHE-PLANCHE-2027 : la hampe est une COURBE : les ailes s'ouvrent autour de sa DERNIÈRE segment (la
        // direction d'arrivée), pas autour de la corde du départ à la pointe.
        const direction: [number, number] = [pointe[0] - h.at(-2)![0], pointe[1] - h.at(-2)![1]];
        const barbe = (aile: string): [number, number] => {
          const bout = point(aile.split(" ")[1]!);
          return [bout[0] - pointe[0], bout[1] - pointe[1]];
        };
        expect(croix(direction, barbe(aile1!)) * croix(direction, barbe(aile2!)), `graine ${graine} groupe ${k}`).toBeLessThan(0);
        // Les barbes sont longues devant l'épaisseur du trait (pointe nette), et restent dans la toile.
        for (const aile of [aile1!, aile2!]) {
          const bout = point(aile.split(" ")[1]!);
          const longueur = Math.hypot(bout[0] - pointe[0], bout[1] - pointe[1]);
          // Le tremblé de graine déplace les deux bouts (± 8 unités) : on garde une marge sous la longueur voulue.
          expect(longueur, `graine ${graine} groupe ${k}`).toBeGreaterThanOrEqual(2 * EPAISSEUR_TRAIT_CROQUIS_PLANCHE);
          expect(bout[0], `graine ${graine}`).toBeGreaterThanOrEqual(0);
          expect(bout[0], `graine ${graine}`).toBeLessThanOrEqual(TOILE_CROQUIS);
          expect(bout[1], `graine ${graine}`).toBeGreaterThanOrEqual(0);
          expect(bout[1], `graine ${graine}`).toBeLessThanOrEqual(TOILE_CROQUIS);
        }
      }
    }
  });

  it("chaque flèche part du bord bas du rectangle et arrive sur le bord de l'ellipse", () => {
    for (const graine of [1, 7, 12]) {
      const g = groupes(graine);
      const rectangle = points(g[0]![0]!);
      const ellipse = points(g[1]![0]!);
      const yBordBas = rectangle[3]![1]!;
      for (const k of [2, 3]) {
        const h = points(g[k]![0]!);
        // FICHE-PLANCHE-2027 : le départ est SUR le bord bas du rectangle (même ordonnée que ses coins bas, entre
        // eux) et non plus sur un coin ; la pointe est sur le bord de l'ellipse.
        expect(h[0]![1], `graine ${graine} groupe ${k}`).toBeCloseTo(yBordBas, 6);
        expect(h[0]![0], `graine ${graine} groupe ${k}`).toBeGreaterThan(rectangle[0]![0]!);
        expect(h[0]![0], `graine ${graine} groupe ${k}`).toBeLessThan(rectangle[1]![0]!);
        expect(ellipse, `graine ${graine} groupe ${k}`).toContainEqual(h.at(-1)!);
      }
      // Deux départs DISTINCTS (deux points du bord bas) : deux flèches, pas une seule redoublée.
      expect(points(g[2]![0]!)[0], `graine ${graine}`).not.toEqual(points(g[3]![0]!)[0]);
    }
  });

  it("le trait est plus épais que les 5 unités de l'effet, dans les quatre formats", () => {
    expect(EPAISSEUR_TRAIT_CROQUIS_PLANCHE).toBeGreaterThan(5);
    // La pointe reste nette : ses barbes sont au moins trois fois l'épaisseur du trait.
    expect(POINTE_FLECHE_PLANCHE).toBeGreaterThanOrEqual(3 * EPAISSEUR_TRAIT_CROQUIS_PLANCHE);
    for (const format of FORMATS) {
      const epaisseurs = [...caseDe(planche(format), "x1-08").matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
      // Quatre formes : le rectangle, l'ellipse et les DEUX flèches (trois traits chacune).
      expect(epaisseurs, format).toHaveLength(8);
      for (const e of epaisseurs) expect(e, format).toBe(EPAISSEUR_TRAIT_CROQUIS_PLANCHE);
    }
  });

  it("l'effet reste ÉTEINT : l'épaisseur de l'effet n'est pas touchée, seul le trait de la planche l'est", () => {
    // L'épaisseur de l'effet garde sa valeur : la planche dessine plus épais sans rien changer à la pièce ni la brancher.
    expect(EPAISSEUR_CROQUIS).toBe(5);
    expect(EPAISSEUR_TRAIT_CROQUIS_PLANCHE).toBeGreaterThan(EPAISSEUR_CROQUIS);
  });
});
