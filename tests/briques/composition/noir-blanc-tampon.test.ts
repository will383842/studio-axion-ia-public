/**
 * Fiche 21 du plan des effets V4 — noir et blanc + tampon d'échec (#16).
 * PUR : plages → tampons, liste fermée de textes, frappe en 3 images, placement centré hors ZONE_VISAGE
 * en 9:16 et en 16:9. Aucun rendu réel.
 */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DECALAGE_TAMPON_SEC, NOIR_BLANC_TAMPON_ACTIF, tamponsDesPlages } from "../../../src/briques/composition/noir-blanc-tampon";
import { verifierDefinition, type DefinitionObjet, type TonObjet } from "../../../src/briques/motion/petits-objets/contrat";
import {
  ANGLE_MAX_DEGRES,
  ECHELLE_DEPART,
  IMAGES_FRAPPE,
  OBJET_TAMPON_ECHEC,
  TEXTES_TAMPON_ECHEC,
  angleTampon,
  cadreTamponEchec,
  echelleFrappe,
  type FormatTamponEchec,
  type ParametresTamponEchec,
} from "../../../src/briques/motion/petits-objets/tampon-echec";
import { couleurDuTon } from "../../../src/briques/motion/petits-objets/tons";
import { BANDE_SOUS_TITRES } from "../../../src/briques/motion/petits-objets/zones";
import { PALETTE } from "../../../src/briques/charte/axion-2026";
import type { FondAxion } from "../../../src/briques/jetons-motion";
import { seChevauchent, ZONE_VISAGE } from "../../../src/briques/plan-scenes/zones";

const DEF = OBJET_TAMPON_ECHEC as unknown as DefinitionObjet<ParametresTamponEchec>;
const P: ParametresTamponEchec = { texte: "Raté" };
const TONS: TonObjet[] = ["neutre", "accent", "valide", "erreur"];
const FONDS: FondAxion[] = ["ivoire", "noir"];
const D = 60;

function rendre(p: unknown, image: number, o: { ton?: TonObjet; fond?: FondAxion; graine?: number; dureeImages?: number } = {}): string {
  return renderToStaticMarkup(
    DEF.Rendu({
      image,
      fps: 25,
      dureeImages: o.dureeImages ?? D,
      fond: o.fond ?? "noir",
      ton: o.ton,
      graine: o.graine ?? 7,
      parametres: p as ParametresTamponEchec,
    }),
  );
}

