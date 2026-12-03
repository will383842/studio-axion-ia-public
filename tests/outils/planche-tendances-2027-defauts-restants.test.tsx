/**
 * PLANCHES-V4-X1-V1 — les trois défauts restants des planches d'effets V4, sur la planche « tendances 2027 » :
 * X1-08 (les deux flèches reliées aux formes, extrémités sur les bords), X1-16 (graduations qui ne se chevauchent
 * plus en 16:9, « 0 % » qui ne touche plus son trait en 9:16), X1-02 (les trois lignes de texte à la même largeur
 * d'alignement). Balisage statique et géométrie pure, aucun rendu Remotion.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FORMATS_PLANCHE, PlancheTendances2027, contenuCase, casesDeLaPlanche } from "../../outils/tendances-2027/PlancheTendances2027";
import { ECART_GRADUATION, TAILLE_GRADUATION, barreTemps, graduationsEnPx, reperesEnPx } from "../../src/briques/motion/petits-objets/barre-temps";

const PLAN = (format: keyof typeof FORMATS_PLANCHE, graine = 1) => renderToStaticMarkup(createElement(PlancheTendances2027, { format, graine }));

/** Balisage de la case `id` : de son `data-case` jusqu'au suivant. */
function caseDe(html: string, id: string): string {
  const i = html.indexOf(`data-case="${id}"`);
  expect(i, id).toBeGreaterThanOrEqual(0);
  const j = html.indexOf("data-case=", i + 10);
  return html.slice(i, j < 0 ? undefined : j);
}

/** Points d'un trait, dans l'ordre écrit. */
const points = (trait: string): string[] => trait.split(" ");
/** Points de tous les traits d'un groupe de la case. */
const pointsDuGroupe = (groupe: readonly string[]): string[] => groupe.flatMap(points);
const premier = (p: string): string => p.split(" ")[0]!;
const dernier = (p: string): string => p.split(" ").at(-1)!;

/* ------------------------------------------------------------------ */
/* Défaut 1 · X1-08 croquis : les deux flèches reliées aux formes      */
/* ------------------------------------------------------------------ */

