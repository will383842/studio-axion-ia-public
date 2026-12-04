/**
 * Fiche 06 du plan des effets V4 — mesure du rythme par niveau (réserves seulement).
 * Tests directs, aucun double, aucun appel réel : la brique est pure.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  NIVEAUX_MESURE,
  NIVEAU_MESURE_PAR_DEFAUT,
  TOLERANCES_NIVEAU,
  TRANCHE_MS,
  mesurerRythmeNiveau,
} from "@/briques/composition/rythme-mesure-niveaux";

const SOURCE = join(__dirname, "../../../src/briques/composition/rythme-mesure-niveaux.ts");

/** La vidéo de référence : 114 coupes sur 222,6 s, réparties comme les tranches de 30 s l'indiquent. */
const TRANCHE_REFERENCE = [21, 16, 15, 17, 15, 12, 13, 5];
const DUREE_REFERENCE_MS = 222600;

const serieReference = (): number[] => {
  const coupes: number[] = [];
  TRANCHE_REFERENCE.forEach((nombre, tranche) => {
    const debut = tranche * TRANCHE_MS;
    const fin = Math.min(debut + TRANCHE_MS, DUREE_REFERENCE_MS);
    for (let k = 0; k < nombre; k++) coupes.push(debut + Math.round(((k + 0.5) * (fin - debut)) / nombre));
  });
  return coupes;
};

/** Une suite de durées de plans devient une liste de coupes (les bornes internes) et une durée. */
const plansEnCoupes = (plansMs: number[]): { coupes: number[]; dureeMs: number } => {
  const bornes = [0];
  for (const plan of plansMs) bornes.push(bornes[bornes.length - 1] + plan);
  return { coupes: bornes.slice(1, -1), dureeMs: bornes[bornes.length - 1] };
};

const plansReguliers = (dureePlanMs: number, nombre: number) =>
  plansEnCoupes(Array.from({ length: nombre }, () => dureePlanMs));

describe("tolérances par niveau (fiche 06)", () => {
  it("les trois niveaux et leurs bornes, incluses", () => {
    expect(NIVEAUX_MESURE).toEqual(["sobre", "standard", "dynamique"]);
    expect(NIVEAU_MESURE_PAR_DEFAUT).toBe("standard");
    expect(TRANCHE_MS).toBe(30000);
    expect(TOLERANCES_NIVEAU.dynamique).toEqual({
      coupesParMinuteMin: 24,
      coupesParMinuteMax: 36,
      planMedianSMin: 1.6,
      planMedianSMax: 2.4,
    });
    expect(TOLERANCES_NIVEAU.standard).toEqual({
      coupesParMinuteMin: 14,
      coupesParMinuteMax: 22,
      planMedianSMin: 2.5,
      planMedianSMax: 3.5,
    });
    expect(TOLERANCES_NIVEAU.sobre).toEqual({
      coupesParMinuteMin: 8,
      coupesParMinuteMax: 12,
      planMedianSMin: 4,
      planMedianSMax: 6,
    });
  });
});

describe("série de référence (114 coupes sur 222,6 s)", () => {
  const coupes = serieReference();

  it("la série de référence est bien celle de la fiche", () => {
    expect(coupes).toHaveLength(114);
    expect(coupes.every((c) => c >= 0 && c <= DUREE_REFERENCE_MS)).toBe(true);
  });

  it("dynamique : 30,7 coupes/min, plans 0,7 / 2 / 2,5 s, aucune réserve", () => {
    const m = mesurerRythmeNiveau(coupes, DUREE_REFERENCE_MS, "dynamique");
    expect(m.coupesParMinute).toBe(30.7);
    expect(m.planMedianS).toBe(2);
    expect(m.planMinS).toBe(0.7);
    expect(m.planMaxS).toBe(2.5);
    expect(m.parTranche30s).toEqual(TRANCHE_REFERENCE);
    expect(m.reserves).toEqual([]);
  });

  it("sobre : réserve, jamais une erreur, et les nombres sont écrits à la française", () => {
    const m = mesurerRythmeNiveau(coupes, DUREE_REFERENCE_MS, "sobre");
    expect(m.coupesParMinute).toBe(30.7);
    expect(m.planMedianS).toBe(2);
    expect(m.reserves.length).toBeGreaterThan(0);
    expect(m.reserves.every((r) => r.startsWith("À vérifier : "))).toBe(true);
    expect(m.reserves.some((r) => r.includes("30,7 coupes/min") && r.includes("sobre"))).toBe(true);
    expect(m.reserves.some((r) => r.includes("plan médian de 2 s") && r.includes("sobre"))).toBe(true);
  });

  it("standard : les deux réserves portent le niveau demandé", () => {
    const m = mesurerRythmeNiveau(coupes, DUREE_REFERENCE_MS, "standard");
    expect(m.reserves).toHaveLength(2);
    expect(m.reserves.every((r) => r.includes("standard"))).toBe(true);
  });
});

