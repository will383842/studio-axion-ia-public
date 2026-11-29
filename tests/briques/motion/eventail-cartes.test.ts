/**
 * FICHE 14 (effets V4) — éventail de 2 à 4 cartes vidéo verticales avec flou.
 *
 * Tests purs : bornes, ratios, angles symétriques, chevauchement, surface couverte, zone sûre (9:16 ET 16:9),
 * ouverture (0,4 s, décalage de 3 images), échos de flou pendant l'ouverture seulement, déterminisme. Puis montage
 * réel du composant (remotion simulé, chemin CALCULÉ comme dans flou-mouvement.test.ts).
 */
import { createElement, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MARGE_CARTE, RAYON_CARTE } from "../../../src/briques/motion/ecrans-couverture/carte-video";
import {
  ANGLE_MAX_DEG,
  CARTES_MAX,
  CARTES_MIN,
  CHEVAUCHEMENT,
  DECALAGE_CARTES,
  DECALAGE_IMAGES,
  DUREE_OUVERTURE,
  EVENTAIL_CARTES_ACTIF,
  RATIO_CARTE,
  SURFACE_MAX_16_9,
  SURFACE_MAX_9_16,
  geometrieEventail,
  type CarteEventail,
} from "../../../src/briques/motion/ecrans-couverture/eventail-cartes";
import { FPS_MOTION, ZONES_SURES } from "../../../src/briques/motion/jetons";
import { mixer, progres } from "../../../src/briques/motion/courbes";

const SRC = "src/briques/motion/ecrans-couverture/eventail-cartes.ts";
const COMPOSANT = "studio-rendu/compositions/commune/ecrans-couverture/EventailCartes.tsx";
const PORTRAIT = { largeur: 1080, hauteur: 1920 };
const PAYSAGE = { largeur: 1920, hauteur: 1080 };
const FORMATS = [PORTRAIT, PAYSAGE];
const NOMBRE = [2, 3, 4];
const DEBUT = 1;
/** Instant après toutes les ouvertures, pour un début `DEBUT`. */
const APRES = DEBUT + DUREE_OUVERTURE + DECALAGE_CARTES * CARTES_MAX + 0.1;

type Point = { x: number; y: number };

const carte = (g: CarteEventail[] | null): CarteEventail[] => {
  if (!g) throw new Error("éventail attendu");
  return g;
};

/** Les quatre coins de la carte APRÈS rotation autour de son centre. */
function coins(c: CarteEventail): Point[] {
  const a = (c.angleDeg * Math.PI) / 180;
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  const dx = [-c.w / 2, c.w / 2, c.w / 2, -c.w / 2];
  const dy = [-c.h / 2, -c.h / 2, c.h / 2, c.h / 2];
  return dx.map((x, i) => ({
    x: cx + x * Math.cos(a) - dy[i] * Math.sin(a),
    y: cy + x * Math.sin(a) + dy[i] * Math.cos(a),
  }));
}

