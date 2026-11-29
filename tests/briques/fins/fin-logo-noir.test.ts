/**
 * Fin : le logo Axion se construit puis fondu au noir (fiche 23, plan des effets V4).
 * Le module pur décrit trois phases (révélation, tenue, voile noir), borne la durée à 1,5–4 s, garantit une
 * dernière image noire, et pose un carré de logo centré, hors de la bande des sous-titres, en 9:16 comme en 16:9.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANDE_SOUS_TITRES_BAS,
  BANDE_SOUS_TITRES_HAUT,
  DUREE_LOGO_MAX_MS,
  DUREE_LOGO_MIN_MS,
  FIN_LOGO_NOIR_ACTIF,
  dureeLogoBornee,
  finLogoAuTemps,
  geometrieLogo,
} from "../../../studio-rendu/compositions/commune/fin/logo-construit";

const DOSSIER = join(process.cwd(), "studio-rendu/compositions/commune/fin");
const sansCommentaires = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

describe("phases du logo construit", () => {
  const D = 4000;

  it("0 → 40 % : masque de révélation ; logo à l'écran, aucun voile", () => {
    expect(finLogoAuTemps(0, D)).toEqual({ revelation: 0, opaciteLogo: 1, opaciteNoir: 0 });
    const quart = finLogoAuTemps(D * 0.2, D);
    expect(quart.revelation).toBeGreaterThan(0);
    expect(quart.revelation).toBeLessThan(1);
    expect(quart.opaciteLogo).toBe(1);
    expect(quart.opaciteNoir).toBe(0);
    expect(finLogoAuTemps(D * 0.4, D).revelation).toBe(1);
    expect(finLogoAuTemps(D * 0.399, D).revelation).toBeLessThan(1);
  });

  it("40 → 75 % : tenue ; 75 → 100 % : voile noir, dernière image noire", () => {
    for (const f of [0.4, 0.5, 0.6, 0.75]) expect(finLogoAuTemps(D * f, D).opaciteNoir, `${f}`).toBe(0);
    expect(finLogoAuTemps(D * 0.875, D).opaciteNoir).toBeCloseTo(0.5, 6);
    const fin = finLogoAuTemps(D, D);
    expect(fin.opaciteNoir).toBe(1);
    expect(fin.revelation).toBe(1);
    expect(fin.opaciteLogo).toBe(1);
  });

  it("valeurs bornées et monotones sur toute la durée", () => {
    let revelation = -1;
    let noir = -1;
    for (let i = 0; i <= 200; i++) {
      const e = finLogoAuTemps((D * i) / 200, D);
      expect(Number.isFinite(e.revelation) && Number.isFinite(e.opaciteLogo) && Number.isFinite(e.opaciteNoir)).toBe(true);
      for (const v of [e.revelation, e.opaciteLogo, e.opaciteNoir]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(e.revelation).toBeGreaterThanOrEqual(revelation);
      expect(e.opaciteNoir).toBeGreaterThanOrEqual(noir);
      expect(e.opaciteLogo).toBe(1);
      revelation = e.revelation;
      noir = e.opaciteNoir;
    }
  });
});

describe("bornes de durée (1 500 à 4 000 ms)", () => {
  it("constantes et durée courte ramenée à 1 500 ms", () => {
    expect(DUREE_LOGO_MIN_MS).toBe(1500);
    expect(DUREE_LOGO_MAX_MS).toBe(4000);
    expect(dureeLogoBornee(1000)).toBe(DUREE_LOGO_MIN_MS);
    expect(dureeLogoBornee(8000)).toBe(DUREE_LOGO_MAX_MS);
    expect(dureeLogoBornee(2500)).toBe(2500);
    expect(dureeLogoBornee(Number.NaN)).toBe(DUREE_LOGO_MIN_MS);
    const court = finLogoAuTemps(400, 1000);
    expect(court.revelation).toBeGreaterThan(0);
    // 400 ms = 26,7 % de 1 500 ms : la révélation n'est pas finie (elle le serait à 40 % de 1 000 ms).
    expect(court.revelation).toBeLessThan(1);
    // 1 125 ms = 75 % de 1 500 ms : pas encore de voile (il le serait déjà pour une durée de 1 000 ms).
    expect(finLogoAuTemps(1125, 1000).opaciteNoir).toBe(0);
    expect(finLogoAuTemps(1500, 1000).opaciteNoir).toBe(1);
  });

  it("durée longue ramenée à 4 000 ms", () => {
    // 1 600 ms = 40 % de 4 000 ms (et seulement 20 % de 8 000 ms).
    expect(finLogoAuTemps(1600, 8000).revelation).toBe(1);
    // 3 000 ms = 75 % de 4 000 ms (et 37,5 % de 8 000 ms).
    expect(finLogoAuTemps(3000, 8000).opaciteNoir).toBe(0);
    expect(finLogoAuTemps(3500, 8000).opaciteNoir).toBeCloseTo(0.5, 6);
    expect(finLogoAuTemps(5000, 8000).opaciteNoir).toBe(1);
  });

  it("instants hors de [0, durée] et entrées invalides : bornés, jamais NaN", () => {
    expect(finLogoAuTemps(-100, 4000)).toEqual(finLogoAuTemps(0, 4000));
    expect(finLogoAuTemps(99999, 4000)).toEqual(finLogoAuTemps(4000, 4000));
    const invalide = finLogoAuTemps(Number.NaN, Number.NaN);
    expect(Object.values(invalide).every(Number.isFinite)).toBe(true);
    expect(invalide).toEqual(finLogoAuTemps(0, DUREE_LOGO_MIN_MS));
  });

  it("dernière image noire pour toutes les durées permises", () => {
    for (const d of [1500, 1750, 2000, 2500, 3000, 3500, 4000]) {
      const fin = finLogoAuTemps(d, d);
      expect(fin.opaciteNoir, `${d} ms`).toBe(1);
      expect(fin.revelation, `${d} ms`).toBe(1);
    }
  });
});

describe("géométrie du logo : carré centré, 9:16 et 16:9", () => {
  const FORMATS: readonly (readonly [number, number])[] = [
    [1080, 1920],
    [1920, 1080],
    [1080, 1080],
    [720, 1280],
    [1280, 720],
  ];

  it("carré, ≤ 35 % de la petite dimension, entièrement dans l'image", () => {
    for (const [largeur, hauteur] of FORMATS) {
      const g = geometrieLogo(largeur, hauteur);
      const nom = `${largeur}×${hauteur}`;
      expect(g.cote, nom).toBeGreaterThan(0);
      expect(g.largeur, nom).toBe(g.cote);
      expect(g.hauteur, nom).toBe(g.cote);
      // Comparaison en centièmes : 0,35 × 720 vaut 251,999… en virgule flottante, mais 252 px = 35 % exactement.
      expect(g.cote * 100, nom).toBeLessThanOrEqual(35 * Math.min(largeur, hauteur));
      expect(g.x, nom).toBeGreaterThanOrEqual(0);
      expect(g.y, nom).toBeGreaterThanOrEqual(0);
      expect(g.x + g.cote, nom).toBeLessThanOrEqual(largeur);
      expect(g.y + g.cote, nom).toBeLessThanOrEqual(hauteur);
    }
  });

  it("centré horizontalement et verticalement (au demi-pixel près sur les tailles impaires)", () => {
    for (const [largeur, hauteur] of FORMATS) {
      const g = geometrieLogo(largeur, hauteur);
      const nom = `${largeur}×${hauteur}`;
      expect(Math.abs(g.x + g.cote / 2 - largeur / 2), nom).toBeLessThanOrEqual(0.5);
      expect(Math.abs(g.y + g.cote / 2 - hauteur / 2), nom).toBeLessThanOrEqual(0.5);
    }
  });

  it("rien dans la bande basse des sous-titres (y 63–70 %)", () => {
    for (const [largeur, hauteur] of FORMATS) {
      const g = geometrieLogo(largeur, hauteur);
      const nom = `${largeur}×${hauteur}`;
      expect(g.y + g.cote, nom).toBeLessThan(BANDE_SOUS_TITRES_HAUT * hauteur);
      expect(g.y + g.cote, nom).toBeLessThan(BANDE_SOUS_TITRES_BAS * hauteur);
      // Aucun chevauchement avec la bande : le carré finit avant (ou commence après) la bande.
      expect(g.y < BANDE_SOUS_TITRES_BAS * hauteur && BANDE_SOUS_TITRES_HAUT * hauteur < g.y + g.cote, nom).toBe(false);
    }
  });

  it("entrées invalides : côté nul, pas de NaN", () => {
    for (const g of [geometrieLogo(0, 0), geometrieLogo(Number.NaN, 1080), geometrieLogo(1080, -1)]) {
      expect(g.cote).toBe(0);
      expect(g.x).toBe(0);
      expect(g.y).toBe(0);
    }
  });
});

describe("pureté et sources", () => {
  const modulePur = sansCommentaires(readFileSync(join(DOSSIER, "logo-construit.ts"), "utf8"));
  const composant = sansCommentaires(readFileSync(join(DOSSIER, "FinLogoNoir.tsx"), "utf8"));

  it("interrupteur éteint, module sans import ni horloge ni hasard", () => {
    expect(FIN_LOGO_NOIR_ACTIF).toBe(false);
    expect(modulePur).not.toMatch(/\bimport\b/);
    expect(modulePur).not.toMatch(/Math\.random|Date\.now|performance\.now|new Date/);
    expect(modulePur).not.toMatch(/\b(window|document|fetch)\b/);
    expect(modulePur).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });

  it("déterministe : deux appels identiques, aucune entrée modifiée", () => {
    const a = finLogoAuTemps(1234, 3000);
    expect(finLogoAuTemps(1234, 3000)).toEqual(a);
    expect(JSON.stringify(finLogoAuTemps(1234, 3000))).toBe(JSON.stringify(a));
    expect(geometrieLogo(1080, 1920)).toEqual(geometrieLogo(1080, 1920));
  });

  it("le composant utilise le logo de la charte (même fichier que la carte de fin) et les fonctions pures", () => {
    expect(composant).toContain('from "./logo-axion-fond-sombre.png"');
    expect(composant).toMatch(/<Img\b/);
    expect(composant).toContain("finLogoAuTemps");
    expect(composant).toContain("geometrieLogo");
    expect(composant).not.toMatch(/Math\.random|Date\.now|new Date/);
  });
});