describe("défaut 1 · X1-08 croquis : les deux flèches reliées aux formes, extrémités sur les bords", () => {
  const groupes = (graine: number): string[][] =>
    caseDe(PLAN("9x16", graine), "x1-08")
      .split("<g transform=")
      .slice(1)
      .map((g) => [...g.matchAll(/points="([^"]+)"/g)].map((m) => m[1]!));

  it("les quatre formes de base sont là, dans le même repère, et se referment", () => {
    for (const graine of [1, 7, 12]) {
      const g = groupes(graine);
      expect(g).toHaveLength(4);
      expect(premier(g[0]![0]!)).toBe(dernier(g[0]![0]!));
      expect(premier(g[1]![0]!)).toBe(dernier(g[1]![0]!));
      const [hampe, aile1, aile2] = g[2]!;
      expect(g[2]).toHaveLength(3);
      expect(premier(aile1!)).toBe(dernier(hampe!));
      expect(premier(aile2!)).toBe(dernier(hampe!));
    }
  });

  it("les deux flèches partent du bord BAS du rectangle (aucun coin), à deux endroits distincts", () => {
    const coords = (p: string): [number, number] => p.split(",").map(Number) as [number, number];
    for (const graine of [1, 7, 12]) {
      const g = groupes(graine);
      const rectangle = points(g[0]![0]!);
      const coins = [rectangle[0]!, rectangle[1]!, rectangle[2]!, rectangle[3]!].map(coords);
      const yBordBas = coords(rectangle[3]!)[1];
      const departs = [premier(g[2]![0]!), premier(g[3]![0]!)].map(coords);
      for (const [i, depart] of departs.entries()) {
        // FICHE-PLANCHE-2027 : le départ est posé sur le bord BAS (même ordonnée que les coins bas), entre les coins.
        expect(depart[1], `graine ${graine} départ ${i}`).toBeCloseTo(yBordBas, 6);
        expect(depart[0], `graine ${graine} départ ${i}`).toBeGreaterThan(coords(rectangle[0]!)[0]);
        expect(depart[0], `graine ${graine} départ ${i}`).toBeLessThan(coords(rectangle[1]!)[0]);
        // Aucun coin n'est un départ : avant, les deux flèches partaient des coins bas et traversaient le carré.
        for (const coin of coins) {
          expect(Math.max(Math.abs(depart[0] - coin[0]), Math.abs(depart[1] - coin[1])), `graine ${graine} départ ${i}`).toBeGreaterThan(20);
        }
      }
      expect(departs[0], `graine ${graine}`).not.toEqual(departs[1]);
    }
  });

  it("les pointes sont SUR le bord de l'ellipse, et aucun point ne sort de la toile", () => {
    for (const graine of [1, 7, 12]) {
      const g = groupes(graine);
      // FINITIONS-PLANCHES-V4 (défaut 1) : les deux flèches ARRIVENT sur l'ellipse, pas sur le bord de la toile.
      const ellipse = points(g[1]![0]!);
      expect(ellipse, `graine ${graine} hampe`).toContain(dernier(g[2]![0]!));
      expect(ellipse, `graine ${graine} ligne`).toContain(dernier(g[3]![0]!));
      for (const p of pointsDuGroupe(g.flat())) {
        const [x, y] = p.split(",").map(Number) as [number, number];
        expect(Number.isFinite(x) && Number.isFinite(y), `${graine} ${p}`).toBe(true);
        expect(x, `${graine} ${p}`).toBeGreaterThanOrEqual(0);
        expect(x, `${graine} ${p}`).toBeLessThanOrEqual(1000);
        expect(y, `${graine} ${p}`).toBeGreaterThanOrEqual(0);
        expect(y, `${graine} ${p}`).toBeLessThanOrEqual(1000);
      }
    }
  });

  it("les formes se touchent : l'ellipse sur le bord droit du rectangle", () => {
    const g = groupes(1);
    const rectangle = points(g[0]![0]!);
    const bordDroit = Number(rectangle[1]!.split(",")[0]);
    const gaucheDeLEllipse = Math.min(...pointsDuGroupe(g[1]!).map((p) => Number(p.split(",")[0])));
    expect(gaucheDeLEllipse).toBe(bordDroit);
  });
});

/* ------------------------------------------------------------------ */
/* Défaut 2 · X1-16 barre de temps : des graduations lisibles          */
/* ------------------------------------------------------------------ */

describe("défaut 2 · X1-16 barre de temps : les graduations ne se chevauchent plus", () => {
  const zone = { haut: 8, droite: 10, bas: 15, gauche: 5 };
  const b = barreTemps({ image: 60, dureeImages: 100, zone, fond: "ivoire" });

  it("la géométrie pure est en px du cadre, indépendante du temps", () => {
    const cadre = { largeur: 277.12, hauteur: 209.8 };
    expect(graduationsEnPx(b, cadre)).toEqual(graduationsEnPx(barreTemps({ image: 5, dureeImages: 100, zone, fond: "ivoire" }), cadre));
    expect(reperesEnPx(b, cadre)).toEqual(reperesEnPx(barreTemps({ image: 5, dureeImages: 100, zone, fond: "ivoire" }), cadre));
    for (const g of graduationsEnPx(b, cadre)) expect(g.texte).toBe(`${g.part} %`);
  });

  it("aucune graduation n'en recouvre une autre, et aucune ne touche son trait, dans les quatre formats", () => {
    for (const format of Object.keys(FORMATS_PLANCHE) as (keyof typeof FORMATS_PLANCHE)[]) {
      const c = caseDe(PLAN(format), "x1-16");
      const contenu = /data-contenu="([\d.]+) ([\d.]+)"/.exec(c);
      expect(contenu, format).not.toBeNull();
      const [L, H] = [Number(contenu![1]), Number(contenu![2])];
      const g = [...c.matchAll(/data-graduation="(\d+)"[^>]*data-boite="([^"]+)"[^>]*font-size:(\d+)px/g)].map((m) => {
        const [x, y, largeur, hauteur] = m[2]!.split(" ").map(Number) as [number, number, number, number];
        return { part: Number(m[1]), taille: Number(m[3]), x, y, largeur, hauteur };
      });
      const traits = [...c.matchAll(/data-repere="([\d.]+)"[^>]*data-boite="([^"]+)"/g)].map((m) => {
        const [x, y, largeur, hauteur] = m[2]!.split(" ").map(Number) as [number, number, number, number];
        return { position: Number(m[1]), x, y, largeur, hauteur };
      });
      expect(g.map((x) => x.part), format).toEqual([0, 25, 50, 75, 100]);
      expect(traits, format).toHaveLength(5);
      for (let i = 0; i < g.length; i++) {
        const graduation = g[i]!;
        expect(graduation.taille, `${format} ${graduation.part}`).toBeGreaterThanOrEqual(16);
        expect(graduation.x, format).toBeGreaterThanOrEqual(0);
        expect(graduation.x + graduation.largeur, format).toBeLessThanOrEqual(L + 1e-9);
        expect(graduation.y, format).toBeGreaterThanOrEqual(0);
        expect(graduation.y + graduation.hauteur, format).toBeLessThanOrEqual(H + 1e-9);
        // « 0 % » (et toutes les autres) AU-DESSUS de son trait : il ne le touche pas.
        expect(graduation.y + graduation.hauteur, `${format} ${graduation.part}`).toBeLessThanOrEqual(traits[i]!.y);
        // Elle reste centrée sous son repère (à 4 px près, le temps de ne pas sortir de la case).
        expect(Math.abs(graduation.x + graduation.largeur / 2 - (traits[i]!.x + traits[i]!.largeur / 2)), `${format} ${graduation.part}`).toBeLessThanOrEqual(4);
        if (i === 0) continue;
        // Défaut 2 : « 75 % » et « 100 % » ne se chevauchent plus, dans la case étroite du 16:9 comme ailleurs.
        expect(g[i]!.x - (g[i - 1]!.x + g[i - 1]!.largeur), `${format} ${g[i - 1]!.part} % / ${g[i]!.part} %`).toBeGreaterThan(0);
      }
    }
  });

  it("la case 16:9 est bien la plus étroite : c'est là que « 75 % » et « 100 % » se chevauchaient", () => {
    const c = casesDeLaPlanche("16x9").find((x) => x.id === "x1-16")!;
    const contenu = contenuCase(c, "16x9");
    expect(contenu.largeur).toBeLessThan(contenuCase(casesDeLaPlanche("9x16").find((x) => x.id === "x1-16")!, "9x16").largeur);
    const g = graduationsEnPx(b, contenu);
    const avantDerniere = g[g.length - 2]!;
    const derniere = g[g.length - 1]!;
    expect(derniere.x - (avantDerniere.x + avantDerniere.largeur)).toBeGreaterThanOrEqual(ECART_GRADUATION);
    expect(TAILLE_GRADUATION).toBeGreaterThanOrEqual(16);
  });
});