function boite(cartes: CarteEventail[]): { x: number; y: number; w: number; h: number } {
  const pts = cartes.flatMap(coins);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const surface = (cartes: CarteEventail[]) => boite(cartes).w * boite(cartes).h;
const aireSomme = (cartes: CarteEventail[]) => cartes.reduce((s, c) => s + c.w * c.h, 0);

/** Zone sûre stricte (9:16) ou marges de la carte vidéo (16:9). */
function zoneSure(largeur: number, hauteur: number) {
  if (hauteur > largeur) {
    const z = ZONES_SURES["9:16"];
    return { x: largeur * z.gauche, y: hauteur * z.haut, droite: largeur * (1 - z.droite), bas: hauteur * (1 - z.bas) };
  }
  return {
    x: largeur * MARGE_CARTE,
    y: hauteur * MARGE_CARTE,
    droite: largeur * (1 - MARGE_CARTE),
    bas: hauteur * (1 - MARGE_CARTE),
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* Interrupteur et bornes                                                                                     */
/* ---------------------------------------------------------------------------------------------------------- */

describe("interrupteur et bornes de la fiche", () => {
  it("l'éventail est ÉTEINT par défaut", () => {
    expect(EVENTAIL_CARTES_ACTIF).toBe(false);
  });

  it("les constantes sont celles de la fiche", () => {
    expect(CARTES_MIN).toBe(2);
    expect(CARTES_MAX).toBe(4);
    expect(ANGLE_MAX_DEG).toBe(12);
    expect(CHEVAUCHEMENT).toBeGreaterThanOrEqual(0.2);
    expect(CHEVAUCHEMENT).toBeLessThanOrEqual(0.35);
    expect(DUREE_OUVERTURE).toBe(0.4);
    expect(DECALAGE_IMAGES).toBe(3);
    expect(DECALAGE_CARTES).toBeCloseTo(3 / FPS_MOTION, 12);
    expect(FPS_MOTION).toBe(25);
    expect(SURFACE_MAX_16_9).toBe(0.7);
    expect(SURFACE_MAX_9_16).toBe(0.85);
    expect(RATIO_CARTE).toBeCloseTo(9 / 16, 12);
  });

  it("hors bornes (1 ou 5 cartes, et tout le reste) → null", () => {
    for (const cartes of [0, 1, 5, 6, -2, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(geometrieEventail({ ...PORTRAIT, cartes, t: 0, debut: 0 })).toBeNull();
      expect(geometrieEventail({ ...PAYSAGE, cartes, t: 0, debut: 0 })).toBeNull();
    }
    for (const cartes of NOMBRE) {
      expect(geometrieEventail({ ...PORTRAIT, cartes, t: 0, debut: 0 })).toHaveLength(cartes);
    }
  });

  it("toile inexploitable → null (jamais d'exception)", () => {
    for (const p of [
      { largeur: 0, hauteur: 1920 },
      { largeur: 1080, hauteur: 0 },
      { largeur: -1080, hauteur: 1920 },
      { largeur: Number.NaN, hauteur: 1920 },
      { largeur: 1080, hauteur: Number.POSITIVE_INFINITY },
    ]) {
      expect(geometrieEventail({ ...p, cartes: 3, t: 0, debut: 0 })).toBeNull();
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Géométrie au repos : 2, 3 et 4 cartes, en 9:16 et en 16:9                                                  */
/* ---------------------------------------------------------------------------------------------------------- */

describe("géométrie au repos", () => {
  for (const { largeur, hauteur } of FORMATS) {
    for (const cartes of NOMBRE) {
      it(`${largeur}×${hauteur}, ${cartes} cartes : ratio 9:16, zone sûre, symétrie, chevauchement 20-35 %`, () => {
        const g = carte(geometrieEventail({ largeur, hauteur, cartes, t: APRES, debut: DEBUT }));
        expect(g).toHaveLength(cartes);
        const z = zoneSure(largeur, hauteur);

        for (const c of g) {
          // Cartes verticales 9:16, rayon de la brique carte-video.
          expect(c.w / c.h).toBeCloseTo(9 / 16, 6);
          expect(c.rayon).toBeCloseTo(c.w * RAYON_CARTE, 9);
          expect(c.opacite).toBe(1);
          expect(c.echos).toEqual([]);
          expect(Math.abs(c.angleDeg)).toBeLessThanOrEqual(ANGLE_MAX_DEG + 1e-9);
          // Tous les coins TOURNÉS restent dans la zone sûre.
          for (const p of coins(c)) {
            expect(p.x).toBeGreaterThanOrEqual(z.x - 1e-6);
            expect(p.x).toBeLessThanOrEqual(z.droite + 1e-6);
            expect(p.y).toBeGreaterThanOrEqual(z.y - 1e-6);
            expect(p.y).toBeLessThanOrEqual(z.bas + 1e-6);
          }
        }

        // Angles symétriques autour de 0, cartes de gauche à droite.
        expect(g.reduce((s, c) => s + c.angleDeg, 0)).toBeCloseTo(0, 9);
        g.forEach((c, i) => expect(c.angleDeg).toBeCloseTo(-g[cartes - 1 - i].angleDeg, 9));
        for (let i = 1; i < g.length; i++) expect(g[i].angleDeg).toBeGreaterThan(g[i - 1].angleDeg);
        expect(g[0].angleDeg).toBeCloseTo(-ANGLE_MAX_DEG, 9);
        expect(g[g.length - 1].angleDeg).toBeCloseTo(ANGLE_MAX_DEG, 9);

        // Positions symétriques autour du centre de la toile, même hauteur.
        g.forEach((c, i) => expect(c.x + c.w / 2 + (g[cartes - 1 - i].x + g[cartes - 1 - i].w / 2)).toBeCloseTo(largeur, 6));
        for (const c of g) expect(c.y).toBeCloseTo(g[0].y, 9);

        // Chevauchement entre cartes voisines, dans la fourchette 20-35 %.
        for (let i = 1; i < g.length; i++) {
          const recouvrement = 1 - (g[i].x - g[i - 1].x) / g[i - 1].w;
          expect(recouvrement).toBeGreaterThanOrEqual(0.2 - 1e-9);
          expect(recouvrement).toBeLessThanOrEqual(0.35 + 1e-9);
        }
      });
    }
  }

  it("moins de cartes → cartes plus grandes en 9:16 ; taille bornée en 16:9", () => {
    const portrait = FORMATS[0];
    const deux = carte(geometrieEventail({ ...portrait, cartes: 2, t: APRES, debut: DEBUT }));
    const trois = carte(geometrieEventail({ ...portrait, cartes: 3, t: APRES, debut: DEBUT }));
    const quatre = carte(geometrieEventail({ ...portrait, cartes: 4, t: APRES, debut: DEBUT }));
    expect(deux[0].w).toBeGreaterThan(trois[0].w);
    expect(trois[0].w).toBeGreaterThan(quatre[0].w);
    expect(deux[0].h).toBeGreaterThan(trois[0].h);
    expect(trois[0].h).toBeGreaterThan(quatre[0].h);
    // En 16:9 la carte de référence borne la taille : l'éventail ne grandit pas avec le nombre de cartes.
    const paysage = FORMATS[1];
    for (const cartes of NOMBRE) {
      const g = carte(geometrieEventail({ ...paysage, cartes, t: APRES, debut: DEBUT }));
      expect(g[0].w).toBeCloseTo(carte(geometrieEventail({ ...paysage, cartes: 2, t: APRES, debut: DEBUT }))[0].w, 9);
    }
    // Le cadre est centré horizontalement et centré verticalement dans la zone utile (0,42 H en 9:16).
    for (const { largeur, hauteur } of FORMATS) {
      const z = ZONES_SURES["9:16"];
      const centreY = hauteur > largeur ? hauteur * (z.haut + (1 - z.haut - z.bas) / 2) : hauteur / 2;
      for (const cartes of NOMBRE) {
        const b = boite(carte(geometrieEventail({ largeur, hauteur, cartes, t: APRES, debut: DEBUT })));
        expect(b.x + b.w / 2).toBeCloseTo(largeur / 2, 6);
        expect(b.y + b.h / 2).toBeCloseTo(centreY, 6);
      }
    }
  });

  it("en 9:16 presque carré, la hauteur borne la taille et les coins tournés restent dans la zone sûre", () => {
    const largeur = 1000;
    const hauteur = 1100;
    const g = carte(geometrieEventail({ largeur, hauteur, cartes: 2, t: APRES, debut: DEBUT }));
    const z = zoneSure(largeur, hauteur);
    const b = boite(g);
    for (const c of g) {
      for (const p of coins(c)) {
        expect(p.x).toBeGreaterThanOrEqual(z.x - 1e-6);
        expect(p.x).toBeLessThanOrEqual(z.droite + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(z.y - 1e-6);
        expect(p.y).toBeLessThanOrEqual(z.bas + 1e-6);
      }
    }
    // La hauteur de la zone utile est le facteur limitant : l'encombrement la remplit presque entièrement.
    const hauteurZone = z.bas - z.y;
    expect(b.h).toBeGreaterThan(hauteurZone * 0.98);
    expect(b.h).toBeLessThanOrEqual(hauteurZone + 1e-6);
    expect(b.y).toBeGreaterThanOrEqual(z.y - 1e-6);
    expect(b.y + b.h).toBeLessThanOrEqual(z.bas + 1e-6);
    expect(b.x + b.w / 2).toBeCloseTo(largeur / 2, 6);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Surface couverte : ≤ 70 % en 16:9, ≤ 85 % en 9:16                                                          */
/* ---------------------------------------------------------------------------------------------------------- */

describe("surface couverte", () => {
  for (const { largeur, hauteur } of FORMATS) {
    const plafond = hauteur > largeur ? SURFACE_MAX_9_16 : SURFACE_MAX_16_9;
    for (const cartes of NOMBRE) {
      it(`${largeur}×${hauteur}, ${cartes} cartes : encombrement et somme des cartes sous ${plafond * 100} %`, () => {
        const g = carte(geometrieEventail({ largeur, hauteur, cartes, t: APRES, debut: DEBUT }));
        const toile = largeur * hauteur;
        expect(surface(g) / toile).toBeLessThanOrEqual(plafond + 1e-9);
        expect(aireSomme(g) / toile).toBeLessThanOrEqual(plafond + 1e-9);
      });
    }
  }

  it("la face caméra garde au moins 30 % (16:9) ou 15 % (9:16) de toile libre", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const cartes of NOMBRE) {
        const g = carte(geometrieEventail({ largeur, hauteur, cartes, t: APRES, debut: DEBUT }));
        const occupe = surface(g) / (largeur * hauteur);
        expect(1 - occupe).toBeGreaterThanOrEqual(hauteur > largeur ? 0.15 : 0.3);
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Ouverture : avant, pendant, après ; 0,4 s et décalage de 3 images                                          */
/* ---------------------------------------------------------------------------------------------------------- */

describe("ouverture", () => {
  it("avant le début : opacité 0, angle 0, cartes empilées au centre, aucun écho", () => {
    const g = carte(geometrieEventail({ ...PORTRAIT, cartes: 4, t: DEBUT - 0.2, debut: DEBUT }));
    for (const c of g) {
      expect(c.opacite).toBe(0);
      expect(c.angleDeg).toBe(0);
      expect(c.echos).toEqual([]);
      expect(c.x + c.w / 2).toBeCloseTo(PORTRAIT.largeur / 2, 9);
    }
  });

  it("après l'ouverture : opacité 1, angles finaux, aucun écho", () => {
    const g = carte(geometrieEventail({ ...PORTRAIT, cartes: 4, t: APRES, debut: DEBUT }));
    expect(g.map((c) => c.angleDeg)).toEqual([-12, -4, 4, 12]);
    for (const c of g) {
      expect(c.opacite).toBe(1);
      expect(c.echos).toEqual([]);
    }
  });

  it("décalage de 3 images : la carte i commence à debut + i × 3 / 25 s", () => {
    const g = carte(geometrieEventail({ ...PORTRAIT, cartes: 4, t: DEBUT + 0.05, debut: DEBUT }));
    // Seule la première carte a commencé.
    expect(g[0].opacite).toBeGreaterThan(0);
    expect(g[0].angleDeg).not.toBe(0);
    for (const c of g.slice(1)) {
      expect(c.opacite).toBe(0);
      expect(c.angleDeg).toBe(0);
    }
    // Juste avant le départ de la deuxième carte (3 images plus tard), elle est encore fermée.
    const avant = carte(geometrieEventail({ ...PORTRAIT, cartes: 4, t: DEBUT + DECALAGE_CARTES - 0.01, debut: DEBUT }));
    expect(avant[1].opacite).toBe(0);
    const apres = carte(geometrieEventail({ ...PORTRAIT, cartes: 4, t: DEBUT + DECALAGE_CARTES + 0.01, debut: DEBUT }));
    expect(apres[1].opacite).toBeGreaterThan(0);
    // La première carte a fini son ouverture pendant que la dernière est encore en cours.
    const milieu = carte(geometrieEventail({ ...PORTRAIT, cartes: 4, t: DEBUT + DUREE_OUVERTURE + 0.01, debut: DEBUT }));
    expect(milieu[0].opacite).toBe(1);
    expect(milieu[3].opacite).toBeGreaterThan(0);
    expect(milieu[3].opacite).toBeLessThan(1);
  });

  it("pendant l'ouverture, x et y suivent l'interpolation du centre vers la position finale", () => {
    const t = DEBUT + 0.2;
    const z = ZONES_SURES["9:16"];
    const centreY = PORTRAIT.hauteur * (z.haut + (1 - z.haut - z.bas) / 2);
    for (const cartes of NOMBRE) {
      const g = carte(geometrieEventail({ ...PORTRAIT, cartes, t, debut: DEBUT }));
      const final = carte(geometrieEventail({ ...PORTRAIT, cartes, t: APRES, debut: DEBUT }));
      for (let i = 0; i < cartes; i++) {
        const k = progres(t, DEBUT + i * DECALAGE_CARTES, DUREE_OUVERTURE);
        const centreFinal = final[i].x + final[i].w / 2;
        const centreAttendu = mixer(PORTRAIT.largeur / 2, centreFinal, k);
        expect(g[i].x + g[i].w / 2).toBeCloseTo(centreAttendu, 9);
        expect(g[i].y + g[i].h / 2).toBeCloseTo(centreY, 9);
        // Une carte qui se déplace et est en cours d'ouverture n'est pas encore à sa position finale.
        if (k > 0 && k < 1 && Math.abs(centreFinal - PORTRAIT.largeur / 2) > 1e-9) {
          expect(g[i].x).not.toBeCloseTo(final[i].x, 3);
        }
      }
      const enCours = g.filter((_, i) => {
        const k = progres(t, DEBUT + i * DECALAGE_CARTES, DUREE_OUVERTURE);
        return k > 0 && k < 1;
      });
      expect(enCours.length).toBeGreaterThan(0);
    }
  });

  it("bornes exactes de la fenêtre d'échos : strictement pendant l'ouverture", () => {
    const une = 1 / FPS_MOTION;
    for (const cartes of NOMBRE) {
      const final = carte(geometrieEventail({ ...PORTRAIT, cartes, t: APRES, debut: DEBUT }));
      for (let i = 0; i < cartes; i++) {
        const debutCarte = DEBUT + i * DECALAGE_CARTES;
        const a = (t: number) => carte(geometrieEventail({ ...PORTRAIT, cartes, t, debut: DEBUT }))[i];
        // Exactement au départ et exactement à la fin : aucun écho.
        expect(a(debutCarte).echos).toEqual([]);
        expect(a(debutCarte + DUREE_OUVERTURE).echos).toEqual([]);
        // Une carte immobile (la carte médiane de 3, angle final 0) n'a pas de flou ; les autres en ont dès la
        // première image après le départ et jusqu'à la dernière avant la fin.
        const bouge = final[i].angleDeg !== 0 || Math.abs(final[i].x + final[i].w / 2 - PORTRAIT.largeur / 2) > 1e-9;
        if (bouge) {
          expect(a(debutCarte + une).echos.length).toBeGreaterThan(1);
          expect(a(debutCarte + DUREE_OUVERTURE - une).echos.length).toBeGreaterThan(1);
        }
        // Juste après la fin : plus aucun écho.
        expect(a(debutCarte + DUREE_OUVERTURE + 1e-6).echos).toEqual([]);
      }
    }
  });

  it("pendant l'ouverture : opacité entre 0 et 1, angles en cours, échos de flou non vides", () => {
    const g = carte(geometrieEventail({ ...PORTRAIT, cartes: 2, t: DEBUT + 0.2, debut: DEBUT }));
    for (const c of g) {
      expect(c.opacite).toBeGreaterThan(0);
      expect(c.opacite).toBeLessThan(1);
      expect(Math.abs(c.angleDeg)).toBeGreaterThan(0);
      expect(Math.abs(c.angleDeg)).toBeLessThanOrEqual(ANGLE_MAX_DEG);
      expect(c.echos.length).toBeGreaterThan(1);
      for (const e of c.echos) {
        expect(Number.isFinite(e.dx) && Number.isFinite(e.dy) && Number.isFinite(e.drot) && Number.isFinite(e.opacite)).toBe(true);
      }
    }
  });

  it("échos seulement pendant l'ouverture : vides avant, vides après, jamais de copie au repos", () => {
    for (const cartes of NOMBRE) {
      for (let t = 0; t <= 2.5; t += 0.01) {
        const g = carte(geometrieEventail({ ...PORTRAIT, cartes, t, debut: DEBUT }));
        g.forEach((c, i) => {
          const debutCarte = DEBUT + i * DECALAGE_CARTES;
          const ouverte = t > debutCarte && t < debutCarte + DUREE_OUVERTURE;
          if (!ouverte) expect(c.echos).toEqual([]);
        });
      }
    }
  });

  it("opacité monotone et angle qui rejoint exactement l'angle final", () => {
    const final = carte(geometrieEventail({ ...PORTRAIT, cartes: 3, t: APRES, debut: DEBUT }));
    for (let i = 0; i < 3; i++) {
      let prec = -1;
      for (let t = DEBUT; t <= APRES; t += 0.02) {
        const c = carte(geometrieEventail({ ...PORTRAIT, cartes: 3, t, debut: DEBUT }))[i];
        expect(c.opacite).toBeGreaterThanOrEqual(prec - 1e-12);
        expect(Math.abs(c.angleDeg)).toBeLessThanOrEqual(ANGLE_MAX_DEG + 1e-9);
        prec = c.opacite;
      }
      expect(carte(geometrieEventail({ ...PORTRAIT, cartes: 3, t: APRES, debut: DEBUT }))[i].angleDeg).toBe(final[i].angleDeg);
    }
  });

  it("durée courte (≤ 2 s) et longue : même état au repos, en 9:16 comme en 16:9", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const cartes of NOMBRE) {
        const court = carte(geometrieEventail({ largeur, hauteur, cartes, t: 1.9, debut: DEBUT }));
        const long = carte(geometrieEventail({ largeur, hauteur, cartes, t: 120, debut: DEBUT }));
        expect(JSON.stringify(long)).toBe(JSON.stringify(court));
        for (const c of long) {
          expect(c.opacite).toBe(1);
          expect(c.echos).toEqual([]);
        }
      }
    }
  });

  it("instants non finis neutralisés, aucune valeur NaN dans la sortie", () => {
    for (const t of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const g = carte(geometrieEventail({ ...PORTRAIT, cartes: 4, t, debut: Number.NaN }));
      for (const c of g) {
        for (const v of [c.x, c.y, c.w, c.h, c.rayon, c.angleDeg, c.opacite]) expect(Number.isFinite(v)).toBe(true);
        expect(c.echos).toEqual([]);
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Déterminisme et pureté de la brique                                                                        */
/* ---------------------------------------------------------------------------------------------------------- */

describe("déterminisme et pureté", () => {
  it("mêmes entrées, même sortie", () => {
    const a = geometrieEventail({ ...PAYSAGE, cartes: 4, t: DEBUT + 0.21, debut: DEBUT });
    const b = geometrieEventail({ ...PAYSAGE, cartes: 4, t: DEBUT + 0.21, debut: DEBUT });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it("la brique est pure : ni React, ni horloge, ni hasard, ni réseau, imports relatifs", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).not.toMatch(/from\s+["']react["']/);
    expect(src).not.toMatch(/Math\s*\.\s*random/);
    expect(src).not.toMatch(/\bDate\b/);
    expect(src).not.toMatch(/\bperformance\s*\./);
    expect(src).not.toMatch(/\b(setTimeout|setInterval|requestAnimationFrame)\b/);
    expect(src).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/);
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const chemin of imports) expect(chemin.startsWith(".")).toBe(true);
    expect(src).not.toMatch(/from\s+["'](?:@|src\/)/);
    expect(src).not.toMatch(/\brequire\s*\(/);
    expect(src).not.toMatch(/\bimport\s*\(\s*["']/);
  });

  it("réutilise bien la carte vidéo et le flou de mouvement", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).toMatch(/from\s+["']\.\/carte-video["']/);
    expect(src).toMatch(/from\s+["']\.\.\/camera-couverture\/flou-mouvement["']/);
    expect(src).toContain("geometrieCarteVideo");
    expect(src).toContain("RAYON_CARTE");
    expect(src).toContain("MARGE_CARTE");
    expect(src).toContain("echosDeMouvement");
  });

  it("la brique est neuve et non branchée, le composant existe", () => {
    expect(readFileSync(SRC, "utf8")).toContain("EVENTAIL_CARTES_ACTIF = false");
    expect(readFileSync(COMPOSANT, "utf8")).toContain("EventailCartes");
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Composant : remotion simulé, chargé par un chemin CALCULÉ                                                   */
/* ---------------------------------------------------------------------------------------------------------- */

let etat = { image: 0, fps: 25, width: 1080, height: 1920, duration: 150 };
vi.mock("remotion", () => ({
  AbsoluteFill: (p: { children?: ReactNode; style?: CSSProperties }) => createElement("div", { style: p.style }, p.children),
  OffthreadVideo: ({ trimBefore, ...p }: Record<string, unknown>) =>
    createElement("video", { ...p, "data-trim-before": String(trimBefore ?? 0) } as unknown as HTMLAttributes<HTMLVideoElement>),
  useCurrentFrame: () => etat.image,
  useVideoConfig: () => ({ fps: etat.fps, width: etat.width, height: etat.height, durationInFrames: etat.duration }),
}));

type Proprietes = { sources?: { src?: string; debutImage?: number }[]; debut?: number; fond?: "ivoire" | "noir" };
type Composant = (p: Proprietes) => ReactNode;
let EventailCartes: Composant;

beforeAll(async () => {
  const chemin = ["..", "..", "..", "studio-rendu", "compositions", "commune", "ecrans-couverture", "EventailCartes"].join("/");
  EventailCartes = ((await import(/* @vite-ignore */ chemin)) as { EventailCartes: Composant }).EventailCartes;
});
beforeEach(() => {
  etat = { image: 0, fps: 25, width: 1080, height: 1920, duration: 150 };
});

const rendre = (p: Proprietes) => renderToStaticMarkup(createElement(EventailCartes, p));
const sources = (n: number) => Array.from({ length: n }, (_, i) => ({ src: `https://exemple.test/carte-${i}.mp4`, debutImage: i }));

type StyleCarteRendue = { left: number; top: number; width: number; height: number; rayon: number; rotation: number };

/** Styles des conteneurs de cartes rendus (les seuls divs avec un border-radius), dans l'ordre du DOM. */
function stylesCartes(html: string): StyleCarteRendue[] {
  return [...html.matchAll(/<div style="([^"]*)"/g)]
    .map((m) => m[1])
    .filter((s) => s.includes("border-radius"))
    .map((s) => {
      const px = (prop: string) => {
        const m = new RegExp(`(?:^|;)${prop}:(-?[0-9.]+)px`).exec(s);
        if (!m) throw new Error(`propriété ${prop} absente du style : ${s}`);
        return Number(m[1]);
      };
      const rot = /rotate\((-?[0-9.]+)deg\)/.exec(s);
      if (!rot) throw new Error(`rotation absente du style : ${s}`);
      return {
        left: px("left"),
        top: px("top"),
        width: px("width"),
        height: px("height"),
        rayon: px("border-radius"),
        rotation: Number(rot[1]),
      };
    });
}

describe("composant EventailCartes", () => {
  it("une OffthreadVideo muette par carte, avant/pendant/après l'ouverture, en 9:16 et en 16:9", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const image of [0, 5, 125]) {
        etat = { image, fps: 25, width: largeur, height: hauteur, duration: 150 };
        const html = rendre({ sources: sources(4), debut: 0 });
        const videos = [...html.matchAll(/<video\b[^>]*>/g)].map((m) => m[0]);
        expect(videos).toHaveLength(4);
        for (const v of videos) {
          expect(v).toContain("muted");
          expect(v).toContain("https://exemple.test/carte-");
          expect(v).toContain("object-fit:cover");
        }
      }
    }
  });

  it("chaque carte reprend la géométrie de la brique, avec des valeurs distinctes, en 9:16 et en 16:9", () => {
    for (const { largeur, hauteur } of FORMATS) {
      etat = { image: 125, fps: 25, width: largeur, height: hauteur, duration: 150 };
      const rendues = stylesCartes(rendre({ sources: sources(4), debut: 0 }));
      const attendues = carte(geometrieEventail({ largeur, hauteur, cartes: 4, t: 125 / 25, debut: 0 }));
      expect(rendues).toHaveLength(4);
      rendues.forEach((r, i) => {
        expect(r.left).toBeCloseTo(attendues[i].x, 3);
        expect(r.top).toBeCloseTo(attendues[i].y, 3);
        expect(r.width).toBeCloseTo(attendues[i].w, 3);
        expect(r.height).toBeCloseTo(attendues[i].h, 3);
        expect(r.rayon).toBeCloseTo(attendues[i].rayon, 3);
        expect(r.rotation).toBeCloseTo(attendues[i].angleDeg, 3);
      });
      // Aucun empilement silencieux : chaque carte a sa position et son angle.
      expect(new Set(rendues.map((r) => r.left.toFixed(3))).size).toBe(4);
      expect(new Set(rendues.map((r) => r.rotation.toFixed(3))).size).toBe(4);
    }
  });

  it("la carte i reçoit exactement sources[i] et son debutImage comme trimBefore", () => {
    for (const { largeur, hauteur } of FORMATS) {
      etat = { image: 125, fps: 25, width: largeur, height: hauteur, duration: 150 };
      const fournies = sources(4);
      const videos = [...rendre({ sources: fournies, debut: 0 }).matchAll(/<video\b[^>]*>/g)].map((m) => m[0]);
      expect(videos).toHaveLength(4);
      videos.forEach((v, i) => {
        expect(v).toContain(`src="${fournies[i].src}"`);
        expect(v).toContain(`data-trim-before="${fournies[i].debutImage}"`);
      });
    }
  });

  it("src absente : carte vide neutre, aucune vidéo, aucune erreur", () => {
    etat = { image: 125, fps: 25, width: 1920, height: 1080, duration: 150 };
    expect(() => rendre({ sources: [{}, { src: "   " }, { debutImage: 3 }], debut: 0 })).not.toThrow();
    const html = rendre({ sources: [{}, { src: "   " }, { debutImage: 3 }], debut: 0 });
    expect(html).not.toMatch(/<video\b/);
    // Trois cartes neutres restent dessinées (fond gris et filet).
    expect((html.match(/border-radius:/g) ?? []).length).toBe(3);
  });

  it("pendant l'ouverture, le flou est un filtre sans copie vidéo ; au repos, aucun filtre", () => {
    etat = { image: 5, fps: 25, width: 1080, height: 1920, duration: 150 }; // t = 0,2 s
    const html = rendre({ sources: sources(2), debut: 0 });
    expect((html.match(/<video\b/g) ?? []).length).toBe(2);
    expect((html.match(/filter:blur\(/g) ?? []).length).toBe(2);
    etat = { image: 125, fps: 25, width: 1080, height: 1920, duration: 150 }; // t = 5 s
    const apres = rendre({ sources: sources(2), debut: 0 });
    expect((apres.match(/<video\b/g) ?? []).length).toBe(2);
    expect(apres).not.toContain("filter:blur(");
  });

  it("avant l'ouverture, les cartes sont invisibles (opacité 0)", () => {
    etat = { image: 0, fps: 25, width: 1080, height: 1920, duration: 150 };
    const html = rendre({ sources: sources(3), debut: 1 });
    expect(html).toContain("opacity:0;");
  });

  it("le début d'ouverture décale réellement l'état des cartes", () => {
    etat = { image: 5, fps: 25, width: 1080, height: 1920, duration: 150 }; // t = 0,2 s
    const tot = rendre({ sources: sources(2), debut: 0 });
    const tard = rendre({ sources: sources(2), debut: 0.1 });
    expect(tot).not.toBe(tard);
    // À t = 0,2 s, la 2e carte a commencé si debut = 0, pas encore si debut = 0,1.
    expect((tot.match(/filter:blur\(/g) ?? []).length).toBe(2);
    expect((tard.match(/filter:blur\(/g) ?? []).length).toBe(1);
    expect(tot).not.toContain("opacity:0;");
    expect(tard).toContain("opacity:0;");
  });

  it("2, 3 ou 4 sources ; hors bornes : rien n'est rendu, sans erreur", () => {
    etat = { image: 125, fps: 25, width: 1080, height: 1920, duration: 150 };
    for (const n of [2, 3, 4]) expect((rendre({ sources: sources(n), debut: 0 }).match(/<video\b/g) ?? []).length).toBe(n);
    for (const n of [0, 1, 5]) {
      expect(() => rendre({ sources: sources(n), debut: 0 })).not.toThrow();
      expect(rendre({ sources: sources(n), debut: 0 })).not.toMatch(/<video\b/);
    }
  });

  it("est déterministe et suit l'image simulée", () => {
    etat = { image: 12, fps: 25, width: 1080, height: 1920, duration: 150 };
    const a = rendre({ sources: sources(3), debut: 0.1 });
    expect(rendre({ sources: sources(3), debut: 0.1 })).toBe(a);
    etat = { image: 13, fps: 25, width: 1080, height: 1920, duration: 150 };
    expect(rendre({ sources: sources(3), debut: 0.1 })).not.toBe(a);
  });

  it("le composant lit l'image et la configuration vidéo, en imports relatifs vers la brique", () => {
    const comp = readFileSync(COMPOSANT, "utf8");
    expect(comp).toMatch(/useCurrentFrame\s*\(/);
    expect(comp).toMatch(/useVideoConfig\s*\(/);
    expect(comp).toMatch(/from\s+["']remotion["']/);
    expect(comp).toMatch(/from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/briques\//);
    expect(comp).not.toMatch(/from\s+["']@\//);
    expect(comp).not.toMatch(/from\s+["']src\//);
    expect(comp).toContain("muted");
    expect(comp).toContain("OffthreadVideo");
  });
});
