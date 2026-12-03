/**
 * CORRECTIONS-PLANCHES-V4 — les dix défauts relevés sur les planches d'effets V4 : police Manrope chargée dans le
 * rendu, cartes à cocher hors du visage, tailles de texte lisibles, anneau qui ne chevauche plus, et les pièces X1
 * de la planche « tendances 2027 » (02, 03, 05, 08, 16). Aucun rendu Remotion : balisage statique et géométrie pure.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CHARTE_AXION } from "../../src/briques/jetons-motion";
import { TAILLE_TEXTE_OBJET_MIN } from "../../src/briques/motion/jetons";
import { BANDE_SOUS_TITRES, ZONE_VISAGE_OBJETS } from "../../src/briques/motion/petits-objets/zones";
import { EXEMPLES_CARTES, OBJET_CARTES_COCHE } from "../../src/briques/motion/petits-objets/cartes";
import { EXEMPLES_ANNEAU, OBJET_ANNEAU_DONNEES } from "../../src/briques/motion/petits-objets/anneau-donnees";
import { EXEMPLES_GROS_CHIFFRE, OBJET_GROS_CHIFFRE } from "../../src/briques/motion/petits-objets/gros-chiffre";
import { FORMES_CROQUIS } from "../../src/briques/motion/petits-objets/croquis";
import { DESCRIPTION_VERRE } from "../../src/briques/motion/habillage-commun/verre";
import { REPERES_BARRE_TEMPS, barreTemps } from "../../src/briques/motion/petits-objets/barre-temps";
import { cheminBoiteArrondie } from "../../src/briques/sous-titres/boite-arrondie";
import { objetsDepuisMots } from "../../src/briques/plan-scenes-objets/regles";
import { MARGE_BOITE_X102, PlancheTendances2027, lignesBoiteX102 } from "../../outils/tendances-2027/PlancheTendances2027";
import type { FondAxion } from "../../src/briques/jetons-motion";

const RACINE = join(__dirname, "..", "..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf8");

/** Balisage de la case `id` : de son `data-case` jusqu'au suivant. */
function caseDe(html: string, id: string): string {
  const i = html.indexOf(`data-case="${id}"`);
  expect(i, id).toBeGreaterThanOrEqual(0);
  const j = html.indexOf("data-case=", i + 10);
  return html.slice(i, j < 0 ? undefined : j);
}

const PLAN_9X16 = renderToStaticMarkup(createElement(PlancheTendances2027, { format: "9x16" }));
const chevauche = (a: { x: number; y: number; largeur: number; hauteur: number }, b: { x: number; y: number; largeur: number; hauteur: number }): boolean =>
  a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;
/** Part de la taille de police occupée par la hauteur des capitales (Manrope). */
const HAUTEUR_GLYPHE = 0.72;
const hautDuGlyphe = (y: number, taille: number) => y - HAUTEUR_GLYPHE * taille;
/** Largeur estimée d'un texte, en unités de la toile (0,62 em par caractère en Manrope). */
const largeurTexte = (texte: string, taille: number) => texte.length * taille * 0.62;

function rendreObjet(def: { Rendu: (p: never) => unknown }, parametres: unknown, fond: FondAxion = "ivoire"): string {
  return renderToStaticMarkup(createElement(def.Rendu as never, { image: 40, fps: 25, dureeImages: 60, fond, ton: "neutre", graine: 7, parametres } as never) as never);
}

/* ------------------------------------------------------------------ */
/* 1. Police Manrope partout, chargée dans le rendu                    */
/* ------------------------------------------------------------------ */

