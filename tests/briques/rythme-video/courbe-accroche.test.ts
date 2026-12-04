/**
 * FICHE 03 — courbe d'accroche (plan des effets V4).
 *
 * Tests directs, à attente exacte : cibles par niveau (dynamique 30, standard 18, sobre 10, aucun 0), accroche ×1,5
 * des vidéos courtes (25 % de la durée, bornés 3..15 s), accroche ×1,35 des vidéos longues (30 s), baisse finale ×0,9
 * / ×0,8, lissage de 2 s (aucun saut brutal), total dynamique de 222,6 s à 114 ±15 %, tranche 1 ≥ 1,3 × moyenne,
 * dernier tiers ≤ 0,85 × moyenne, absence de baisse finale en dessous de 20 s.
 *
 * Durées de la fiche (5, 15, 30, 60, 90, 180, 222,6 s), durées très courtes (≤ 2 s) et très longue (300 s) ; la courbe
 * ne dépend pas du cadre : 1080×1920 (9:16) et 1920×1080 (16:9) rendent la même courbe, elle n'a pas de paramètre de
 * cadre. Totalité : durée ≤ 0 ou NaN → `[]`, jamais d'exception, aucun hasard (deux appels identiques rendent le même
 * tableau, et le tableau rendu n'est jamais partagé).
 */
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  CIBLES_COUPES_PAR_MINUTE,
  DUREE_COURTE_MAX_MS,
  DUREE_SANS_BAISSE_FINALE_MS,
  LISSAGE_MS,
  TRANCHE_MS,
  cibleCoupesParMinute,
  cibleCoupesParTranche,
  densiteA,
} from "@/briques/rythme-video/courbe-accroche";
import type { NiveauEffectif } from "@/briques/rythme-video/correspondances";

/** Les quatre crans de la courbe, du plus calme au plus dense. */
const NIVEAUX: readonly NiveauEffectif[] = ["aucun", "sobre", "standard", "dynamique"];
/** Durées de la fiche, en millisecondes (222,6 s = la vidéo de référence). */
const DUREES_MS = [5000, 15000, 30000, 60000, 90000, 180000, 222600] as const;
/** Cadres de tournage : la courbe n'a pas de paramètre de cadre, les deux doivent rendre la même chose. */
const RATIOS = ["9:16", "16:9"] as const;
/** Pas d'échantillonnage des tests de forme (les rampes de lissage durent 2 000 ms). */
const PAS_MS = 20;
/** Niveau inconnu, pour la totalité (le type interdit, le comportement doit tenir). */
const NIVEAU_BIDON = "bidon" as unknown as NiveauEffectif;

const somme = (valeurs: readonly number[]): number => valeurs.reduce((total, valeur) => total + valeur, 0);

/** Coupes visées dans [debutMs, finMs[, échantillonnées au pas de `PAS_MS` (trapèzes : exact sur les rampes). */
function coupesEchantillonnees(dureeMs: number, niveau: NiveauEffectif, debutMs = 0, finMs = dureeMs): number {
  let coupes = 0;
  for (let tMs = debutMs; tMs < finMs; tMs += PAS_MS) {
    const fin = Math.min(finMs, tMs + PAS_MS);
    const densite = (densiteA(tMs, dureeMs, niveau) + densiteA(fin, dureeMs, niveau)) / 2;
    coupes += (densite * (fin - tMs)) / 60000;
  }
  return coupes;
}

/** Densité moyenne (coupes/min) d'une fenêtre, échantillonnée. */
function densiteMoyenne(dureeMs: number, niveau: NiveauEffectif, debutMs = 0, finMs = dureeMs): number {
  return (coupesEchantillonnees(dureeMs, niveau, debutMs, finMs) * 60000) / (finMs - debutMs);
}

/** Instant au cœur du corps de la vidéo (entre l'accroche et la baisse finale), d'après la fiche. */
function instantCorps(dureeMs: number): number {
  if (dureeMs <= DUREE_COURTE_MAX_MS) {
    const accrocheMs = Math.min(dureeMs, Math.min(15000, Math.max(3000, dureeMs * 0.25)));
    const debutFinMs = dureeMs >= DUREE_SANS_BAISSE_FINALE_MS ? dureeMs * 0.85 : dureeMs;
    return (accrocheMs + debutFinMs) / 2;
  }
  return (30000 + (dureeMs * 2) / 3) / 2;
}