describe("séries conformes : aucune réserve", () => {
  it.each<[string, number, number]>([
    ["sobre", 5000, 60],
    ["standard", 3000, 100],
    ["dynamique", 2000, 150],
  ])("%s : plans réguliers de %i ms sur 300 s", (niveau, dureePlanMs, nombre) => {
    const { coupes, dureeMs } = plansReguliers(dureePlanMs, nombre);
    const m = mesurerRythmeNiveau(coupes, dureeMs, niveau);
    expect(dureeMs).toBe(300000);
    expect(m.planMedianS).toBe(dureePlanMs / 1000);
    expect(m.planMinS).toBe(dureePlanMs / 1000);
    expect(m.planMaxS).toBe(dureePlanMs / 1000);
    expect(m.reserves).toEqual([]);
  });

  it("les bornes des tolérances sont incluses", () => {
    const bas = plansEnCoupes([...Array.from({ length: 23 }, () => 2000), 7000, 7000]);
    const mesureBas = mesurerRythmeNiveau(bas.coupes, bas.dureeMs, "dynamique");
    expect(mesureBas.coupesParMinute).toBe(24);
    expect(mesureBas.planMedianS).toBe(2);
    expect(mesureBas.reserves).toEqual([]);
    const haut = plansEnCoupes([...Array.from({ length: 36 }, () => 1600), 2400]);
    const mesureHaut = mesurerRythmeNiveau(haut.coupes, haut.dureeMs, "dynamique");
    expect(mesureHaut.coupesParMinute).toBe(36);
    expect(mesureHaut.planMedianS).toBe(1.6);
    expect(mesureHaut.reserves).toEqual([]);
  });

  it("un cran au-delà de la borne du haut déclenche la réserve", () => {
    // 24 coupes en 1 min : le rythme tient, mais le plan médian de 2,5 s dépasse les 2,4 s du dynamique.
    const { coupes, dureeMs } = plansEnCoupes([...Array.from({ length: 23 }, () => 2500), 1250, 1250]);
    const m = mesurerRythmeNiveau(coupes, dureeMs, "dynamique");
    expect(dureeMs).toBe(60000);
    expect(m.coupesParMinute).toBe(24);
    expect(m.planMedianS).toBe(2.5);
    expect(m.reserves).toHaveLength(1);
    expect(m.reserves[0]).toContain("plan médian de 2,5 s");
  });
});

describe("durées courte et longue", () => {
  it("durée courte (1,5 s) : la mesure reste finie et la tranche unique compte les coupes", () => {
    const m = mesurerRythmeNiveau([500, 1000], 1500, "dynamique");
    expect(m.coupesParMinute).toBe(80);
    expect(m.planMedianS).toBe(0.5);
    expect(m.planMinS).toBe(0.5);
    expect(m.planMaxS).toBe(0.5);
    expect(m.parTranche30s).toEqual([2]);
    expect(m.reserves).toHaveLength(2);
    for (const v of [m.coupesParMinute, m.planMedianS, m.planMinS, m.planMaxS]) expect(Number.isFinite(v)).toBe(true);
  });

  it("durée courte (2 s) : le rythme peut tenir sans que la médiane tienne", () => {
    const m = mesurerRythmeNiveau([1000], 2000, "dynamique");
    expect(m.coupesParMinute).toBe(30);
    expect(m.planMedianS).toBe(1);
    expect(m.parTranche30s).toEqual([1]);
    expect(m.reserves).toHaveLength(1);
    expect(m.reserves[0]).toContain("plan médian de 1 s");
  });

  it("durée longue (30 min) : tranches complètes, aucune coupe perdue", () => {
    const { coupes, dureeMs } = plansReguliers(2000, 900);
    const m = mesurerRythmeNiveau(coupes, dureeMs, "dynamique");
    expect(dureeMs).toBe(1800000);
    expect(coupes).toHaveLength(899);
    expect(m.parTranche30s).toHaveLength(60);
    expect(m.parTranche30s.reduce((a, b) => a + b, 0)).toBe(899);
    expect(m.parTranche30s.every((n) => n > 0)).toBe(true);
    expect(m.reserves).toEqual([]);
  });
});