/* ------------------------------------------------------------------ */
/* Défaut 3 · X1-02 boîte arrondie : même largeur d'alignement          */
/* ------------------------------------------------------------------ */

describe("défaut 3 · X1-02 boîte arrondie : les trois lignes de texte à la même largeur d'alignement", () => {
  it("la boîte est un rectangle aux coins arrondis, pas un escalier", () => {
    const c = caseDe(PLAN("9x16"), "x1-02-boite");
    const d = /<path[^>]* d="([^"]+)"/.exec(c)![1]!;
    const xs = [...new Set([...d.matchAll(/[ML]([\d.-]+) /g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
    const ys = [...new Set([...d.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
    // Deux bords (0 et 350 en x, 0 et 356 en y) et l'entrée des arrondis (24) : aucune largeur intermédiaire.
    // La largeur vient de la mesure RÉELLE de Manrope gras (`largeurMotX102`) : 292 px, pas l'ancienne estimation.
    expect(xs).toEqual([0, 24, 268, 292]);
    expect(ys).toEqual([0, 24, 332, 356]);
  });

  it("les trois mots sont centrés dans cette largeur d'alignement commune", () => {
    const c = caseDe(PLAN("9x16"), "x1-02-boite");
    const textes = [...c.matchAll(/<text x="([\d.]+)"[^>]*text-anchor="middle"[^>]*>([^<]+)</g)];
    expect(textes.map((m) => m[2])).toEqual(["Vous", "pouvez", "relancer"]);
    for (const m of textes) expect(Number(m[1])).toBeCloseTo(292 / 2, 6);
  });
});
