/**
 * Fiche 13 (plan des effets V4, #4) — zoom d'impact et mouvements continus calés sur le rythme.
 * Pièces NEUVES, non branchées : `zooms-impact.ts` et `mouvements-continus.ts`.
 */
import { describe, expect, it } from "vitest";
import type { MotHorodate } from "@/domaine/types";
import { appliquerZooms, realiser, ZOOM_MIN_SEC, ZOOM_TAILLE, type PlanCamera, type Raccord, type TaillePlan } from "@/briques/realisation";
import { GRAMMAIRE_MONTAGE, verifierGrammaire } from "@/briques/realisation/grammaire";
import {
  DENSITE_MOUVEMENT_SEC,
  MOUVEMENT_SEC,
  MOUVEMENTS_CONTINUS_ACTIF,
  PLAN_MIN_MOUVEMENT_SEC,
  mouvementsContinus,
} from "../../../src/briques/realisation/mouvements-continus";
import {
  DENSITE_IMPACT_SEC,
  PLAN_LARGE_MIN_SEC,
  ZOOMS_IMPACT_ACTIF,
  zoomsImpact,
  type NiveauCamera,
} from "../../../src/briques/realisation/zooms-impact";

const SOURCE = { largeur: 3840, hauteur: 2160 };
/** 1080×1920 (9:16) et 1920×1080 (16:9), comme tous les effets du plan. */
const RATIOS = [9 / 16, 16 / 9];
const NIVEAUX: NiveauCamera[] = ["aucun", "sobre", "standard", "dynamique"];
/** Durée courte et durée longue de la fiche. */
const DUREES = [5, 180];

/** Parole régulière (2,6 mots/s) ; un mot sur 7 est long (mot important). */
function parole(debut: number, fin: number): MotHorodate[] {
  const mots: MotHorodate[] = [];
  for (let t = debut, i = 0; t + 0.3 < fin; t += 0.385, i++) mots.push({ mot: i % 7 === 3 ? "transformation" : "et", debutSec: +t.toFixed(3), finSec: +(t + 0.3).toFixed(3) });
  return mots;
}

/** Mots forts espacés de 4 s (0,4 s chacun) : de quoi remplir la vidéo de 180 s. */
function motsForts(dureeSec: number): { debutSec: number; finSec: number }[] {
  const forts: { debutSec: number; finSec: number }[] = [];
  for (let t = 0.5; t + 0.4 < dureeSec; t += 4) forts.push({ debutSec: +t.toFixed(3), finSec: +(t + 0.4).toFixed(3) });
  return forts;
}

/** Montage réel d'une prise gardée entière, au ratio demandé. */
function montage(dureeSec: number, ratio: number) {
  return realiser({ gardes: [{ debutSec: 0, finSec: dureeSec }], mots: parole(0.05, dureeSec - 0.05), source: SOURCE, ratioSortie: ratio });
}

/** Raccords d'un montage appliqué : punch-in à l'entrée d'un zoom, coupe franche partout ailleurs. */
const raccordsDe = (plans: PlanCamera[]): Raccord[] =>
  plans.slice(1).map((p) => ({ tSec: p.debutSec, type: p.ouverture === "punch-in" ? ("punch-in" as const) : ("franche" as const) }));

/** Plan minimal, pour les bornes que le montage réel ne produit pas. */
const plan = (debutSec: number, finSec: number, taille: TaillePlan): PlanCamera => ({
  debutSec,
  finSec,
  priseDebutSec: debutSec,
  priseFinSec: finSec,
  taille,
  cadre: { x: 0, y: 0, largeur: 1216, hauteur: 2160 },
  ouverture: "coupe",
  yeuxHauteur: 0.34,
});