describe("entrées dégradées : mesure à 0 et réserve, jamais d'exception", () => {
  it.each<[string, number[], number]>([
    ["coupes vides", [], 60000],
    ["durée nulle", [1000, 2000], 0],
    ["durée illisible", [1000], Number.NaN],
    ["durée négative", [1000], -5000],
  ])("%s", (_nom, coupes, dureeMs) => {
    const m = mesurerRythmeNiveau(coupes, dureeMs, "dynamique");
    expect(m.coupesParMinute).toBe(0);
    expect(m.planMedianS).toBe(0);
    expect(m.planMinS).toBe(0);
    expect(m.planMaxS).toBe(0);
    expect(m.parTranche30s).toEqual([]);
    expect(m.reserves.length).toBeGreaterThan(0);
    expect(m.reserves.every((r) => r.startsWith("À vérifier : "))).toBe(true);
  });

  it("coupes illisibles ou hors durée : ignorées et signalées", () => {
    const m = mesurerRythmeNiveau([1000, Number.NaN, Number.POSITIVE_INFINITY, -2000, 5000, 20000], 10000, "standard");
    expect(m.coupesParMinute).toBe(12);
    expect(m.planMedianS).toBe(4);
    expect(m.planMinS).toBe(1);
    expect(m.planMaxS).toBe(5);
    expect(m.parTranche30s).toEqual([2]);
    expect(m.reserves.some((r) => r.includes("4 coupe(s) illisible(s) ou hors durée ignorée(s)"))).toBe(true);
    expect(m.reserves.some((r) => r.includes("12 coupes/min"))).toBe(true);
  });

  it("des coupes toutes illisibles retombent sur la mesure à 0", () => {
    const m = mesurerRythmeNiveau([Number.NaN, Number.NEGATIVE_INFINITY], 60000, "sobre");
    expect(m.coupesParMinute).toBe(0);
    expect(m.parTranche30s).toEqual([]);
    expect(m.reserves.some((r) => r.includes("aucune coupe mesurable"))).toBe(true);
    expect(m.reserves.some((r) => r.includes("2 coupe(s) illisible(s)"))).toBe(true);
  });

  it("une entrée qui n'est pas un tableau ne lève pas", () => {
    const m = mesurerRythmeNiveau(null as unknown as number[], 60000, "sobre");
    expect(m.coupesParMinute).toBe(0);
    expect(m.reserves.length).toBeGreaterThan(0);
  });
});

describe("robustesse et pureté", () => {
  it("doublons comptés une fois, ordre indifférent", () => {
    const avecDoublons = mesurerRythmeNiveau([2000, 1000, 1000, 3000, 2000], 6000, "dynamique");
    const propre = mesurerRythmeNiveau([1000, 2000, 3000], 6000, "dynamique");
    expect(avecDoublons).toEqual(propre);
    expect(avecDoublons.parTranche30s).toEqual([3]);
  });

  it("une coupe posée sur la fin ne crée pas de plan négatif", () => {
    const m = mesurerRythmeNiveau([1000, 2000, 3000], 3000, "dynamique");
    expect(m.planMinS).toBe(0);
    expect(m.planMaxS).toBe(1);
    expect(m.planMedianS).toBe(1);
    expect(m.reserves.every((r) => r.startsWith("À vérifier : "))).toBe(true);
  });

  it("niveau inconnu : mesure faite en standard et réserve", () => {
    const coupes = serieReference();
    const inconnu = mesurerRythmeNiveau(coupes, DUREE_REFERENCE_MS, "tres-dynamique");
    const standard = mesurerRythmeNiveau(coupes, DUREE_REFERENCE_MS, "standard");
    expect(inconnu.coupesParMinute).toBe(standard.coupesParMinute);
    expect(inconnu.reserves).toEqual([
      "À vérifier : niveau « tres-dynamique » inconnu, mesure faite en standard",
      ...standard.reserves,
    ]);
  });

  it("la comparaison porte sur la valeur affichée : une médiane de 2,425 s s'affiche 2,4 s", () => {
    // 6 plans : les deux du milieu valent 2,4 s et 2,45 s, leur moyenne vaut 2,425 s, affichée 2,4 s.
    const { coupes, dureeMs } = plansEnCoupes([2000, 2000, 2400, 2450, 5000, 46150]);
    const m = mesurerRythmeNiveau(coupes, dureeMs, "dynamique");
    expect(dureeMs).toBe(60000);
    expect(m.planMedianS).toBe(2.4);
    expect(m.reserves).toHaveLength(1);
    expect(m.reserves[0]).toContain("coupes/min");
  });

  it("ne modifie pas son entrée", () => {
    const coupes = [3000, 1000, 2000];
    const avant = structuredClone(coupes);
    mesurerRythmeNiveau(coupes, 6000, "dynamique");
    expect(coupes).toEqual(avant);
  });

  it("garde statique : module pur, sans service, sans horloge, sans hasard", () => {
    const source = readFileSync(SOURCE, "utf8");
    expect(source).not.toMatch(/@\/services|node:fs|Math\.random|Date|performance\.now|fetch\(|process\.env/);
    expect(source).toMatch(/export function mesurerRythmeNiveau\(/);
  });
});
