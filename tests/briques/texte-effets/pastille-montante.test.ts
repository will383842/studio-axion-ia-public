/**
 * Fiche 10 du plan des effets V4 : pastille qui monte du bas (#1) et pile en escalier (#6).
 * Le module pur est vérifié aux temps 0, milieu et fin, en 9:16 (1080 × 1920) et 16:9 (1920 × 1080), sur une durée
 * courte et une longue. Les capsules ne sont que le dessin de l'état pur (aucune horloge, aucun hasard).
 */
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { COULEURS_CHARTE } from "@/briques/charte/axion-2026";
import type { ZoneSureEscalier } from "@/briques/sous-titres/escalier";
import {
  PASTILLE_MONTANTE,
  PASTILLES_MOT_ACTIF,
  lignePastilleValide,
  motsDeLaLigne,
  pastilleAuTemps,
  pileAuTemps,
} from "@/briques/motion/texte-effets/pastille-montante";

const IPS = 25;
const ENTREE = Math.round(PASTILLE_MONTANTE.entreeSec * IPS); // 8 images à 25 im/s

/** Zone utile d'une image 1080 × 1920 (9:16), sous la zone du visage et au-dessus du bord bas. */
const ZONE_9_16: ZoneSureEscalier = { xPx: 54, yPx: 900, largeurPx: 972, hauteurPx: 800 };
/** Zone utile d'une image 1920 × 1080 (16:9), centrée verticalement sous le visage. */
const ZONE_16_9: ZoneSureEscalier = { xPx: 96, yPx: 520, largeurPx: 1728, hauteurPx: 500 };

const dansLaZone = (l: { xPx: number; yPx: number; largeurPx: number; hauteurPx: number }, zone: ZoneSureEscalier) => {
  expect(l.xPx).toBeGreaterThanOrEqual(zone.xPx - 1e-6);
  expect(l.yPx).toBeGreaterThanOrEqual(zone.yPx - 1e-6);
  expect(l.xPx + l.largeurPx).toBeLessThanOrEqual(zone.xPx + zone.largeurPx + 1e-6);
  expect(l.yPx + l.hauteurPx).toBeLessThanOrEqual(zone.yPx + zone.hauteurPx + 1e-6);
};

type Composant = (props: Record<string, unknown>) => React.ReactElement | null;
type ModuleComposants = {
  PastilleMontante: Composant;
  PilePastilles: Composant;
  PASTILLE_VISUELLE: { margeXEm: number; margeYEm: number; rayonEm: number };
};
let C: ModuleComposants;
beforeAll(async () => {
  // Chemins CALCULÉS : le tsc racine exclut studio-rendu (comme les autres tests de composants).
  const base = ["..", "..", "..", "studio-rendu", "compositions", "commune", "texte-effets"];
  const pastille = (await import(/* @vite-ignore */ [...base, "PastilleMontante"].join("/"))) as ModuleComposants;
  const pile = (await import(/* @vite-ignore */ [...base, "PilePastilles"].join("/"))) as { PilePastilles: Composant };
  C = { ...pastille, PilePastilles: pile.PilePastilles };
});

const rendre = (composant: Composant, props: Record<string, unknown>): string =>
  renderToStaticMarkup(React.createElement(composant as React.FC<Record<string, unknown>>, props));

describe("fiche 10 : valeurs figées et interrupteur", () => {
  it("l'interrupteur neuf est ÉTEINT et les valeurs de la fiche sont exactes", () => {
    expect(PASTILLES_MOT_ACTIF).toBe(false);
    expect(PASTILLE_MONTANTE).toEqual({
      entreeSec: 0.3,
      depassementMax: 0.06,
      sortieImages: 6,
      departPct: 100,
      departEchelle: 0.94,
      motsMin: 1,
      motsMax: 4,
    });
  });

  it("1 à 4 mots par pastille ; 0 ou 5 mots refusés", () => {
    expect(motsDeLaLigne("  un   deux ")).toEqual(["un", "deux"]);
    expect(lignePastilleValide("un")).toBe(true);
    expect(lignePastilleValide("un deux trois quatre")).toBe(true);
    expect(lignePastilleValide("un deux trois quatre cinq")).toBe(false);
    expect(lignePastilleValide("   ")).toBe(false);
  });
});