describe("Fiche 13 · zooms d'impact (#4)", () => {
  it("éteint par défaut", () => {
    expect(ZOOMS_IMPACT_ACTIF).toBe(false);
    expect(MOUVEMENTS_CONTINUS_ACTIF).toBe(false);
  });

  it("bornes littérales de la fiche", () => {
    expect(ZOOM_TAILLE).toBe(115);
    expect(ZOOM_MIN_SEC).toBe(2);
    expect(DENSITE_IMPACT_SEC).toEqual({ aucun: null, sobre: 30, standard: 15, dynamique: 8 });
    expect(DENSITE_MOUVEMENT_SEC).toEqual({ aucun: null, sobre: null, standard: 8, dynamique: 4 });
    expect(PLAN_LARGE_MIN_SEC).toBe(1.5);
    expect(MOUVEMENT_SEC).toBe(1);
    expect(PLAN_MIN_MOUVEMENT_SEC).toBe(1.5);
    expect(GRAMMAIRE_MONTAGE.zoomLentPctParSecMax).toBe(3);
  });

  it("chaque niveau : durée ≥ 2 s, dans la vidéo, un plan large entre deux zooms, densité tenue (5 s et 180 s)", () => {
    for (const duree of DUREES) {
      const forts = motsForts(duree);
      for (const niveau of NIVEAUX) {
        const zooms = zoomsImpact(forts, niveau, duree);
        const ecart = DENSITE_IMPACT_SEC[niveau];
        if (ecart === null) {
          expect(zooms).toEqual([]);
          continue;
        }
        expect(zooms.length).toBeGreaterThan(0);
        expect(zooms.length).toBeLessThanOrEqual(Math.floor(duree / ecart) + 1);
        for (let i = 0; i < zooms.length; i++) {
          expect(zooms[i].debutSec).toBeGreaterThanOrEqual(0);
          expect(zooms[i].finSec).toBeLessThanOrEqual(duree + 1e-9);
          expect(zooms[i].finSec - zooms[i].debutSec).toBeGreaterThanOrEqual(ZOOM_MIN_SEC - 1e-9);
          if (i === 0) continue;
          // Jamais deux zooms de suite sans un plan large entre eux, et jamais plus dense que le niveau.
          expect(zooms[i].debutSec).toBeGreaterThanOrEqual(zooms[i - 1].finSec + PLAN_LARGE_MIN_SEC - 1e-9);
          expect(zooms[i].debutSec).toBeGreaterThanOrEqual(zooms[i - 1].debutSec + ecart - 1e-9);
        }
      }
    }
  });

  it("jamais deux zooms de suite sans un plan large entre eux : le cas d'un zoom long", () => {
    // Un zoom de 7 s (mot fort long) : le mot fort suivant à 8,2 s est trop près (1,2 s de plan large) → refusé,
    // alors même que la densité dynamique (8 s) l'autoriserait.
    expect(zoomsImpact([{ debutSec: 0, finSec: 7 }, { debutSec: 8.2, finSec: 8.6 }], "dynamique", 180)).toEqual([{ debutSec: 0, finSec: 7 }]);
    // 1,5 s pile de plan large : accepté.
    expect(zoomsImpact([{ debutSec: 0, finSec: 7 }, { debutSec: 8.5, finSec: 8.9 }], "dynamique", 180)).toEqual([
      { debutSec: 0, finSec: 7 },
      { debutSec: 8.5, finSec: 10.5 },
    ]);
  });

  it("la densité se voit sur une longue vidéo : dynamique > standard > sobre", () => {
    const forts = motsForts(180);
    const nombre = (niveau: NiveauCamera) => zoomsImpact(forts, niveau, 180).length;
    expect(nombre("dynamique")).toBeGreaterThan(nombre("standard"));
    expect(nombre("standard")).toBeGreaterThan(nombre("sobre"));
    expect(nombre("sobre")).toBeGreaterThan(0);
    expect(nombre("dynamique")).toBe(23); // 0,5 s puis tous les 8 s
    expect(nombre("standard")).toBe(12); // tous les 16 s (mots forts espacés de 4 s)
    expect(nombre("sobre")).toBe(6); // tous les 32 s
  });

  it("appliquerZooms : 115 % au plus dans les deux ratios, et un plan large (100 %) entre deux zooms", () => {
    for (const duree of DUREES) {
      for (const ratio of RATIOS) {
        const montageInitial = montage(duree, ratio);
        const zooms = zoomsImpact(motsForts(duree), "dynamique", montageInitial.dureeSec);
        expect(zooms.length).toBeGreaterThan(0);
        const plans = appliquerZooms(montageInitial.plans, zooms, SOURCE, ratio);
        expect(Math.max(...plans.map((p) => p.taille))).toBeLessThanOrEqual(ZOOM_TAILLE);
        const serres = plans.filter((p) => p.zoomDemande);
        expect(serres.length).toBe(zooms.length); // aucun zoom perdu ni fusionné à tort
        for (const p of serres) expect(p.taille).toBe(ZOOM_TAILLE);
        for (let k = 0; k < plans.length; k++) {
          if (!plans[k].zoomDemande || k + 1 >= plans.length) continue;
          expect(plans[k + 1].zoomDemande).toBeFalsy(); // jamais deux zooms de suite
          expect(plans[k + 1].taille).toBe(100); // le plan large qui les sépare
        }
        // Cadres au ratio de sortie, comme le reste de la brique : source 4K recadrée en 1080×1920 (9:16) ou 1920×1080 (16:9).
        for (const p of plans) expect(p.cadre.largeur / p.cadre.hauteur).toBeCloseTo(ratio, 2);
        const large = plans.find((p) => p.taille === 100);
        expect(large?.cadre.largeur).toBe(ratio < 1 ? 1216 : 3840);
        expect(large?.cadre.hauteur).toBe(2160);
      }
    }
  });

  it("total : « aucun », niveau inconnu (repli standard), vidéo trop courte, mots inutilisables", () => {
    expect(zoomsImpact(motsForts(180), "aucun", 180)).toEqual([]);
    expect(zoomsImpact(motsForts(180), "inconnu" as NiveauCamera, 180)).toEqual(zoomsImpact(motsForts(180), "standard", 180));
    expect(zoomsImpact(motsForts(180), "constructor" as NiveauCamera, 180)).toEqual(zoomsImpact(motsForts(180), "standard", 180));
    // Vidéo plus courte qu'un zoom : aucun zoom ; 2 s pile : un zoom de 2 s.
    expect(zoomsImpact(motsForts(5), "dynamique", ZOOM_MIN_SEC - 0.01)).toEqual([]);
    expect(zoomsImpact([{ debutSec: 0.2, finSec: 0.4 }], "dynamique", ZOOM_MIN_SEC)).toEqual([{ debutSec: 0, finSec: ZOOM_MIN_SEC }]);
    // Un mot fort près de la fin : le zoom recule pour tenir 2 s et couvre le mot.
    expect(zoomsImpact([{ debutSec: 4.5, finSec: 4.9 }], "dynamique", 5)).toEqual([{ debutSec: 3, finSec: 5 }]);
    // Mots absents, vides, non finis, inversés, hors vidéo : jamais d'exception, jamais de zoom hors bornes.
    expect(zoomsImpact([], "dynamique", 180)).toEqual([]);
    expect(zoomsImpact(undefined as unknown as [], "dynamique", 180)).toEqual([]);
    expect(zoomsImpact([{ debutSec: Number.NaN, finSec: 1 }], "dynamique", 180)).toEqual([]);
    expect(zoomsImpact([{ debutSec: 200, finSec: 201 }], "dynamique", 180)).toEqual([]);
    expect(zoomsImpact([{ debutSec: 0.4, finSec: 0.2 }], "dynamique", 180)).toEqual([{ debutSec: 0.4, finSec: 2.4 }]);
    expect(zoomsImpact(motsForts(180), "dynamique", Number.NaN)).toEqual([]);
  });

  it("déterministe et sans effet sur l'entrée", () => {
    const a = zoomsImpact(motsForts(180), "dynamique", 180);
    expect(zoomsImpact(motsForts(180), "dynamique", 180)).toEqual(a);
    const forts = motsForts(180);
    const copie = forts.map((m) => ({ ...m }));
    expect(zoomsImpact([...forts].reverse(), "dynamique", 180)).toEqual(a);
    expect(forts).toEqual(copie);
  });
});

