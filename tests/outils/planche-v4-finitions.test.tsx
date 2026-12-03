/**
 * PLANCHES-V4-FINITIONS-V1 — finitions vues sur les planches finales du 02/12 :
 * X1-08 (les deux flèches partent et arrivent sur le bord d'une forme, à moins de 2 px), rouleaux (Manrope),
 * anneau n°2 (« % » collé au « 12,5 », au moins 32 px sur 1080), X1-03 (contenu contrasté sur fond noir) et
 * gabarit B de la planche d'apparition (phrase « Ton droit reste gratuit ici », pied de page qui ne recouvre plus
 * un mot). Balisage statique et géométrie pure, aucun rendu Remotion.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PlancheTendances2027 } from "../../outils/tendances-2027/PlancheTendances2027";
import { PlancheApparition, PHRASES_PLANCHE } from "../../outils/planche-apparition/PlancheApparition";
import { PlancheObjetsAttente, pagesPlancheObjets } from "../../outils/planche-objets/PlancheObjetsAttente";
import { EXEMPLES_ANNEAU } from "../../src/briques/motion/petits-objets/anneau-donnees";
import { EXEMPLES_ROULEAU, OBJET_COMPTEUR_ROULEAU } from "../../src/briques/motion/petits-objets/compteur-rouleau";
import { largeurMot } from "../../src/briques/sous-titres/mesure";

const PLAN = (graine = 1) => renderToStaticMarkup(createElement(PlancheTendances2027, { format: "9x16", graine }));

/** Balisage de la case `id` : de son `data-case` jusqu'au suivant. */
function caseDe(html: string, id: string): string {
  const i = html.indexOf(`data-case="${id}"`);
  expect(i, id).toBeGreaterThanOrEqual(0);
  const j = html.indexOf("data-case=", i + 10);
  return html.slice(i, j < 0 ? undefined : j);
}

/** Balisage de l'objet `id` de la planche des objets : de son `data-objet` jusqu'au suivant. */
function objetDe(html: string, id: string): string {
  const i = html.indexOf(`data-objet="${id}"`);
  expect(i, id).toBeGreaterThanOrEqual(0);
  const j = html.indexOf('data-objet="', i + 12);
  return html.slice(i, j < 0 ? undefined : j);
}

type Point = [number, number];
const points = (trait: string): Point[] => trait.split(" ").map((p) => p.split(",").map(Number) as Point);

/** Distance d'un point au segment [a, b]. */
function distanceSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const carre = dx * dx + dy * dy;
  const t = carre === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / carre));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Distance d'un point au bord d'une forme (polyligne fermée). */
function distanceAuBord(p: Point, forme: readonly Point[]): number {
  let min = Infinity;
  for (let i = 0; i + 1 < forme.length; i++) min = Math.min(min, distanceSegment(p, forme[i]!, forme[i + 1]!));
  return min;
}

/* ------------------------------------------------------------------ */
/* 1 · X1-08 : chaque extrémité des deux flèches est SUR un bord        */
/* ------------------------------------------------------------------ */