/** Plus grand écart entre deux valeurs voisines d'une fenêtre échantillonnée. */
function plusGrandPas(dureeMs: number, niveau: NiveauEffectif, debutMs: number, finMs: number): number {
  let ecartMax = 0;
  let precedent = densiteA(debutMs, dureeMs, niveau);
  for (let tMs = debutMs + 10; tMs <= finMs; tMs += 10) {
    const valeur = densiteA(tMs, dureeMs, niveau);
    ecartMax = Math.max(ecartMax, Math.abs(valeur - precedent));
    precedent = valeur;
  }
  return ecartMax;
}

describe("cibles par niveau", () => {
  it("table exacte des quatre crans", () => {
    expect(CIBLES_COUPES_PAR_MINUTE).toEqual({ aucun: 0, sobre: 10, standard: 18, dynamique: 30 });
    expect(cibleCoupesParMinute("dynamique")).toBe(30);
    expect(cibleCoupesParMinute("standard")).toBe(18);
    expect(cibleCoupesParMinute("sobre")).toBe(10);
    expect(cibleCoupesParMinute("aucun")).toBe(0);
  });

  it("le corps de la vidéo porte exactement la cible du niveau", () => {
    for (const dureeMs of DUREES_MS) {
      for (const niveau of NIVEAUX) {
        expect(densiteA(instantCorps(dureeMs), dureeMs, niveau)).toBeCloseTo(CIBLES_COUPES_PAR_MINUTE[niveau], 9);
      }
    }
  });

  it("niveau aucun : densité nulle partout, quelle que soit la durée", () => {
    for (const dureeMs of DUREES_MS) {
      for (let tMs = 0; tMs <= dureeMs; tMs += dureeMs / 50) {
        expect(densiteA(tMs, dureeMs, "aucun")).toBe(0);
      }
    }
  });
});

