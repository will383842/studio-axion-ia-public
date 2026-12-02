/**
 * RYTHME-REFERENCE-v1 — chef d'orchestre du rythme (module pur). Tests directs : durées 3 s à 180 s, vertical et
 * horizontal, densité, accroche, forces 3, calage sur les mots, entrées invalides, déterminisme.
 */
import { describe, expect, it } from "vitest";
import { NIVEAUX, planifierRythme, type FormatRythme, type NiveauRythme, type SortieRythme } from "../../src/briques/rythme-video";

const DUREES = [2000, 3000, 20000, 60000, 180000, 300000] as const;
const FORMATS: readonly FormatRythme[] = ["vertical", "horizontal"];
const NIVEAUX_TEST: readonly NiveauRythme[] = ["sobre", "standard", "dynamique"];

const mediane = (valeurs: readonly number[]): number => {
  const triees = [...valeurs].sort((a, b) => a - b);
  const milieu = Math.floor(triees.length / 2);
  return triees.length % 2 === 1 ? triees[milieu]! : (triees[milieu - 1]! + triees[milieu]!) / 2;
};

const densiteParMinute = (sortie: SortieRythme, dureeMs: number): number =>
  sortie.evenements.length / (dureeMs / 60000);

const planifier = (
  dureeMs: number,
  format: FormatRythme,
  niveau: NiveauRythme,
  extra: { generateur?: string; motsMs?: number[] } = {},
): SortieRythme =>
  planifierRythme({ dureeMs, format, generateur: extra.generateur ?? "facecam", niveau, motsMs: extra.motsMs });

describe("planifierRythme — toutes durées et tous formats", () => {
  for (const dureeMs of DUREES) {
    for (const format of FORMATS) {
      for (const niveau of NIVEAUX_TEST) {
        it(`${dureeMs} ms, ${format}, ${niveau} : plans contigus, événements bornés, forces 3 disjointes`, () => {
          const sortie = planifier(dureeMs, format, niveau);
          const reglage = NIVEAUX[niveau];

          expect(sortie.niveau).toBe(niveau);
          expect(sortie.plans.length).toBeGreaterThan(0);
          expect(sortie.plans[0]!.debutMs).toBe(0);
          expect(sortie.plans.at(-1)!.finMs).toBe(dureeMs);

          const dureesPlans: number[] = [];
          for (let i = 0; i < sortie.plans.length; i++) {
            const plan = sortie.plans[i]!;
            expect(plan.finMs).toBeGreaterThan(plan.debutMs);
            expect(plan.finMs - plan.debutMs).toBeLessThanOrEqual(reglage.planMaxMs);
            if (i > 0) expect(plan.debutMs).toBe(sortie.plans[i - 1]!.finMs);
            dureesPlans.push(plan.finMs - plan.debutMs);
          }
          for (let i = 1; i < dureesPlans.length; i++) {
            expect(dureesPlans[i], `plans ${i - 1} et ${i}`).not.toBe(dureesPlans[i - 1]);
          }

          const instants = sortie.evenements.map((e) => e.tMs);
          expect([...instants].sort((a, b) => a - b)).toEqual(instants);
          for (const evenement of sortie.evenements) {
            expect(evenement.tMs).toBeGreaterThanOrEqual(0);
            expect(evenement.tMs).toBeLessThanOrEqual(dureeMs - 400);
            expect(evenement.dureeMs).toBeGreaterThan(0);
            expect(evenement.tMs + evenement.dureeMs).toBeLessThanOrEqual(dureeMs);
            if (format === "vertical" && evenement.type === "carte-plein-ecran") {
              expect(evenement.dureeMs).toBeLessThanOrEqual(2000);
            }
          }

          const forces3 = sortie.evenements.filter((e) => e.force === 3);
          for (let i = 1; i < forces3.length; i++) {
            const precedent = forces3[i - 1]!;
            const courant = forces3[i]!;
            expect(courant.tMs - precedent.tMs).toBeGreaterThanOrEqual(6000);
            expect(precedent.tMs + precedent.dureeMs).toBeLessThanOrEqual(courant.tMs);
          }
        });
      }
    }
  }

  it("20 s, 60 s et 180 s : durée de plan médiane proche de la cible (±25 %)", () => {
    for (const dureeMs of [20000, 60000, 180000]) {
      for (const niveau of NIVEAUX_TEST) {
        const sortie = planifier(dureeMs, "horizontal", niveau);
        const cible = NIVEAUX[niveau].dureePlanMedianeMs;
        const medianePlans = mediane(sortie.plans.map((p) => p.finMs - p.debutMs));
        expect(medianePlans, `${dureeMs} ms · ${niveau}`).toBeGreaterThanOrEqual(cible * 0.75);
        expect(medianePlans, `${dureeMs} ms · ${niveau}`).toBeLessThanOrEqual(cible * 1.25);
      }
    }
  });
});