describe("pastilleAuTemps : temps 0, milieu, fin (durée courte et longue)", () => {
  it("temps 0 : cachée, une hauteur de pastille sous sa place", () => {
    const e = pastilleAuTemps(100, IPS, { debutImage: 100, dureeImages: 50 });
    expect(e).toEqual({ decalageYPct: 100, echelle: 0.94, opacite: 0 });
  });

  it("avant le début : identique à l'image 0, sans exception", () => {
    expect(pastilleAuTemps(99, IPS, { debutImage: 100, dureeImages: 50 })).toEqual({ decalageYPct: 100, echelle: 0.94, opacite: 0 });
  });

  it("0,3 s : la montée est finie (place, échelle 1, pleine opacité)", () => {
    const e = pastilleAuTemps(100 + ENTREE, IPS, { debutImage: 100, dureeImages: 50 });
    expect(ENTREE).toBe(8);
    expect(e.decalageYPct).toBe(0);
    expect(e.echelle).toBe(1);
    expect(e.opacite).toBe(1);
    // Frontière exacte : une image avant, la montée n'est PAS finie (dépassement en cours).
    const avant = pastilleAuTemps(100 + ENTREE - 1, IPS, { debutImage: 100, dureeImages: 50 });
    expect(avant.decalageYPct).not.toBe(0);
    expect(avant.echelle).not.toBe(1);
    expect(avant.opacite).toBe(1);
  });

  it("cadence invalide (0, négative, NaN, Infinity) : repli sur 1 image d'entrée, états finis", () => {
    for (const ips of [0, -25, Number.NaN, Number.POSITIVE_INFINITY]) {
      const zero = pastilleAuTemps(100, ips, { debutImage: 100, dureeImages: 50 });
      const fin = pastilleAuTemps(101, ips, { debutImage: 100, dureeImages: 50 });
      expect(zero).toEqual({ decalageYPct: 100, echelle: 0.94, opacite: 0 });
      expect(fin).toEqual({ decalageYPct: 0, echelle: 1, opacite: 1 });
      for (const v of [...Object.values(zero), ...Object.values(fin)]) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("pendant la montée : le dépassement ne dépasse jamais 6 % (position et échelle)", () => {
    const etats = Array.from({ length: ENTREE + 1 }, (_, i) => pastilleAuTemps(100 + i, IPS, { debutImage: 100, dureeImages: 50 }));
    const minDecalage = Math.min(...etats.map((e) => e.decalageYPct));
    const maxEchelle = Math.max(...etats.map((e) => e.echelle));
    expect(minDecalage).toBeGreaterThanOrEqual(-6 - 1e-9);
    expect(minDecalage).toBeLessThan(0); // il y a bien un élan
    expect(maxEchelle).toBeLessThanOrEqual(1.06 + 1e-9);
    expect(maxEchelle).toBeGreaterThan(1);
  });

  it("milieu de tenue : en place, pleine, à l'échelle 1 — courte (1 s) et longue (10 s)", () => {
    for (const duree of [25, 250]) {
      const e = pastilleAuTemps(100 + Math.floor(duree / 2), IPS, { debutImage: 100, dureeImages: duree });
      expect(e).toEqual({ decalageYPct: 0, echelle: 1, opacite: 1 });
    }
  });

  it("fin : la sortie dure 6 images, opacité 1 au début, 0,5 au milieu, 0 à la fin", () => {
    const debut = 100;
    const duree = 50;
    const avant = pastilleAuTemps(debut + duree - PASTILLE_MONTANTE.sortieImages, IPS, { debutImage: debut, dureeImages: duree });
    const milieu = pastilleAuTemps(debut + duree - PASTILLE_MONTANTE.sortieImages / 2, IPS, { debutImage: debut, dureeImages: duree });
    const fin = pastilleAuTemps(debut + duree, IPS, { debutImage: debut, dureeImages: duree });
    expect(avant.opacite).toBe(1);
    expect(milieu.opacite).toBeCloseTo(0.5, 10);
    expect(fin.opacite).toBe(0);
    // La sortie ne déplace ni ne déforme la pastille.
    expect(fin.decalageYPct).toBe(0);
    expect(fin.echelle).toBe(1);
  });

  it("après la fin : cachée ; une durée infinie ne sort jamais", () => {
    expect(pastilleAuTemps(151, IPS, { debutImage: 100, dureeImages: 50 }).opacite).toBe(0);
    expect(pastilleAuTemps(10_000, IPS, { debutImage: 100, dureeImages: Number.POSITIVE_INFINITY })).toEqual({ decalageYPct: 0, echelle: 1, opacite: 1 });
  });

  it("durées courtes (6, 4, 1 images) : la sortie occupe toute la vie, plus rien à la fin", () => {
    const t = (duree: number, local: number) => pastilleAuTemps(100 + local, IPS, { debutImage: 100, dureeImages: duree });
    // 6 images = exactement la sortie : fondu du début à la fin, moitié à mi-vie.
    expect(t(6, 0)).toEqual({ decalageYPct: 100, echelle: 0.94, opacite: 0 });
    expect(t(6, 3).opacite).toBeCloseTo(0.5, 6);
    expect(t(6, 6).opacite).toBe(0);
    // 4 images : la sortie est plafonnée à la durée (3/8 de la montée à mi-vie → 0,4087).
    expect(t(4, 0).opacite).toBe(0);
    expect(t(4, 2).opacite).toBeCloseTo(0.4087, 4);
    expect(t(4, 4).opacite).toBe(0);
    // 1 image : jamais visible, ni au début ni à la fin.
    expect(t(1, 0).opacite).toBe(0);
    expect(t(1, 1).opacite).toBe(0);
  });

  it("image illisible (NaN, Infinity) : état caché complet, jamais NaN", () => {
    for (const image of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const e = pastilleAuTemps(image, IPS, { debutImage: 100, dureeImages: 50 });
      expect(e).toEqual({ decalageYPct: 100, echelle: 0.94, opacite: 0 });
      for (const v of Object.values(e)) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("durée nulle, négative ou illisible : état complet caché, jamais d'exception", () => {
    const cache = { decalageYPct: 0, echelle: 1, opacite: 0 };
    for (const dureeImages of [0, -3, Number.NaN]) {
      expect(pastilleAuTemps(100, IPS, { debutImage: 100, dureeImages })).toEqual(cache);
      // Une image locale positive ne doit pas non plus se montrer.
      expect(pastilleAuTemps(105, IPS, { debutImage: 100, dureeImages })).toEqual(cache);
    }
    expect(() => pastilleAuTemps(Number.NaN, IPS, { debutImage: 100, dureeImages: 50 })).not.toThrow();
  });

  it("déterministe : même entrée = même état", () => {
    const a = pastilleAuTemps(106, IPS, { debutImage: 100, dureeImages: 50 });
    expect(pastilleAuTemps(106, IPS, { debutImage: 100, dureeImages: 50 })).toEqual(a);
  });
});

describe("pileAuTemps : escalier, 9:16 et 16:9, chaque marche au début de SON mot", () => {
  const lignes = ["Tout", "de suite", "avec nous"];
  const debuts = [100, 120, 140];

  it("3 marches placées dans la zone, textes et ordre inchangés", () => {
    const p = pileAuTemps(lignes, debuts, 130, IPS, ZONE_9_16, 62);
    expect(p).not.toBeNull();
    expect(p!.lignes.map((l) => l.texte)).toEqual(lignes);
    expect(p!.lignes.map((l) => l.debutImage)).toEqual(debuts);
    expect(p!.lignes.map((l) => l.echelleEscalier)).toEqual([1, 1.2, 1.4]);
    for (const l of p!.lignes) dansLaZone(l, ZONE_9_16);
  });

  it("chaque marche apparaît au début de SON mot (et pas avant)", () => {
    const avant = pileAuTemps(lignes, debuts, 119, IPS, ZONE_9_16, 62)!;
    expect(avant.lignes[1].apparue).toBe(false);
    expect(avant.lignes[1].opacite).toBe(0);
    expect(avant.ligneActive).toBe(0);

    const debut = pileAuTemps(lignes, debuts, 120, IPS, ZONE_9_16, 62)!;
    expect(debut.lignes[1].apparue).toBe(true);
    expect(debut.lignes[1].opacite).toBe(0); // la montée commence
    expect(debut.ligneActive).toBe(1);

    const apresEntree = pileAuTemps(lignes, debuts, 120 + ENTREE, IPS, ZONE_9_16, 62)!;
    expect(apresEntree.lignes[1].opacite).toBe(1);
    expect(apresEntree.lignes[2].apparue).toBe(false);
    expect(apresEntree.lignes[2].opacite).toBe(0);
  });

  it("9:16 (1080 × 1920) et 16:9 (1920 × 1080) : tout reste dans la zone utile", () => {
    const a = pileAuTemps(lignes, debuts, 200, IPS, ZONE_9_16, 62);
    const b = pileAuTemps(["On regarde", "le résultat", "ensemble"], [0, 20, 40], 200, IPS, ZONE_16_9, 72);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    for (const l of a!.lignes) dansLaZone(l, ZONE_9_16);
    for (const l of b!.lignes) dansLaZone(l, ZONE_16_9);
  });

  it("9:16 et 16:9 : temps 0, milieu et fin, avec fin courte (30) et longue (300)", () => {
    const lignesDeux = ["On regarde", "le résultat", "ensemble"];
    const debutsDeux = [0, 20, 40];
    for (const [nom, zone, taillePx] of [
      ["9:16", ZONE_9_16, 62],
      ["16:9", ZONE_16_9, 72],
    ] as const) {
      for (const fin of [30, 300]) {
        const zero = pileAuTemps(lignesDeux, debutsDeux, 0, IPS, zone, taillePx, fin);
        expect(zero, nom).not.toBeNull();
        expect(zero!.lignes[0].apparue).toBe(true);
        expect(zero!.lignes[0].opacite).toBe(0); // la montée commence à l'image 0
        expect(zero!.lignes[1].apparue).toBe(false);
        expect(zero!.lignes[2].apparue).toBe(false);

        const milieu = pileAuTemps(lignesDeux, debutsDeux, Math.floor(fin / 2), IPS, zone, taillePx, fin);
        expect(milieu, nom).not.toBeNull();
        if (fin === 300) expect(milieu!.lignes.map((l) => l.opacite)).toEqual([1, 1, 1]);
        for (const l of milieu!.lignes) dansLaZone(l, zone);

        const finie = pileAuTemps(lignesDeux, debutsDeux, fin, IPS, zone, taillePx, fin);
        expect(finie, nom).not.toBeNull();
        expect(finie!.lignes.every((l) => l.opacite === 0)).toBe(true);
        for (const l of finie!.lignes) {
          // Une marche pas encore commencée reste cachée une hauteur plus bas.
          if (l.apparue) {
            expect(l.decalageYPct).toBe(0);
            expect(l.echelle).toBe(1);
          }
          dansLaZone(l, zone);
        }
      }
    }
  });

  it("6 lignes (le maximum de geometrieEscalier) sont acceptées", () => {
    const six = ["Un", "Deux", "Trois", "Quatre", "Cinq", "Six"];
    const p = pileAuTemps(six, [0, 10, 20, 30, 40, 50], 60, IPS, ZONE_16_9, 40);
    expect(p).not.toBeNull();
    expect(p!.lignes).toHaveLength(6);
    expect(p!.lignes.map((l) => l.texte)).toEqual(six);
    expect(p!.lignes[5].echelleEscalier).toBeCloseTo(1.4, 10);
    expect(p!.ligneActive).toBe(5);
    for (const l of p!.lignes) dansLaZone(l, ZONE_16_9);
  });

  it("débuts ou fin illisibles (NaN, Infinity) → null", () => {
    expect(pileAuTemps(["Un", "Deux"], [0, Number.NaN], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["Un", "Deux"], [Number.NaN, 10], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["Un", "Deux"], [0, 10], 20, IPS, ZONE_9_16, 62, Number.NaN)).toBeNull();
    expect(pileAuTemps(["Un", "Deux"], [0, 10], 20, IPS, ZONE_9_16, 62, Number.POSITIVE_INFINITY)).toBeNull();
    // La valeur de plus dans les débuts tient lieu de fin : elle doit être finie elle aussi.
    expect(pileAuTemps(["Un", "Deux"], [0, 10, Number.NaN], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["Un", "Deux"], [0, 10, Number.POSITIVE_INFINITY], 20, IPS, ZONE_9_16, 62)).toBeNull();
  });

  it("la fin vient de l'appelant : `finImage` ou une valeur de plus dans les débuts", () => {
    const parArgument = pileAuTemps(lignes, debuts, 150, IPS, ZONE_9_16, 62, 150)!;
    const parSentinel = pileAuTemps(lignes, [...debuts, 150], 150, IPS, ZONE_9_16, 62)!;
    expect(parArgument.lignes.every((l) => l.opacite === 0)).toBe(true);
    expect(parSentinel.lignes.every((l) => l.opacite === 0)).toBe(true);
    expect(parArgument.lignes.every((l) => l.finImage === 150)).toBe(true);
  });

  it("5 mots dans une pastille → null ; 4 mots passent", () => {
    expect(pileAuTemps(["un deux trois quatre cinq", "Deux"], [0, 10], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["un deux trois quatre", "Deux"], [0, 10], 20, IPS, ZONE_9_16, 62)).not.toBeNull();
  });

  it("refus : moins de 2 lignes, plus de 6, ligne vide, débuts manquants, taille nulle, hors zone", () => {
    expect(pileAuTemps(["Seule"], [0], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["a", "b", "c", "d", "e", "f", "g"], [0, 1, 2, 3, 4, 5, 6], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["Un", "  "], [0, 10], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["Un", "Deux"], [0], 20, IPS, ZONE_9_16, 62)).toBeNull();
    expect(pileAuTemps(["Un", "Deux"], [0, 10], 20, IPS, ZONE_9_16, 0)).toBeNull();
    expect(pileAuTemps(["Un", "Deux"], [0, 10], 20, IPS, { xPx: 0, yPx: 0, largeurPx: 100, hauteurPx: 100 }, 6000)).toBeNull();
  });
});

describe("composants : dessin de l'état pur, couleurs de la charte seulement", () => {
  const boite = { xPx: 100, yPx: 800, largeurPx: 200, hauteurPx: 60 };
  const une = () =>
    rendre(C.PastilleMontante, { texte: "Deux mots", image: 130, ips: IPS, debutImage: 100, dureeImages: 50, ...boite, taillePx: 62 });

  it("PastilleMontante : une capsule au texte exact, en Manrope, aux couleurs de la charte", () => {
    const html = une();
    expect(html).toContain("data-pastille-montante");
    expect(html).toContain("Deux mots");
    expect(html).toContain("Manrope");
    expect(html).toContain("#141413");
    expect(html).toContain("#FAF9F5");
    const hex = [...html.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());
    expect(hex.length).toBeGreaterThan(0);
    for (const c of hex) expect(COULEURS_CHARTE).toContain(c);
  });

  it("PastilleMontante : cachée à l'image 0 (opacité 0, une hauteur plus bas), pleine au milieu", () => {
    const debut = rendre(C.PastilleMontante, { texte: "Deux mots", image: 100, ips: IPS, debutImage: 100, dureeImages: 50, ...boite, taillePx: 62 });
    const milieu = rendre(C.PastilleMontante, { texte: "Deux mots", image: 130, ips: IPS, debutImage: 100, dureeImages: 50, ...boite, taillePx: 62 });
    expect(debut).toMatch(/opacity:0/);
    expect(debut).toContain("translateY(100%)");
    expect(milieu).toMatch(/opacity:1/);
    expect(milieu).toContain("translateY(0%)");
  });

  it("PastilleMontante : 5 mots → rien ; même entrée = même balisage", () => {
    expect(rendre(C.PastilleMontante, { texte: "un deux trois quatre cinq", image: 130, ips: IPS, debutImage: 100, dureeImages: 50, ...boite })).toBe("");
    expect(une()).toBe(une());
  });

  it("PilePastilles : une capsule par marche, la marche active en orange ; 5 mots → rien", () => {
    const html = rendre(C.PilePastilles, { lignes: ["Tout", "de suite", "avec nous"], debutsMotsImages: [100, 120, 140], image: 130, ips: IPS, zone: ZONE_9_16, taillePx: 62 });
    expect(html).toContain("data-pile-pastilles");
    expect(html.match(/data-pile-marche="/g)).toHaveLength(3);
    expect(html).toContain("Tout");
    expect(html).toContain("de suite");
    expect(html).toContain("avec nous");
    expect(html).toContain("#D97757"); // mot dit de la charte sur noir
    expect(rendre(C.PilePastilles, { lignes: ["un deux trois quatre cinq", "Deux"], debutsMotsImages: [0, 10], image: 20, ips: IPS, zone: ZONE_9_16, taillePx: 62 })).toBe("");
    expect(rendre(C.PilePastilles, { lignes: ["Un"], debutsMotsImages: [0], image: 20, ips: IPS, zone: ZONE_9_16, taillePx: 62 })).toBe("");
  });

  it("PilePastilles en 16:9 : une capsule par marche, comme en 9:16", () => {
    const html = rendre(C.PilePastilles, {
      lignes: ["On regarde", "le résultat", "ensemble"],
      debutsMotsImages: [0, 20, 40],
      image: 200,
      ips: IPS,
      zone: ZONE_16_9,
      taillePx: 72,
    });
    expect(html).toContain("data-pile-pastilles");
    expect(html.match(/data-pile-marche="/g)).toHaveLength(3);
    expect(html).toContain("On regarde");
    expect(html).toContain("#D97757");
  });
});

describe("gardes statiques de la fiche", () => {
  it("le module pur : aucun alias @/, ni React, ni Remotion, ni horloge, ni hasard, ni réseau", () => {
    const s = readFileSync("src/briques/motion/texte-effets/pastille-montante.ts", "utf8");
    expect(s).not.toMatch(/from\s+["']@\//);
    expect(s).not.toMatch(/from\s+["'](react|remotion)/);
    expect(s).not.toMatch(/Date\.now|Math\.random|performance\.now|fetch\(/);
    expect(s).toMatch(/from\s+["']\.\.\/\.\.\/sous-titres\/escalier["']/);
  });

  it("les composants : aucun alias @/, aucune horloge Remotion, aucune couleur hors charte", () => {
    for (const f of [
      "studio-rendu/compositions/commune/texte-effets/PastilleMontante.tsx",
      "studio-rendu/compositions/commune/texte-effets/PilePastilles.tsx",
    ]) {
      const s = readFileSync(f, "utf8");
      expect(s, f).not.toMatch(/from\s+["']@\//);
      expect(s, f).not.toMatch(/useCurrentFrame|useVideoConfig|Math\.random|Date\.now|performance\.now|new Date|fetch\(/);
      expect(s, f).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    }
  });
});
