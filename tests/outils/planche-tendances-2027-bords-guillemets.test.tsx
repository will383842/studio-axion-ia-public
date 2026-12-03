/**
 * FICHE-PLANCHE-2027 — les deux défauts de la planche « tendances 2027 », un test par correction :
 * 1. X1-08 : les deux flèches relient le rectangle et l'ellipse SANS traverser ni longer une forme. Chaque flèche
 *    part d'un point du bord BAS du rectangle (jamais d'un coin) et arrive sur le bord de l'ellipse, par l'espace
 *    libre sous les deux formes. Avant, la hampe partait du coin bas gauche et traversait le rectangle de bout en
 *    bout, et la ligne partait du coin bas droit en se confondant avec le bord bas.
 * 2. X1-11 et X1-13 : les guillemets « » ne sont plus séparés de leur mot par une espace ordinaire (donc plus
 *    jamais rejetés seuls sur une ligne) : espace insécable U+00A0 après « et avant », dans les quatre formats.
 * Balisage statique et géométrie pure, aucun rendu Remotion.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EPAISSEUR_TRAIT_CROQUIS_PLANCHE, FORMATS_PLANCHE, PlancheTendances2027, type FormatPlanche } from "../../outils/tendances-2027/PlancheTendances2027";

const FORMATS = Object.keys(FORMATS_PLANCHE) as FormatPlanche[];
const PLAN = (format: FormatPlanche, graine = 1) => renderToStaticMarkup(createElement(PlancheTendances2027, { format, graine }));
/** Graines de contrôle : le tremblé de graine déplace chaque point de ± 8 unités. */
const GRAINES = [1, 7, 12];

/** Balisage de la case `id` : de son `data-case` jusqu'au suivant. */
function caseDe(html: string, id: string): string {
  const i = html.indexOf(`data-case="${id}"`);
  expect(i, id).toBeGreaterThanOrEqual(0);
  const j = html.indexOf("data-case=", i + 10);
  return html.slice(i, j < 0 ? undefined : j);
}

type Point = [number, number];
/** Points d'un trait, dans l'ordre écrit. */
const points = (trait: string): Point[] => trait.split(" ").map((p) => p.split(",").map(Number) as Point);

/** Les quatre formes de la case X1-08 : un groupe par forme, un trait par `points="…"`. */
function groupes(graine: number): string[][] {
  return caseDe(PLAN("9x16", graine), "x1-08")
    .split("<g transform=")
    .slice(1)
    .map((g) => [...g.matchAll(/points="([^"]+)"/g)].map((m) => m[1]!));
}

/** Distance d'un point au segment [a, b]. */
function distanceSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const carre = dx * dx + dy * dy;
  const t = carre === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / carre));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Distance d'un point au bord d'une forme (sa polyligne fermée). */
function distanceAuBord(p: Point, forme: readonly Point[]): number {
  let min = Infinity;
  for (let i = 0; i + 1 < forme.length; i++) min = Math.min(min, distanceSegment(p, forme[i]!, forme[i + 1]!));
  return min;
}

/** Le point est-il STRICTEMENT à l'intérieur de la polyligne fermée ? (lancer de rayon) */
function dedans(p: Point, forme: readonly Point[]): boolean {
  let interieur = false;
  for (let i = 0, j = forme.length - 1; i < forme.length; j = i++) {
    const [xi, yi] = forme[i]!;
    const [xj, yj] = forme[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) interieur = !interieur;
  }
  return interieur;
}