describe("densité et accroche", () => {
  it("dynamique : densité par minute proche de 31 (±25 %) sur 60 s et 180 s, dans les deux formats", () => {
    for (const dureeMs of [60000, 180000]) {
      for (const format of FORMATS) {
        const sortie = planifier(dureeMs, format, "dynamique");
        const densite = densiteParMinute(sortie, dureeMs);
        expect(densite).toBeGreaterThanOrEqual(NIVEAUX.dynamique.evenementsParMinute * 0.75);
        expect(densite).toBeLessThanOrEqual(NIVEAUX.dynamique.evenementsParMinute * 1.25);
      }
    }
  });

  it("l'accroche (15 premiers %) est plus dense que le reste, à tous les niveaux", () => {
    for (const dureeMs of [20000, 60000, 180000]) {
      for (const niveau of NIVEAUX_TEST) {
        const sortie = planifier(dureeMs, "vertical", niveau);
        const limite = dureeMs * 0.15;
        const debut = sortie.evenements.filter((e) => e.tMs < limite).length;
        const fin = sortie.evenements.length - debut;
        expect(debut, `${dureeMs} ms · ${niveau}`).toBeGreaterThan(0);
        expect(fin, `${dureeMs} ms · ${niveau}`).toBeGreaterThan(0);
        expect(debut / limite).toBeGreaterThan(fin / (dureeMs - limite));
      }
    }
  });

  it("la part effective dans les 15 premiers % vaut la part cible du niveau", () => {
    for (const dureeMs of [60000, 180000]) {
      for (const niveau of NIVEAUX_TEST) {
        const sortie = planifier(dureeMs, "horizontal", niveau);
        const limite = dureeMs * 0.15;
        const debut = sortie.evenements.filter((e) => e.tMs < limite).length;
        const attendu = Math.ceil(
          sortie.evenements.length * NIVEAUX[niveau].partEvenementsPremiers15Pourcent,
        );
        expect(debut, `${dureeMs} ms · ${niveau}`).toBe(attendu);
      }
    }
  });
});

describe("format", () => {
  it("vertical : plus de zooms d'impact ; horizontal : plus de cartes plein écran", () => {
    for (const [dureeMs, niveau] of [[60000, "dynamique"], [180000, "standard"]] as const) {
      const vertical = planifier(dureeMs, "vertical", niveau);
      const horizontal = planifier(dureeMs, "horizontal", niveau);
      const compter = (sortie: SortieRythme, type: string) =>
        sortie.evenements.filter((e) => e.type === type).length;
      expect(compter(vertical, "zoom-impact")).toBeGreaterThan(compter(horizontal, "zoom-impact"));
      expect(compter(horizontal, "carte-plein-ecran")).toBeGreaterThan(compter(vertical, "carte-plein-ecran"));
    }
  });

  it("vidéo très courte (2 s et 3 s) : les gardes de format restent vraies", () => {
    for (const dureeMs of [2000, 3000]) {
      const vertical = planifier(dureeMs, "vertical", "dynamique");
      const horizontal = planifier(dureeMs, "horizontal", "dynamique");
      const compter = (sortie: SortieRythme, type: string) =>
        sortie.evenements.filter((e) => e.type === type).length;
      expect(compter(vertical, "zoom-impact"), `${dureeMs} ms · zoom`).toBeGreaterThan(
        compter(horizontal, "zoom-impact"),
      );
      expect(compter(horizontal, "carte-plein-ecran"), `${dureeMs} ms · carte`).toBeGreaterThan(
        compter(vertical, "carte-plein-ecran"),
      );
    }
  });
});