const echelleDe = (m: string): number => Number(/scale\(([-\d.]+)\)/.exec(m)?.[1]);
const angleDe = (m: string): number => Number(/rotate\(([-\d.]+)/.exec(m)?.[1]);

describe("tamponsDesPlages", () => {
  it("éteint par défaut", () => expect(NOIR_BLANC_TAMPON_ACTIF).toBe(false));

  it("0 plage → aucun tampon", () => {
    expect(tamponsDesPlages([])).toEqual([]);
  });

  it("1 plage → un tampon posé 0,2 s après le début, jusqu'à la fin de la plage", () => {
    expect(DECALAGE_TAMPON_SEC).toBe(0.2);
    expect(tamponsDesPlages([[1.05, 2.1]])).toEqual([{ debutSec: 1.25, finSec: 2.1, texte: "Raté" }]);
  });

  it("2 plages → deux tampons, dans l'ordre, sans dérive au millième", () => {
    expect(tamponsDesPlages([[0.5, 1.5], [3, 4]])).toEqual([
      { debutSec: 0.7, finSec: 1.5, texte: "Raté" },
      { debutSec: 3.2, finSec: 4, texte: "Raté" },
    ]);
    // 0,1 + 0,2 vaut 0,30000000000000004 en flottant : la sortie reste au millième.
    expect(tamponsDesPlages([[0.1, 0.5]])[0]?.debutSec).toBe(0.3);
  });

  it("aucune mutation de l'entrée, même résultat au 2e appel", () => {
    const plages: [number, number][] = [[1, 2], [5, 6]];
    const avant = JSON.stringify(plages);
    const a = tamponsDesPlages(plages);
    const b = tamponsDesPlages(plages);
    expect(b).toEqual(a);
    expect(JSON.stringify(plages)).toBe(avant);
  });

  it("entrées non finies ignorées, jamais d'exception", () => {
    expect(tamponsDesPlages([[1, 2], [Number.NaN, 3], [4, Number.POSITIVE_INFINITY]])).toHaveLength(1);
    expect(() => tamponsDesPlages(undefined as unknown as [number, number][])).not.toThrow();
  });
});

describe("OBJET_TAMPON_ECHEC — contrat", () => {
  it("id, famille, capacité, données, définition valide", () => {
    expect(OBJET_TAMPON_ECHEC.id).toBe("objet-tampon-echec");
    expect(OBJET_TAMPON_ECHEC.famille).toBe("marque");
    expect(OBJET_TAMPON_ECHEC.capacite).toBe("objet.marque");
    expect(OBJET_TAMPON_ECHEC.donnees).toBe("aucune");
    expect(verifierDefinition(OBJET_TAMPON_ECHEC)).toBe("ok");
  });

  it("liste fermée et figée, exactement les trois textes de la fiche", () => {
    expect(Object.isFrozen(TEXTES_TAMPON_ECHEC)).toBe(true);
    expect(TEXTES_TAMPON_ECHEC).toEqual(["Raté", "Perdu", "Échec"]);
  });

  it("les textes de la liste passent, casse et espaces indifférents", () => {
    for (const texte of TEXTES_TAMPON_ECHEC) expect(DEF.valider({ texte })).toEqual({ texte });
    expect(DEF.valider({ texte: "  raté  " })).toEqual({ texte: "Raté" });
    expect(DEF.valider({ texte: "ÉCHEC" })).toEqual({ texte: "Échec" });
    expect(DEF.valider({ texte: "perdu" })).toEqual({ texte: "Perdu" });
  });

  it("texte hors liste → null ; mauvaise entrée → null, jamais d'exception", () => {
    for (const texte of ["Wasted", "Bien joué", "Ratés", "echec", "", "   ", "un deux trois quatre cinq"])
      expect(DEF.valider({ texte })).toBeNull();
    for (const mauvais of [undefined, null, {}, 5, "Raté", { texte: 3 }, { texte: null }]) expect(DEF.valider(mauvais)).toBeNull();
    expect(() => DEF.valider(undefined)).not.toThrow();
  });
});

describe("OBJET_TAMPON_ECHEC — rendu", () => {
  it("déterministe, texte de la liste en capitales, sortie en 6 images", () => {
    expect(rendre(P, 20)).toBe(rendre(P, 20));
    expect(rendre(P, 30)).toContain("RATÉ");
    expect(rendre({ texte: "Échec" }, 30)).toContain("ÉCHEC");
    expect(rendre(P, D - 1)).toMatch(/opacity="0"/);
    const sous = Array.from({ length: D }, (_, i) => i).filter((i) => !/opacity="1"/.test(rendre(P, i)) && i > 10);
    expect(sous).toEqual([54, 55, 56, 57, 58, 59]);
  });

  it("frappe : échelle 1,4 → 1 en 3 images, puis tenue", () => {
    expect(IMAGES_FRAPPE).toBe(3);
    expect(ECHELLE_DEPART).toBe(1.4);
    expect(echelleFrappe(0)).toBe(1.4);
    expect(echelleFrappe(1)).toBeCloseTo(1.2);
    expect(echelleFrappe(2)).toBe(1);
    expect(echelleFrappe(3)).toBe(1);
    expect(echelleDe(rendre(P, 0))).toBeCloseTo(1.4);
    expect(echelleDe(rendre(P, 1))).toBeCloseTo(1.2);
    expect(echelleDe(rendre(P, 2))).toBeCloseTo(1);
    expect(echelleDe(rendre(P, 30))).toBeCloseTo(1);
  });

  it("inclinaison ≤ 10°, tirée de la graine (aucun Math.random)", () => {
    for (const graine of [0, 1, 7, 99, 12345]) {
      expect(Math.abs(angleTampon(graine))).toBeLessThanOrEqual(ANGLE_MAX_DEGRES);
      expect(Math.abs(angleDe(rendre(P, 30, { graine })))).toBeLessThanOrEqual(ANGLE_MAX_DEGRES + 0.001);
      expect(rendre(P, 30, { graine })).toBe(rendre(P, 30, { graine }));
    }
    expect(Math.abs(angleTampon(-3))).toBeLessThanOrEqual(ANGLE_MAX_DEGRES);
  });

  it("couleurs de la charte seulement, aucun filtre ni masque", () => {
    const permis = new Set(Object.values(PALETTE).map((c) => c.toLowerCase()));
    for (const fond of FONDS) for (const ton of TONS) permis.add(couleurDuTon(ton, fond).toLowerCase());
    for (const fond of FONDS) for (const ton of TONS) {
      const m = rendre(P, 30, { fond, ton });
      expect(m).not.toMatch(/filter|mask|drop-shadow/i);
      for (const c of m.matchAll(/(?:fill|stroke)="([^"]+)"/g)) if (c[1] !== "none") expect(permis.has(c[1]!.toLowerCase())).toBe(true);
    }
  });

  it("jamais le visuel « Wasted » : seul le mot français de la liste est écrit", () => {
    const m = rendre(P, 30);
    expect(m.toLowerCase()).not.toContain("wasted");
    for (const texte of TEXTES_TAMPON_ECHEC) expect(rendre({ texte }, 30).toLowerCase()).not.toContain("wasted");
  });

  it("entrée invalide : rendu vide, sans exception", () => {
    expect(() => rendre(null, 10)).not.toThrow();
    expect(rendre(null, 10)).not.toContain("<text");
  });

  it("durée courte (1 s) et longue (3 s) : frappe identique, sortie en 6 images", () => {
    for (const dureeImages of [25, 75]) {
      expect(echelleDe(rendre(P, 0, { dureeImages }))).toBeCloseTo(1.4);
      expect(echelleDe(rendre(P, 2, { dureeImages }))).toBeCloseTo(1);
      expect(rendre(P, dureeImages - 1, { dureeImages })).toMatch(/opacity="0"/);
      expect(rendre(P, 10, { dureeImages })).toMatch(/opacity="1"/);
    }
  });
});

describe("placement — centré, hors ZONE_VISAGE, en 9:16 et 16:9", () => {
  const FORMATS: Record<FormatTamponEchec, { largeur: number; hauteur: number }> = {
    "9:16": { largeur: 1080, hauteur: 1920 },
    "16:9": { largeur: 1920, hauteur: 1080 },
  };

  for (const format of ["9:16", "16:9"] as const) {
    it(`${format} : boîte centrée, dans le cadre, hors visage et hors sous-titres`, () => {
      const cadre = FORMATS[format];
      const z = cadreTamponEchec(format);
      expect(z.x + z.largeur / 2).toBeCloseTo(50, 6);
      expect(z.x).toBeGreaterThanOrEqual(0);
      expect(z.y).toBeGreaterThanOrEqual(0);
      expect(z.x + z.largeur).toBeLessThanOrEqual(100);
      expect(z.y + z.hauteur).toBeLessThanOrEqual(100);
      expect(seChevauchent(z, ZONE_VISAGE)).toBe(false);
      expect(seChevauchent(z, BANDE_SOUS_TITRES)).toBe(false);
      // Même tampon physique dans les deux formats : 648 px de large, rapport 3:1.
      const largeurPx = (z.largeur / 100) * cadre.largeur;
      const hauteurPx = (z.hauteur / 100) * cadre.hauteur;
      expect(largeurPx).toBeCloseTo(648, 6);
      expect(largeurPx / hauteurPx).toBeCloseTo(3, 6);
    });
  }

  it("le format inconnu retombe sur 9:16, jamais d'exception", () => {
    expect(() => cadreTamponEchec("4:5" as FormatTamponEchec)).not.toThrow();
    expect(cadreTamponEchec("4:5" as FormatTamponEchec)).toEqual(cadreTamponEchec("9:16"));
  });
});

describe("gardes statiques", () => {
  const SRC_TAMPON = readFileSync(new URL("../../../src/briques/motion/petits-objets/tampon-echec.tsx", import.meta.url), "utf8");
  const SRC_EFFET = readFileSync(new URL("../../../src/briques/composition/noir-blanc-tampon.ts", import.meta.url), "utf8");

  it("tampon : imports relatifs, aucun motif interdit, aucun littéral de couleur", () => {
    for (const source of [SRC_TAMPON, SRC_EFFET]) {
      expect(source).not.toMatch(/@\//);
      expect(source).not.toMatch(/Math\.random/);
      expect(source).not.toMatch(/remotion|VideoAnimeeV4|briques-v4/);
      expect(source).not.toMatch(/from\s+["'][^"']*(?:moteurs|domaine|services|droits|bibliotheque-video|faits-script)\//);
    }
    expect(SRC_TAMPON).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(SRC_TAMPON).not.toMatch(/filter|mask|drop-shadow/i);
  });

  it("le tampon n'est pas le visuel « Wasted » : la consigne est écrite dans le fichier", () => {
    expect(SRC_TAMPON).toMatch(/Wasted/);
    expect(SRC_TAMPON).toMatch(/INTERDIT/);
  });

  it("la pièce n'est pas inscrite au registre (index des petits objets)", () => {
    const index = readFileSync(new URL("../../../src/briques/motion/petits-objets/index.ts", import.meta.url), "utf8");
    expect(index).not.toMatch(/tampon-echec/);
  });
});