describe("Fiche 13 · mouvements continus (#4)", () => {
  it("~1 s, +3 % au plus, jamais sur un plan serré ni sur un plan de moins de 1,5 s", () => {
    const plans = [plan(0, 1, 100), plan(1, 3, 115), plan(3, 6, 100), plan(6, 9, 100), plan(12, 15, 100), plan(16, 19, 100)];
    const mouvements = mouvementsContinus(plans, "dynamique");
    expect(mouvements.map((m) => m.debutSec)).toEqual([3, 12, 16]);
    for (const m of mouvements) {
      expect(m.finSec - m.debutSec).toBeCloseTo(MOUVEMENT_SEC, 9);
      expect(m.deTaillePct).toBe(100);
      expect(m.aTaillePct).toBe(103);
      expect(m.aTaillePct - m.deTaillePct).toBeLessThanOrEqual(GRAMMAIRE_MONTAGE.zoomLentPctParSecMax * (m.finSec - m.debutSec) + 1e-9);
      expect(m.aTaillePct).toBeLessThanOrEqual(ZOOM_TAILLE);
      // Le mouvement tient dans un seul plan : il ne traverse jamais une coupe.
      expect(plans.some((p) => p.debutSec <= m.debutSec + 1e-9 && p.finSec >= m.finSec - 1e-9)).toBe(true);
    }
    // Bornes : 1,5 s pile reçoit un mouvement, 1,49 s non ; un plan serré n'en reçoit jamais.
    expect(mouvementsContinus([plan(0, PLAN_MIN_MOUVEMENT_SEC, 100)], "dynamique")).toHaveLength(1);
    expect(mouvementsContinus([plan(0, PLAN_MIN_MOUVEMENT_SEC - 0.01, 100)], "dynamique")).toHaveLength(0);
    expect(mouvementsContinus([plan(0, 10, 115)], "dynamique")).toEqual([]);
    expect(mouvementsContinus([], "dynamique")).toEqual([]);
    expect(mouvementsContinus(undefined as unknown as PlanCamera[], "dynamique")).toEqual([]);
  });

  it("densité par niveau : dynamique 1 / 4 s, standard 1 / 8 s, sobre et « aucun » : rien", () => {
    const plans = [plan(0, 3, 100), plan(3, 6, 100), plan(6, 9, 100), plan(9, 12, 100), plan(12, 15, 100)];
    expect(mouvementsContinus(plans, "dynamique").map((m) => m.debutSec)).toEqual([0, 6, 12]);
    expect(mouvementsContinus(plans, "standard").map((m) => m.debutSec)).toEqual([0, 9]);
    expect(mouvementsContinus(plans, "sobre")).toEqual([]);
    expect(mouvementsContinus(plans, "aucun")).toEqual([]);
    expect(mouvementsContinus(plans, "inconnu" as NiveauCamera)).toEqual(mouvementsContinus(plans, "standard"));
    expect(mouvementsContinus(plans, "constructor" as NiveauCamera)).toEqual(mouvementsContinus(plans, "standard"));
    // La densité tient sur les deux niveaux qui en ont une.
    for (const niveau of ["dynamique", "standard"] as const) {
      const m = mouvementsContinus(plans, niveau);
      for (let k = 1; k < m.length; k++) expect(m[k].debutSec - m[k - 1].debutSec).toBeGreaterThanOrEqual((DENSITE_MOUVEMENT_SEC[niveau] ?? 0) - 1e-9);
    }
  });

  it("sur un montage réel, zooms appliqués : les deux ratios, vidéo de 5 s et de 180 s", () => {
    for (const duree of DUREES) {
      for (const ratio of RATIOS) {
        const montageInitial = montage(duree, ratio);
        const plans = appliquerZooms(montageInitial.plans, zoomsImpact(motsForts(duree), "dynamique", montageInitial.dureeSec), SOURCE, ratio);
        for (const niveau of NIVEAUX) {
          const mouvements = mouvementsContinus(plans, niveau);
          const ecart = DENSITE_MOUVEMENT_SEC[niveau];
          if (ecart === null) {
            expect(mouvements).toEqual([]);
            continue;
          }
          expect(mouvements.length).toBeGreaterThan(0);
          for (const m of mouvements) {
            const hote = plans.find((p) => p.debutSec <= m.debutSec + 1e-9 && p.finSec >= m.finSec - 1e-9);
            expect(hote).toBeDefined();
            expect(hote?.taille).toBe(100); // plan large seulement
            expect(hote?.zoomDemande).toBeFalsy(); // jamais sur le plan serré d'un zoom d'impact
            expect(m.aTaillePct).toBeLessThanOrEqual(ZOOM_TAILLE);
          }
          for (let k = 1; k < mouvements.length; k++) expect(mouvements[k].debutSec - mouvements[k - 1].debutSec).toBeGreaterThanOrEqual(ecart - 1e-9);
        }
      }
    }
  });

  it("déterministe et sans effet sur l'entrée", () => {
    const plans = [plan(0, 3, 100), plan(3, 6, 115), plan(6, 9, 100)];
    const copie = plans.map((p) => ({ ...p }));
    const a = mouvementsContinus(plans, "dynamique");
    expect(mouvementsContinus(plans, "dynamique")).toEqual(a);
    expect(mouvementsContinus([...plans].reverse(), "dynamique")).toEqual(a); // tri interne : l'ordre d'entrée ne compte pas
    expect(plans).toEqual(copie);
  });
});

describe("Fiche 13 · grammaire de montage", () => {
  it("verifierGrammaire ne rend AUCUN écart sur les sorties : chaque niveau, les deux ratios, 5 s et 180 s", () => {
    for (const duree of DUREES) {
      for (const ratio of RATIOS) {
        const montageInitial = montage(duree, ratio);
        const plans = appliquerZooms(montageInitial.plans, zoomsImpact(motsForts(duree), "dynamique", montageInitial.dureeSec), SOURCE, ratio);
        const raccords = raccordsDe(plans);
        // Le zoom d'impact est un punch-in : les raccords restent des coupes franches (grammaire B.19).
        expect(raccords.every((r) => r.type === "franche" || r.type === "punch-in")).toBe(true);
        for (const niveau of NIVEAUX) expect(verifierGrammaire({ raccords, mouvements: mouvementsContinus(plans, niveau) })).toEqual([]);
        // Sans les zooms non plus, et sur les raccords du montage d'origine.
        expect(verifierGrammaire({ raccords: montageInitial.raccords, mouvements: mouvementsContinus(montageInitial.plans, "dynamique") })).toEqual([]);
      }
    }
  });
});