describe("X1-08 · les deux flèches partent et arrivent sur le bord d'une forme", () => {
  const groupes = (graine: number): string[][] =>
    caseDe(PLAN(graine), "x1-08")
      .split("<g transform=")
      .slice(1)
      .map((g) => [...g.matchAll(/points="([^"]+)"/g)].map((m) => m[1]!));

  it("chaque extrémité est à moins de 2 px du bord du rectangle ou de l'ellipse", () => {
    for (const graine of [1, 7, 12]) {
      const g = groupes(graine);
      expect(g).toHaveLength(4);
      const bords: Point[][] = [points(g[0]![0]!), points(g[1]![0]!)];
      const hampe = points(g[2]![0]!);
      const ligne = points(g[3]![0]!);
      const extremities: Point[] = [hampe[0]!, hampe.at(-1)!, ligne[0]!, ligne.at(-1)!];
      for (const e of extremities) {
        const d = Math.min(...bords.map((b) => distanceAuBord(e, b)));
        expect(d, `graine ${graine} extrémité ${e.join(",")}`).toBeLessThan(2);
      }
    }
  });

  it("les départs sont sur le rectangle et les arrivées sur l'ellipse", () => {
    for (const graine of [1, 7, 12]) {
      const g = groupes(graine);
      const rectangle = points(g[0]![0]!);
      const ellipse = points(g[1]![0]!);
      const hampe = points(g[2]![0]!);
      const ligne = points(g[3]![0]!);
      expect(distanceAuBord(hampe[0]!, rectangle), `graine ${graine}`).toBeLessThan(2);
      // FICHE-PLANCHE-2027 : le départ est posé sur le bord BAS (même ordonnée que les coins bas), plus sur un coin.
      expect(hampe[0]![1], `graine ${graine}`).toBeCloseTo(rectangle[3]![1]!, 6);
      expect(distanceAuBord(ligne[0]!, rectangle), `graine ${graine}`).toBeLessThan(2);
      expect(ligne[0]![1], `graine ${graine}`).toBeCloseTo(rectangle[3]![1]!, 6);
      expect(ellipse, `graine ${graine}`).toContainEqual(hampe.at(-1)!);
      expect(ellipse, `graine ${graine}`).toContainEqual(ligne.at(-1)!);
    }
  });
});

/* ------------------------------------------------------------------ */
/* 2 · Compteurs à rouleau : Manrope, pas une police de repli          */
/* ------------------------------------------------------------------ */

describe("compteurs à rouleau · Manrope", () => {
  it("chaque texte du rouleau demande Manrope en première famille", () => {
    const m = renderToStaticMarkup(
      createElement(OBJET_COMPTEUR_ROULEAU.Rendu as never, {
        image: 50,
        fps: 25,
        dureeImages: 100,
        fond: "ivoire",
        ton: "neutre",
        graine: 7,
        parametres: EXEMPLES_ROULEAU[0],
      } as never),
    );
    const familles = [...m.matchAll(/font-family="([^"]*)"/g)].map((x) => x[1]!.replace(/&quot;/g, '"'));
    expect(familles.length).toBeGreaterThan(0);
    for (const f of familles) {
      const premiere = f.split(",")[0]!.trim().replace(/^"|"$/g, "");
      expect(premiere, f).toContain("Manrope");
    }
    expect(m).not.toMatch(/Arial|Times New Roman|Times\b/);
  });

  it("le compteur de la planche est peint avec Manrope", () => {
    const h = pagesPlancheObjets("9x16").map((p) => renderToStaticMarkup(createElement(PlancheObjetsAttente, { fond: "ivoire", format: "9x16", page: p.numero }))).join("");
    const c = objetDe(h, "objet-compteur-rouleau#1");
    expect(c).toContain("Manrope");
  });
});

/* ------------------------------------------------------------------ */
/* 3 · Anneau n°2 : « % » collé au « 12,5 », au moins 32 px sur 1080    */
/* ------------------------------------------------------------------ */

describe("anneau n°2 · 12,5 %", () => {
  it("le « % » est sur la même ligne, juste après le nombre, et mesure au moins 32 px", () => {
    // PLANCHE-OBJETS-FORMATS-V1 (défaut 2 du 03/12) : en 9x16 la page a la hauteur du format, donc UNE case par
    // page — l'anneau n°2 n'est plus sur la page 1. On recolle toutes les pages, comme pour les rouleaux ci-dessus.
    const h = pagesPlancheObjets("9x16").map((p) => renderToStaticMarkup(createElement(PlancheObjetsAttente, { fond: "ivoire", format: "9x16", page: p.numero }))).join("");
    const c = objetDe(h, "objet-anneau-donnees#2");
    const cote = Number(/data-case="[\d.]+,([\d.]+),([\d.]+)"/.exec(c)?.[2]);
    expect(cote).toBe(1080);
    const chiffre = /<text data-role="chiffre" x="([\d.-]+)" y="([\d.-]+)"[^>]*font-size="([\d.]+)"/.exec(c);
    const unite = /<text data-role="unite" x="([\d.-]+)" y="([\d.-]+)"[^>]*font-size="([\d.]+)"/.exec(c);
    expect(chiffre, "chiffre").not.toBeNull();
    expect(unite, "unité").not.toBeNull();
    const [xChiffre, yChiffre, tailleChiffre] = chiffre!.slice(1).map(Number) as [number, number, number];
    const [xUnite, yUnite, tailleUnite] = unite!.slice(1).map(Number) as [number, number, number];
    // Même ligne de base : le « % » colle au nombre.
    expect(yUnite).toBe(yChiffre);
    // Taille rendue sur une planche de 1080 de large (toile de 1000 unités).
    const taillePx = (tailleUnite * cote) / 1000;
    expect(taillePx).toBeGreaterThanOrEqual(32);
    // Aucun grand blanc entre le nombre et son unité (mesure réelle de Manrope, comme le rendu).
    const largeurNombre = largeurMot(EXEMPLES_ANNEAU[1].valeur.toFixed(1).replace(".", ","), "Manrope ExtraBold", tailleChiffre);
    const ecart = xUnite - (xChiffre + largeurNombre);
    expect(ecart, "écart nombre/%").toBeGreaterThanOrEqual(0);
    expect(ecart, "écart nombre/%").toBeLessThanOrEqual(12);
  });
});

/* ------------------------------------------------------------------ */
/* 4 · X1-03 : contenu plein et contrasté sur la plaque noire          */
/* ------------------------------------------------------------------ */

describe("X1-03 · fenêtre inclinée, contenu plein sur fond noir", () => {
  it("le panneau est entièrement opaque et la fenêtre encore inclinée", () => {
    const c = caseDe(PLAN(1), "x1-03");
    const panneau = /<rect[^>]*fill="#FAF9F5"[^>]*fill-opacity="([\d.]+)"/.exec(c);
    expect(panneau, "panneau").not.toBeNull();
    expect(Number(panneau![1])).toBe(1);
    expect(Number(/rotateX\(([\d.]+)deg\)/.exec(c)?.[1])).toBeGreaterThan(0);
    expect(c).toContain("Mon espace");
  });
});

/* ------------------------------------------------------------------ */
/* 5 · Gabarit B : phrase « Ton droit reste gratuit ici », pied au flux */
/* ------------------------------------------------------------------ */

describe("gabarit B · phrase et pied de page", () => {
  it("la phrase « Ton droit reste gratuit ici » est montrée, ainsi que « jamais »", () => {
    const phrase = PHRASES_PLANCHE.find((p) => p.mots.map((m) => m.mot).join(" ") === "Ton droit reste gratuit ici");
    expect(phrase, "phrase du gabarit B").toBeDefined();
    const h = renderToStaticMarkup(createElement(PlancheApparition, { fond: "ivoire" }));
    for (const mot of ["Ton", "droit", "reste", "gratuit", "ici", "jamais"]) expect(h).toContain(`>${mot}<`);
  });

  it("le pied de page est dans le flux, après « jamais », et ne peut plus le recouvrer", () => {
    const h = renderToStaticMarkup(createElement(PlancheApparition, { fond: "ivoire" }));
    const pied = /<div data-pied-de-page="" style="([^"]*)"/.exec(h);
    expect(pied, "pied de page").not.toBeNull();
    expect(pied![1]).not.toContain("position:absolute");
    expect(h.indexOf("data-pied-de-page")).toBeGreaterThan(h.lastIndexOf(">jamais<"));
  });
});