describe("vidéo courte en dynamique (3 à 10 s)", () => {
  it("au moins un événement toutes les 2,5 s, aucun dans les 400 dernières ms", () => {
    for (const dureeMs of [3000, 5000, 10000]) {
      const sortie = planifier(dureeMs, "vertical", "dynamique");
      const instants = sortie.evenements.map((e) => e.tMs);
      expect(instants.length).toBeGreaterThan(0);
      expect(instants[0]).toBeLessThanOrEqual(2500);
      for (let i = 1; i < instants.length; i++) {
        expect(instants[i]! - instants[i - 1]!).toBeLessThanOrEqual(2500);
      }
      for (const instant of instants) expect(instant).toBeLessThanOrEqual(dureeMs - 400);
      // La fin de vidéo n'est pas laissée sans événement : chaque intervalle entre l'événement et la fin (ou le
      // début) reste sous 2,5 s, donc aucune fenêtre glissante de 2,5 s n'est vide.
      const bornes = [0, ...instants, dureeMs];
      for (let i = 1; i < bornes.length; i++) {
        expect(bornes[i]! - bornes[i - 1]!, `${dureeMs} ms · intervalle ${i}`).toBeLessThanOrEqual(2500);
      }
      expect(dureeMs - instants[instants.length - 1]!).toBeLessThanOrEqual(2500);
    }
  });
});

describe("calage sur les mots", () => {
  it("chaque événement tombe sur un instant de mot (écart nul) et les autres règles tiennent", () => {
    const dureeMs = 20000;
    const mots = Array.from({ length: Math.floor(dureeMs / 280) }, (_, i) => i * 280);
    const ensemble = new Set(mots);
    const sortie = planifier(dureeMs, "vertical", "dynamique", { motsMs: mots });

    expect(sortie.evenements.length).toBeGreaterThan(0);
    for (const evenement of sortie.evenements) {
      expect(ensemble.has(evenement.tMs)).toBe(true);
      const ecart = Math.min(...mots.map((mot) => Math.abs(mot - evenement.tMs)));
      expect(ecart).toBeLessThanOrEqual(250);
    }
    const forces3 = sortie.evenements.filter((e) => e.force === 3);
    for (let i = 1; i < forces3.length; i++) {
      expect(forces3[i]!.tMs - forces3[i - 1]!.tMs).toBeGreaterThanOrEqual(6000);
    }
  });

  it("des mots trop espacés écartent les événements sans mot proche, sans lever", () => {
    const sortie = planifier(20000, "vertical", "dynamique", { motsMs: [0, 15000] });
    expect(sortie.evenements.length).toBeLessThanOrEqual(2);
    expect(sortie.reserves.some((r) => r.includes("À vérifier"))).toBe(true);
  });

  it("un mot à 300 ms de la cible (au-delà des 250 ms admis) ne retient pas l'événement", () => {
    const dureeMs = 20000;
    const sansMots = planifier(dureeMs, "vertical", "dynamique");
    expect(sansMots.evenements.length).toBeGreaterThan(0);
    // Chaque mot est décalé de 300 ms de sa cible : aucun n'entre dans la tolérance de 250 ms.
    const decales = sansMots.evenements.map((e) => e.tMs + 300).filter((m) => m <= dureeMs - 400);
    expect(decales.length).toBe(sansMots.evenements.length);
    const sortie = planifier(dureeMs, "vertical", "dynamique", { motsMs: decales });
    expect(sortie.evenements).toEqual([]);
    expect(sortie.reserves.some((r) => r.includes("À vérifier"))).toBe(true);
  });

  it("motsMs vide se comporte exactement comme l'absence de mots", () => {
    expect(planifier(20000, "vertical", "dynamique", { motsMs: [] })).toEqual(
      planifier(20000, "vertical", "dynamique"),
    );
  });

  it("motsMs invalides (NaN, négatifs, hors durée, non triés) filtrés sans exception", () => {
    const valides = Array.from({ length: 70 }, (_, i) => i * 280); // 0..19320, issus d'une grille valide
    const motsMs = [Number.NaN, -500, 30000, Number.POSITIVE_INFINITY, ...valides.slice().reverse()];
    const sortie = planifier(20000, "vertical", "dynamique", { motsMs });
    const ensemble = new Set(valides);
    expect(sortie.evenements.length).toBeGreaterThan(0);
    for (const evenement of sortie.evenements) {
      expect(Number.isFinite(evenement.tMs)).toBe(true);
      expect(evenement.tMs).toBeGreaterThanOrEqual(0);
      expect(evenement.tMs).toBeLessThanOrEqual(20000);
      expect(ensemble.has(evenement.tMs)).toBe(true);
    }
  });
});