describe("accroche dense puis régulier", () => {
  it("vidéo courte : premiers 25 % à ×1,5, corps à ×1,0, derniers 15 % à ×0,9", () => {
    const dureeMs = 30000;
    expect(densiteA(0, dureeMs, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(6000, dureeMs, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(16500, dureeMs, "dynamique")).toBeCloseTo(30, 9);
    expect(densiteA(29500, dureeMs, "dynamique")).toBeCloseTo(27, 9);
    expect(densiteA(29500, dureeMs, "sobre")).toBeCloseTo(9, 9);
    expect(densiteA(29500, dureeMs, "standard")).toBeCloseTo(16.2, 9);
  });

  it("accroche courte bornée : 3 s au minimum, 15 s au maximum", () => {
    expect(densiteA(0, 5000, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(1500, 5000, "dynamique")).toBeCloseTo(45, 9);
    // 2 500 ms est déjà dans la rampe de lissage (frontière à 3 000 ms) : 1,375 × 30.
    expect(densiteA(2500, 5000, "dynamique")).toBeCloseTo(41.25, 9);
    expect(densiteA(4000, 5000, "dynamique")).toBeCloseTo(30, 9);
    expect(densiteA(13000, 60000, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(20000, 60000, "dynamique")).toBeCloseTo(30, 9);
  });

  it("vidéo longue : 30 premières secondes à ×1,35, dernier tiers à ×0,8", () => {
    const dureeMs = 222600;
    expect(densiteA(0, dureeMs, "dynamique")).toBeCloseTo(40.5, 9);
    expect(densiteA(28000, dureeMs, "dynamique")).toBeCloseTo(40.5, 9);
    expect(densiteA(40000, dureeMs, "dynamique")).toBeCloseTo(30, 9);
    expect(densiteA(200000, dureeMs, "dynamique")).toBeCloseTo(24, 9);
    expect(densiteA(200000, dureeMs, "standard")).toBeCloseTo(14.4, 9);
    expect(densiteA(200000, dureeMs, "sobre")).toBeCloseTo(8, 9);
  });

  it("frontière des 60 s : la vidéo courte accroche plus fort que la longue", () => {
    expect(densiteA(0, DUREE_COURTE_MAX_MS, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(0, DUREE_COURTE_MAX_MS + 1, "dynamique")).toBeCloseTo(40.5, 9);
    expect(densiteA(0, DUREE_COURTE_MAX_MS, "dynamique")).toBeGreaterThan(
      densiteA(0, DUREE_COURTE_MAX_MS + 1, "dynamique"),
    );
  });

  it("la densité reste entre 0,8 et 1,5 fois la cible du niveau", () => {
    for (const dureeMs of DUREES_MS) {
      for (const niveau of NIVEAUX) {
        const cible = CIBLES_COUPES_PAR_MINUTE[niveau];
        for (let tMs = 0; tMs <= dureeMs; tMs += dureeMs / 200) {
          const densite = densiteA(tMs, dureeMs, niveau);
          expect(densite).toBeGreaterThanOrEqual(cible * 0.8);
          expect(densite).toBeLessThanOrEqual(cible * 1.5);
        }
      }
    }
  });
});

describe("lissage des paliers sur 2 s", () => {
  it("aucun saut brutal aux deux frontières d'une vidéo longue", () => {
    const dureeMs = 222600;
    // Saut brut = 0,35 × 30 = 10,5 coupes/min ; lissé sur 2 s, il vaut 0,0525 par pas de 10 ms.
    expect(plusGrandPas(dureeMs, "dynamique", 29000, 31000)).toBeLessThanOrEqual(0.06);
    expect(plusGrandPas(dureeMs, "dynamique", 147400, 149400)).toBeLessThanOrEqual(0.04);
  });

  it("la rampe dure exactement 2 s et passe par le milieu des deux paliers", () => {
    const dureeMs = 222600;
    expect(LISSAGE_MS).toBe(2000);
    expect(densiteA(28999, dureeMs, "dynamique")).toBeCloseTo(40.5, 9);
    expect(densiteA(30000, dureeMs, "dynamique")).toBeCloseTo(35.25, 9);
    expect(densiteA(31001, dureeMs, "dynamique")).toBeCloseTo(30, 9);
    expect(densiteA(147399, dureeMs, "dynamique")).toBeCloseTo(30, 9);
    expect(densiteA(148400, dureeMs, "dynamique")).toBeCloseTo(27, 9);
    expect(densiteA(149401, dureeMs, "dynamique")).toBeCloseTo(24, 9);
  });

  it("la rampe est monotone et conserve l'aire (moyenne = moyenne des deux paliers)", () => {
    const dureeMs = 222600;
    let precedent = Number.POSITIVE_INFINITY;
    for (let tMs = 29000; tMs <= 31000; tMs += 100) {
      const densite = densiteA(tMs, dureeMs, "dynamique");
      expect(densite).toBeLessThanOrEqual(precedent);
      precedent = densite;
    }
    expect(densiteMoyenne(dureeMs, "dynamique", 29000, 31000)).toBeCloseTo(35.25, 2);
    expect(densiteMoyenne(dureeMs, "dynamique", 147400, 149400)).toBeCloseTo(27, 2);
  });
});

describe("cibleCoupesParTranche", () => {
  it("une tranche par 30 s, la dernière plus courte si besoin", () => {
    expect(cibleCoupesParTranche(5000, "dynamique")).toHaveLength(1);
    expect(cibleCoupesParTranche(TRANCHE_MS, "dynamique")).toHaveLength(1);
    expect(cibleCoupesParTranche(TRANCHE_MS + 1, "dynamique")).toHaveLength(2);
    expect(cibleCoupesParTranche(90000, "dynamique")).toHaveLength(3);
    expect(cibleCoupesParTranche(180000, "dynamique")).toHaveLength(6);
    expect(cibleCoupesParTranche(222600, "dynamique")).toHaveLength(8);
    expect(cibleCoupesParTranche(222600, "dynamique", 10000)).toHaveLength(23);
    expectTypeOf(cibleCoupesParTranche(0, "aucun")).toEqualTypeOf<number[]>();
    expectTypeOf(densiteA).returns.toBeNumber();
  });

  it("total dynamique sur 222,6 s = 114 coupes ±15 %", () => {
    const tranches = cibleCoupesParTranche(222600, "dynamique");
    const total = somme(tranches);
    expect(total).toBeGreaterThanOrEqual(114 * 0.85);
    expect(total).toBeLessThanOrEqual(114 * 1.15);
    expect(total).toBe(109);
    // Cohérence avec la courbe : le total des tranches vaut l'intégrale de la densité (à l'arrondi près).
    expect(Math.abs(total - coupesEchantillonnees(222600, "dynamique"))).toBeLessThanOrEqual(total * 0.03);
  });

  it("tranche 1 ≥ 1,3 × moyenne (vidéo de référence)", () => {
    for (const niveau of ["sobre", "standard", "dynamique"] as const) {
      const tranches = cibleCoupesParTranche(222600, niveau);
      const moyenne = somme(tranches) / tranches.length;
      expect(tranches[0]).toBeGreaterThanOrEqual(1.3 * moyenne);
    }
  });

  it("dernier tiers ≤ 0,85 × moyenne (vidéos longues)", () => {
    for (const dureeMs of [90000, 180000, 222600]) {
      for (const niveau of ["standard", "dynamique"] as const) {
        const moyenneGlobale = densiteMoyenne(dureeMs, niveau);
        const moyenneDernierTiers = densiteMoyenne(dureeMs, niveau, (dureeMs * 2) / 3, dureeMs);
        expect(moyenneDernierTiers).toBeLessThanOrEqual(0.85 * moyenneGlobale);
      }
    }
  });

  it("proportionnelle à la durée : le total croît avec la durée", () => {
    const totaux = [30000, 60000, 90000, 180000, 222600].map((dureeMs) =>
      somme(cibleCoupesParTranche(dureeMs, "dynamique")),
    );
    for (let index = 1; index < totaux.length; index += 1) {
      expect(totaux[index]).toBeGreaterThan(totaux[index - 1]);
    }
  });

  it("première tranche la plus dense, dernière tranche jamais plus dense que la première", () => {
    for (const dureeMs of DUREES_MS) {
      for (const niveau of ["sobre", "standard", "dynamique"] as const) {
        const tranches = cibleCoupesParTranche(dureeMs, niveau);
        expect(tranches[0]).toBe(Math.max(...tranches));
        expect(tranches[tranches.length - 1]).toBeLessThanOrEqual(tranches[0]);
      }
    }
  });

  it("niveau aucun : toutes les tranches à 0, longueur inchangée", () => {
    for (const dureeMs of DUREES_MS) {
      const tranches = cibleCoupesParTranche(dureeMs, "aucun");
      expect(tranches).toHaveLength(Math.ceil(dureeMs / TRANCHE_MS));
      expect(tranches.every((coupes) => coupes === 0)).toBe(true);
    }
  });
});

describe("durées très courtes et très longue", () => {
  it("vidéo de 1 s et de 2 s : toute en accroche", () => {
    expect(densiteA(0, 1000, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(999, 1000, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(1000, 1000, "dynamique")).toBeCloseTo(45, 9);
    expect(cibleCoupesParTranche(1000, "dynamique")).toEqual([1]);
    expect(cibleCoupesParTranche(2000, "dynamique")).toEqual([2]);
  });

  it("vidéo de 300 s : accroche de 30 s, dernier tiers au plus calme", () => {
    const tranches = cibleCoupesParTranche(300000, "dynamique");
    expect(tranches).toHaveLength(10);
    expect(tranches[0]).toBe(20);
    expect(densiteA(0, 300000, "dynamique")).toBeCloseTo(40.5, 9);
    expect(densiteA(299999, 300000, "dynamique")).toBeCloseTo(24, 9);
  });
});

describe("sans baisse finale en dessous de 20 s", () => {
  it("5 s, 15 s et 19 s finissent à la densité du corps", () => {
    for (const dureeMs of [5000, 15000, 19000]) {
      const cible = CIBLES_COUPES_PAR_MINUTE.dynamique;
      expect(dureeMs).toBeLessThan(DUREE_SANS_BAISSE_FINALE_MS);
      expect(densiteA(dureeMs * 0.99, dureeMs, "dynamique")).toBeCloseTo(cible, 9);
      expect(densiteA(dureeMs, dureeMs, "dynamique")).toBeCloseTo(cible, 9);
      expect(densiteA(dureeMs, dureeMs, "dynamique")).toBe(densiteA(instantCorps(dureeMs), dureeMs, "dynamique"));
    }
  });

  it("la baisse finale apparaît à partir de 20 s", () => {
    expect(densiteA(19999, 20000, "dynamique")).toBeCloseTo(27, 9);
    expect(densiteA(18999, 19000, "dynamique")).toBeCloseTo(30, 9);
    expect(densiteA(20000, 20000, "dynamique")).toBeCloseTo(27, 9);
  });
});

describe("cadre 9:16 et 16:9", () => {
  it("la courbe est indépendante du cadre : mêmes valeurs en 1080×1920 et 1920×1080", () => {
    const reference = cibleCoupesParTranche(222600, "dynamique");
    for (const ratio of RATIOS) {
      expect(ratio === "9:16" || ratio === "16:9").toBe(true);
      expect(cibleCoupesParTranche(222600, "dynamique")).toEqual(reference);
      expect(cibleCoupesParTranche(2000, "dynamique")).toEqual([2]);
      expect(densiteA(0, 222600, "dynamique")).toBeCloseTo(40.5, 9);
      expect(densiteA(0, 30000, "dynamique")).toBeCloseTo(45, 9);
    }
  });
});

describe("totalité", () => {
  it("durée ≤ 0, NaN ou infinie : aucune tranche, densité nulle", () => {
    for (const dureeMs of [0, -1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(cibleCoupesParTranche(dureeMs, "dynamique")).toEqual([]);
      expect(cibleCoupesParTranche(dureeMs, "aucun")).toEqual([]);
      expect(densiteA(0, dureeMs, "dynamique")).toBe(0);
    }
    expect(cibleCoupesParTranche(Number.NaN, "dynamique", Number.NaN)).toEqual([]);
  });

  it("instant hors de la vidéo : densité nulle, bornes incluses", () => {
    expect(densiteA(-1, 30000, "dynamique")).toBe(0);
    expect(densiteA(30001, 30000, "dynamique")).toBe(0);
    expect(densiteA(Number.NaN, 30000, "dynamique")).toBe(0);
    expect(densiteA(Number.POSITIVE_INFINITY, 30000, "dynamique")).toBe(0);
    expect(densiteA(0, 30000, "dynamique")).toBeCloseTo(45, 9);
    expect(densiteA(30000, 30000, "dynamique")).toBeCloseTo(27, 9);
  });

  it("niveau inconnu ou absent : « standard » (18), jamais une clé héritée", () => {
    expect(cibleCoupesParMinute("bidon")).toBe(18);
    expect(cibleCoupesParMinute(undefined)).toBe(18);
    expect(cibleCoupesParMinute(null)).toBe(18);
    expect(cibleCoupesParMinute(30)).toBe(18);
    expect(cibleCoupesParMinute("toString")).toBe(18);
    expect(cibleCoupesParMinute("__proto__")).toBe(18);
    expect(densiteA(0, 30000, NIVEAU_BIDON)).toBeCloseTo(27, 9);
    expect(cibleCoupesParTranche(30000, NIVEAU_BIDON)).toEqual(cibleCoupesParTranche(30000, "standard"));
  });

  it("trancheMs invalide : retour à la tranche de 30 s", () => {
    const reference = cibleCoupesParTranche(222600, "dynamique");
    for (const trancheMs of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(cibleCoupesParTranche(222600, "dynamique", trancheMs)).toEqual(reference);
    }
  });

  it("jamais d'exception, même sur des entrées absurdes", () => {
    expect(() => densiteA(Number.NaN, Number.NaN, NIVEAU_BIDON)).not.toThrow();
    expect(() => densiteA(undefined as unknown as number, 30000, "standard")).not.toThrow();
    expect(() => cibleCoupesParTranche(undefined as unknown as number, "standard")).not.toThrow();
    expect(cibleCoupesParTranche(undefined as unknown as number, "standard")).toEqual([]);
    expect(cibleCoupesParTranche(222600, "dynamique", undefined as unknown as number)).toHaveLength(8);
    expect(densiteA(0, 30000, undefined as unknown as NiveauEffectif)).toBeCloseTo(27, 9);
  });

  it("aucun hasard : deux appels identiques, et le tableau rendu n'est jamais partagé", () => {
    const premier = cibleCoupesParTranche(222600, "dynamique");
    const second = cibleCoupesParTranche(222600, "dynamique");
    expect(second).toEqual(premier);
    expect(second).not.toBe(premier);
    premier[0] = 999;
    expect(cibleCoupesParTranche(222600, "dynamique")[0]).toBe(20);
    expect(densiteA(12345, 222600, "dynamique")).toBe(densiteA(12345, 222600, "dynamique"));
  });
});