/** Points d'un trajet, segment par segment : un segment droit peut couper une forme sans que ses bouts y soient. */
function echantillon(trajet: readonly Point[], parts = 16): Point[] {
  const out: Point[] = [];
  for (let i = 0; i + 1 < trajet.length; i++) {
    const [a, b] = [trajet[i]!, trajet[i + 1]!];
    for (let k = 0; k <= parts; k++) out.push([a[0] + (k / parts) * (b[0] - a[0]), a[1] + (k / parts) * (b[1] - a[1])]);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Correction 1 · X1-08 : chaque flèche va d'un bord à l'autre,        */
/* dans l'espace libre, sans traverser ni longer une forme             */
/* ------------------------------------------------------------------ */

describe("FICHE-PLANCHE-2027 · X1-08 : les deux flèches relient les formes par l'espace libre", () => {
  it("chaque flèche part du bord BAS du rectangle — jamais d'un coin — et arrive sur le bord de l'ellipse", () => {
    for (const graine of GRAINES) {
      const g = groupes(graine);
      const rectangle = points(g[0]![0]!);
      const ellipse = points(g[1]![0]!);
      const coins = [rectangle[0]!, rectangle[1]!, rectangle[2]!, rectangle[3]!];
      const departs: Point[] = [];
      for (const k of [2, 3]) {
        const hampe = points(g[k]![0]!);
        const depart = hampe[0]!;
        const pointe = hampe[hampe.length - 1]!;
        expect(distanceAuBord(depart, rectangle), `graine ${graine} groupe ${k} départ`).toBeLessThan(2);
        expect(distanceAuBord(pointe, ellipse), `graine ${graine} groupe ${k} pointe`).toBeLessThan(2);
        // Le départ est sur le bord BAS (même ordonnée que les coins bas) et AUCUN coin n'est un départ.
        expect(depart[1], `graine ${graine} groupe ${k}`).toBeCloseTo(rectangle[3]![1], 6);
        for (const coin of coins) expect(Math.hypot(depart[0] - coin[0], depart[1] - coin[1]), `graine ${graine} groupe ${k}`).toBeGreaterThan(20);
        departs.push(depart);
      }
      // Deux flèches, donc deux départs DISTINCTS (et non deux fois le même coin).
      expect(Math.hypot(departs[0]![0] - departs[1]![0], departs[0]![1] - departs[1]![1]), `graine ${graine}`).toBeGreaterThan(50);
    }
  });

  it("aucune flèche ne traverse une forme : aucun point de son trajet n'entre dans le rectangle ni dans l'ellipse", () => {
    for (const graine of GRAINES) {
      const g = groupes(graine);
      const bords = [points(g[0]![0]!), points(g[1]![0]!)];
      for (const k of [2, 3]) {
        for (const trait of g[k]!) {
          // Les points POSÉS sur un bord (le départ, la pointe) sont écartés : c'est le reste du trajet qui compte.
          const dedansUnBord = (p: Point) => bords.some((b) => distanceAuBord(p, b) < 1);
          for (const p of echantillon(points(trait)).filter((x) => !dedansUnBord(x))) {
            for (const [i, bord] of bords.entries()) {
              expect(dedans(p, bord), `graine ${graine} groupe ${k} forme ${i} point ${p.join(",")}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it("aucune flèche ne longe une forme : le bord bas et le bord de l'ellipse ne sont touchés qu'à l'extrémité", () => {
    for (const graine of GRAINES) {
      const g = groupes(graine);
      const rectangle = points(g[0]![0]!);
      const ellipse = points(g[1]![0]!);
      const yBordBas = rectangle[3]![1]!;
      const xDroite = rectangle[1]![0]!;
      for (const k of [2, 3]) {
        const hampe = points(g[k]![0]!);
        // Le bord bas : la hampe s'en écarte dès le départ — tant qu'elle est au-dessus du rectangle, elle passe SOUS
        // son bord bas, à distance — et elle ne recroise sa ligne qu'UNE fois, en montant vers l'ellipse. Avant, la
        // ligne horizontale avait tous ses points SUR cette ligne : elle se confondait avec le bord bas.
        const surLaLigneDuBordBas = (p: Point) => Math.abs(p[1] - yBordBas) < EPAISSEUR_TRAIT_CROQUIS_PLANCHE;
        for (let i = 0; i + 1 < hampe.length; i++) {
          expect(surLaLigneDuBordBas(hampe[i]!) && surLaLigneDuBordBas(hampe[i + 1]!), `graine ${graine} groupe ${k} : segment ${hampe[i]!.join(",")} → ${hampe[i + 1]!.join(",")}`).toBe(false);
        }
        for (const p of hampe.slice(1)) {
          if (p[0] <= xDroite) expect(p[1], `graine ${graine} groupe ${k} point ${p.join(",")}`).toBeGreaterThan(yBordBas + 20);
        }
        // Le bord de l'ellipse n'est touché QUE par la pointe : tout le reste de la hampe en reste à distance.
        for (const p of hampe.slice(0, -1)) expect(distanceAuBord(p, ellipse), `graine ${graine} groupe ${k} point ${p.join(",")}`).toBeGreaterThan(20);
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* Correction 2 · X1-11 et X1-13 : guillemets insécables               */
/* ------------------------------------------------------------------ */

/** Textes écrits dans la case `id` (le titre de la case compris : il ne porte aucun guillemet). */
const lignesDe = (html: string, id: string): string[] => [...caseDe(html, id).matchAll(/>([^<>]+)</g)].map((m) => m[1]!);

describe("FICHE-PLANCHE-2027 · X1-11 et X1-13 : les guillemets restent collés à leur mot", () => {
  const INSECABLE = " ";

  it("dans les quatre formats, « et » sont séparés de leur mot par une espace insécable, jamais par une espace ordinaire", () => {
    for (const format of FORMATS) {
      for (const id of ["x1-11", "x1-13"]) {
        const avecGuillemets = lignesDe(PLAN(format), id).filter((l) => l.includes("«") || l.includes("»"));
        expect(avecGuillemets.length, `${format} ${id} : aucune ligne à guillemets`).toBeGreaterThan(0);
        for (const ligne of avecGuillemets) {
          // Une espace ordinaire après « ou avant » laisserait le guillemet se détacher de son mot (défaut vu en 16:9,
          // 4:5 et 1:1, où la ligne se coupe entre le guillemet et le mot).
          expect(ligne, `${format} ${id} : « ${ligne} »`).not.toMatch(/« /);
          expect(ligne, `${format} ${id} : « ${ligne} »`).not.toMatch(/ »/);
          for (const paire of ligne.matchAll(/«([^«»]*)»/g)) {
            expect(paire[1]!.startsWith(INSECABLE), `${format} ${id} : « ${ligne} »`).toBe(true);
            expect(paire[1]!.endsWith(INSECABLE), `${format} ${id} : « ${ligne} »`).toBe(true);
          }
        }
      }
    }
  });

  it("aucun guillemet ne peut plus se retrouver seul sur une ligne : chaque paire « … » reste entière et pleine", () => {
    for (const format of FORMATS) {
      for (const id of ["x1-11", "x1-13"]) {
        for (const ligne of lignesDe(PLAN(format), id)) {
          expect((ligne.match(/«/g) ?? []).length, `${format} ${id} : « ${ligne} »`).toBe((ligne.match(/»/g) ?? []).length);
          for (const paire of ligne.matchAll(/«([^«»]*)»/g)) expect(paire[1]!.trim().length, `${format} ${id} : « ${ligne} »`).toBeGreaterThan(0);
        }
      }
    }
  });
});