describe("entrées invalides et déterminisme", () => {
  it("durée <= 0, NaN ou infinie : plan vide et réserve « À vérifier », jamais d'exception", () => {
    for (const dureeMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const sortie = planifierRythme({ dureeMs, format: "vertical", generateur: "facecam" });
      expect(sortie.evenements).toEqual([]);
      expect(sortie.plans).toEqual([]);
      expect(sortie.reserves.some((r) => r.includes("À vérifier"))).toBe(true);
    }
    expect(() => planifierRythme(undefined as never)).not.toThrow();
  });

  it("un générateur hérité d'Object.prototype retombe sur standard, sans lever", () => {
    for (const generateur of ["toString", "__proto__", "constructor", "hasOwnProperty"]) {
      const sortie = planifierRythme({ dureeMs: 60000, format: "vertical", generateur });
      expect(sortie.niveau, generateur).toBe("standard");
      expect(sortie.evenements.length, generateur).toBeGreaterThan(0);
      expect(sortie.plans.length, generateur).toBeGreaterThan(0);
    }
  });

  it("au-delà de 5 min : aucun plan, réserve « À vérifier », jamais d'exception", () => {
    const sortie = planifierRythme({ dureeMs: 300001, format: "vertical", generateur: "facecam" });
    expect(sortie.evenements).toEqual([]);
    expect(sortie.plans).toEqual([]);
    expect(sortie.reserves.some((r) => r.includes("À vérifier"))).toBe(true);
  });

  it("deux appels identiques rendent exactement le même résultat", () => {
    const entree = {
      dureeMs: 60000,
      format: "horizontal" as const,
      generateur: "facecam-animee",
      motsMs: Array.from({ length: 200 }, (_, i) => i * 300),
    };
    expect(planifierRythme(entree)).toEqual(planifierRythme(entree));
  });

  it("le niveau explicite prime, sinon le profil du générateur s'applique", () => {
    expect(planifierRythme({ dureeMs: 60000, format: "vertical", generateur: "avocat" }).niveau).toBe("sobre");
    expect(planifierRythme({ dureeMs: 60000, format: "vertical", generateur: "avocat", niveau: "dynamique" }).niveau).toBe("dynamique");
    expect(planifierRythme({ dureeMs: 60000, format: "vertical", generateur: "inconnu" }).niveau).toBe("standard");
  });
});