describe("défaut 1 · Manrope chargée dans le rendu, aucun repli nommé", () => {
  it("les deux scripts de planche chargent la police de marque avant de rendre", () => {
    for (const f of ["outils/tendances-2027/planche.mts", "outils/planche-objets/planche.mts"]) {
      const s = lire(f);
      expect(s, f).toContain("commune/police-marque");
      expect(s, f).toMatch(/chargerPoliceMarque\(\)/);
    }
  });
  it("la planche X1 ne demande que Manrope (aucun Times, aucun Arial)", () => {
    const s = lire("outils/tendances-2027/PlancheTendances2027.tsx");
    expect(s).not.toMatch(/\bTimes\b|\bArial\b/);
    const familles = [...PLAN_9X16.matchAll(/font-family:([^;"]+)/g)].map((m) => m[1]);
    expect(familles.length).toBeGreaterThan(10);
    for (const f of familles) expect(f).toContain("Manrope");
  });
  it("la planche des familles (pastilles, chiffres, cartons, anneaux) charge Manrope à la racine", () => {
    expect(lire("studio-rendu/compositions/petits-objets/planche/RacinePlanches.tsx")).toContain("chargerPoliceMarque()");
    const s = lire("studio-rendu/compositions/petits-objets/planche/PlancheEtiquettes.tsx");
    // Aucune police écrite en dur : les pièces portent la pile de la charte (Manrope).
    expect(s).not.toMatch(/fontFamily:\s*["'`]/);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Cartes à cocher : jamais sur le visage                           */
/* ------------------------------------------------------------------ */

describe("défaut 2 · cartes à cocher sous le visage", () => {
  it("les trois exemples sont sous le visage et hors de la bande des sous-titres", () => {
    for (const e of EXEMPLES_CARTES) {
      expect(chevauche(e.boite, ZONE_VISAGE_OBJETS), JSON.stringify(e.boite)).toBe(false);
      expect(chevauche(e.boite, BANDE_SOUS_TITRES), JSON.stringify(e.boite)).toBe(false);
      expect(OBJET_CARTES_COCHE.valider(e), JSON.stringify(e.boite)).not.toBeNull();
    }
  });
  it("la règle Studio « énumération dite » pose la boîte sous le visage elle aussi", () => {
    const mots = "d'abord le devis, ensuite la facture, enfin le paiement.".split(/\s+/).map((texte, i) => ({ texte, debutMs: i * 400, finMs: i * 400 + 350 }));
    const r = objetsDepuisMots(mots, { permis: ["objet-cartes-coche"] });
    expect(r).toHaveLength(1);
    const boite = (r[0]!.parametres as { boite: { x: number; y: number; largeur: number; hauteur: number } }).boite;
    expect(chevauche(boite, ZONE_VISAGE_OBJETS)).toBe(false);
    expect(chevauche(boite, BANDE_SOUS_TITRES)).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Tailles minimales lisibles                                       */
/* ------------------------------------------------------------------ */

describe("défaut 3 · 32 px au moins sur une vidéo 9:16 de 1080 px de large", () => {
  it("le plancher tient dans la zone sûre « bas » (90 % × 34 % d'une 9:16)", () => {
    const echelle = Math.min((90 / 100) * 1080, (34 / 100) * 1920) / 1000;
    expect(TAILLE_TEXTE_OBJET_MIN * echelle).toBeGreaterThanOrEqual(32);
  });
  it("gros chiffre : « minutes » et « mots » sont au plancher", () => {
    for (const p of EXEMPLES_GROS_CHIFFRE.filter((e) => e.unite)) {
      const m = rendreObjet(OBJET_GROS_CHIFFRE, p);
      const taille = Number(/data-role="unite"[^>]*font-size="([\d.]+)"/.exec(m)?.[1]);
      expect(taille, p.unite).toBeGreaterThanOrEqual(TAILLE_TEXTE_OBJET_MIN);
      expect(largeurTexte(p.unite!, taille), p.unite).toBeLessThanOrEqual(1000);
    }
  });
  it("anneau : « des visiteurs » et « sur quatre » sont au plancher et tiennent dans la toile", () => {
    for (const p of EXEMPLES_ANNEAU.filter((e) => e.libelle)) {
      const m = rendreObjet(OBJET_ANNEAU_DONNEES, p);
      const taille = Number(/data-role="libelle"[^>]*font-size="([\d.]+)"/.exec(m)?.[1]);
      expect(taille, p.libelle).toBeGreaterThanOrEqual(TAILLE_TEXTE_OBJET_MIN);
      expect(largeurTexte(p.libelle!, taille), p.libelle).toBeLessThanOrEqual(1000);
    }
  });
  it("cartes à cocher : le texte d'une et de deux cartes atteint le plancher", () => {
    const tailles = EXEMPLES_CARTES.map((p) => {
      const m = rendreObjet(OBJET_CARTES_COCHE, p);
      return Math.min(...[...m.matchAll(/<text[^>]*font-size="([\d.]+)"/g)].map((x) => Number(x[1])));
    });
    expect(tailles[0]).toBeGreaterThanOrEqual(TAILLE_TEXTE_OBJET_MIN);
    expect(tailles[1]).toBeGreaterThanOrEqual(TAILLE_TEXTE_OBJET_MIN);
    // Quatre cartes empilées : la hauteur disponible sous les sous-titres (30 % du cadre) borne le texte — il prend
    // tout ce que la carte permet, jamais les 12 unités d'avant.
    expect(tailles[2]).toBeGreaterThanOrEqual(38);
    for (const t of tailles) expect(t).toBeGreaterThan(12);
  });
});

/* ------------------------------------------------------------------ */
/* 4. Anneau de données : chiffre et libellé hors de l'anneau          */
/* ------------------------------------------------------------------ */

describe("défaut 4 · anneau-donnees#1 : ni l'anneau, ni la tête", () => {
  const m = rendreObjet(OBJET_ANNEAU_DONNEES, EXEMPLES_ANNEAU[0]);
  const cercle = /data-role="reste"[^>]*cx="([\d.]+)"[^>]*cy="([\d.]+)"[^>]*r="([\d.]+)"[^>]*stroke-width="([\d.]+)"/.exec(m);
  const basDeLAnneau = Number(cercle?.[2]) + Number(cercle?.[3]) + Number(cercle?.[4]) / 2;
  const basDeLaTete = ((ZONE_VISAGE_OBJETS.y + ZONE_VISAGE_OBJETS.hauteur) / 100) * 1000;
  const ligne = (role: string) => {
    const r = new RegExp(`data-role="${role}"[^>]*y="([\\d.]+)"[^>]*font-size="([\\d.]+)"`).exec(m);
    return { y: Number(r?.[1]), taille: Number(r?.[2]) };
  };

  it("le chiffre, l'unité et le libellé sont SOUS le bord bas de l'anneau", () => {
    expect(cercle, "anneau").not.toBeNull();
    for (const role of ["chiffre", "unite", "libelle"]) {
      const l = ligne(role);
      expect(Number.isFinite(l.y) && l.taille > 0, role).toBe(true);
      expect(hautDuGlyphe(l.y, l.taille), role).toBeGreaterThan(basDeLAnneau);
    }
  });
  it("ils sont aussi sous la zone du visage de la silhouette témoin", () => {
    for (const role of ["chiffre", "unite", "libelle"]) {
      const l = ligne(role);
      expect(hautDuGlyphe(l.y, l.taille), role).toBeGreaterThan(basDeLaTete);
    }
  });
  it("le libellé écrit reste celui fourni", () => {
    expect(m).toContain(">des visiteurs<");
  });
});

/* ------------------------------------------------------------------ */
/* 5 à 10. Les pièces X1 de la planche « tendances 2027 »              */
/* ------------------------------------------------------------------ */

describe("défaut 5 · X1-03 fenêtre inclinée : plus de rectangle vide", () => {
  const c = caseDe(PLAN_9X16, "x1-03");
  it("la fenêtre est posée sur une plaque noire de la charte, donc lisible", () => {
    expect(c).toContain(`background:${CHARTE_AXION.noir}`);
  });
  it("la fenêtre est toujours inclinée et son contenu est peint", () => {
    expect(Number(/rotateX\(([\d.]+)deg\)/.exec(c)?.[1])).toBeGreaterThan(0);
    const panneau = /<rect[^>]*fill="#FAF9F5"[^>]*fill-opacity="([\d.]+)"/.exec(c);
    expect(Number(panneau?.[1])).toBeGreaterThan(0);
    expect((c.match(/<rect[^>]*fill="#E8E6DC"/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(c).toContain("Mon espace");
  });
});

describe("défaut 6 · X1-02 boîte arrondie : forme propre, lignes alignées", () => {
  const mots = ["Vous", "pouvez", "relancer"];
  const { lignes, largeurVue, hauteurVue } = lignesBoiteX102(mots);
  it("chaque ligne a la largeur de SON mot (le plus long n'est plus dans la plus étroite)", () => {
    expect(lignes).toHaveLength(3);
    expect(lignes[0]!.largeur).toBeLessThan(lignes[1]!.largeur);
    expect(lignes[1]!.largeur).toBeLessThan(lignes[2]!.largeur);
  });
  it("les lignes sont centrées sur le même axe et tiennent dans la vue", () => {
    const centres = lignes.map((l) => l.x + l.largeur / 2);
    for (const c of centres) expect(c).toBeCloseTo(largeurVue / 2, 6);
    for (const l of lignes) {
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.y).toBeGreaterThanOrEqual(0);
      expect(l.x + l.largeur).toBeLessThanOrEqual(largeurVue + 1e-9);
      expect(l.y + l.hauteur).toBeLessThanOrEqual(hauteurVue + 1e-9);
    }
  });
  it("le chemin est fermé, sans valeur aberrante", () => {
    const d = cheminBoiteArrondie(lignes, { rayon: 24, marge: MARGE_BOITE_X102 });
    expect(d.startsWith("M")).toBe(true);
    expect(d.trim().endsWith("Z")).toBe(true);
    expect(d).not.toMatch(/NaN|Infinity/);
  });
  it("le balisage écrit chaque mot au centre de sa ligne", () => {
    const c = caseDe(PLAN_9X16, "x1-02-boite");
    const x = [...c.matchAll(/<text x="([\d.]+)"[^>]*text-anchor="middle"[^>]*>([^<]+)</g)];
    expect(x.map((m) => m[2])).toEqual(mots);
    for (const m of x) expect(Number(m[1])).toBeCloseTo(largeurVue / 2, 6);
  });
});

describe("défaut 8 · X1-05 zoom sur le mot : le libellé « échelle » n'est plus coupé", () => {
  for (const id of ["x1-05-a", "x1-05-b", "x1-05-c"]) {
    it(`${id} : le libellé a sa propre bande, lisible et jamais recouverte`, () => {
      const c = caseDe(PLAN_9X16, id);
      const legende = /<div data-legende-echelle="" style="([^"]*)">([^<]*)<\/div>/.exec(c);
      expect(legende, id).not.toBeNull();
      const [, style, contenu] = legende!;
      expect(contenu).toMatch(/^échelle [\d.,]+ \/ 8$/);
      expect(Number(/font-size:(\d+)px/.exec(style!)?.[1]), id).toBeGreaterThanOrEqual(18);
      expect(style).toContain("white-space:nowrap");
      // La bande du mot est FERMÉE avant la légende : le mot grossi (×3,1 au dernier instant) ne peut plus passer dessus.
      const avant = c.slice(0, c.indexOf("data-legende-echelle"));
      const depuisLeMot = avant.slice(avant.indexOf("data-echelle-mot"));
      expect((depuisLeMot.match(/<\/div>/g) ?? []).length, id).toBeGreaterThanOrEqual(2);
    });
  }
});

describe("défaut 9 · X1-16 barre de temps : des repères lisibles", () => {
  const zone = { haut: 8, droite: 10, bas: 15, gauche: 5 };
  const b = barreTemps({ image: 60, dureeImages: 100, zone, fond: "ivoire" });
  it("les repères couvrent le rail de bout en bout et ne dépendent pas du temps", () => {
    expect(b.reperes.map((r) => r.position)).toEqual([...REPERES_BARRE_TEMPS]);
    expect(b.reperes[0]!.x).toBeCloseTo(b.rail.boite.x, 9);
    expect(b.reperes.at(-1)!.x).toBeCloseTo(b.rail.boite.x + b.rail.boite.largeur, 9);
    expect(barreTemps({ image: 5, dureeImages: 100, zone, fond: "ivoire" }).reperes).toEqual(b.reperes);
    for (const r of b.reperes) {
      expect(r.x).toBeGreaterThanOrEqual(b.rail.boite.x - 1e-9);
      expect(r.x).toBeLessThanOrEqual(b.rail.boite.x + b.rail.boite.largeur + 1e-9);
    }
  });
  it("la planche dessine les cinq repères et cinq graduations chiffrées lisibles", () => {
    const c = caseDe(PLAN_9X16, "x1-16");
    expect((c.match(/data-repere="/g) ?? []).length).toBe(REPERES_BARRE_TEMPS.length);
    const graduations = [...c.matchAll(/data-graduation="(\d+)"[^>]*font-size:(\d+)px/g)].map((m) => ({ part: Number(m[1]), taille: Number(m[2]) }));
    expect(graduations.map((g) => g.part)).toEqual([0, 25, 50, 75, 100]);
    for (const g of graduations) expect(g.taille).toBeGreaterThanOrEqual(16);
  });
});

describe("défaut 10 · X1-08 croquis : les flèches sont reliées aux formes", () => {
  const c = caseDe(PLAN_9X16, "x1-08");
  const groupes = c
    .split("<g transform=")
    .slice(1)
    .map((g) => [...g.matchAll(/points="([^"]+)"/g)].map((m) => m[1]!));
  const premier = (p: string) => p.split(" ")[0];
  const dernier = (p: string) => p.split(" ").at(-1);

  it("les quatre formes de base sont là", () => {
    expect(groupes).toHaveLength(FORMES_CROQUIS.length);
  });
  it("rectangle et ellipse se referment (premier point = dernier point)", () => {
    expect(premier(groupes[0]![0]!)).toBe(dernier(groupes[0]![0]!));
    expect(premier(groupes[1]![0]!)).toBe(dernier(groupes[1]![0]!));
  });
  it("les deux ailes de la flèche partent EXACTEMENT de la pointe de la hampe", () => {
    const [hampe, aile1, aile2] = groupes[2]!;
    expect(groupes[2]).toHaveLength(3);
    const pointe = dernier(hampe!);
    expect(premier(aile1!)).toBe(pointe);
    expect(premier(aile2!)).toBe(pointe);
  });
  it("la même graine redonne le même tracé, une autre graine le change", () => {
    const autre = caseDe(renderToStaticMarkup(createElement(PlancheTendances2027, { format: "9x16", graine: 12 })), "x1-08");
    expect(caseDe(renderToStaticMarkup(createElement(PlancheTendances2027, { format: "9x16", graine: 1 })), "x1-08")).toBe(c);
    expect(autre).not.toBe(c);
  });
});

describe("défaut 7 · X1-04 carte en verre plus opaque", () => {
  it("le voile est plus opaque sur les deux fonds", () => {
    for (const fond of ["ivoire", "noir"] as const) expect(DESCRIPTION_VERRE[fond].opacite, fond).toBeGreaterThanOrEqual(0.9);
  });
});
