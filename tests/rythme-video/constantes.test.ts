/**
 * RYTHME-REFERENCE-v1 — tables du chef d'orchestre du rythme : mesures de référence, niveaux, profils générateurs.
 * Tests directs, aucun double, aucun appel réel.
 */
import { describe, expect, it } from "vitest";
import {
  MESURES_REFERENCE,
  NIVEAUX,
  NIVEAUX_RYTHME,
  PROFILS_GENERATEURS,
  niveauParDefaut,
} from "../../src/briques/rythme-video";

describe("mesures de référence", () => {
  it("reprend les chiffres de la vidéo de référence", () => {
    expect(MESURES_REFERENCE.dureeMs).toBe(222600);
    expect(MESURES_REFERENCE.images).toBe(1113);
    expect(MESURES_REFERENCE.coupes).toBe(114);
    expect(MESURES_REFERENCE.coupesParMinute).toBe(30.7);
    expect(MESURES_REFERENCE.dureePlanMedianeMs).toBe(2000);
    expect(MESURES_REFERENCE.dureePlanMoyenneMs).toBe(1940);
    expect(MESURES_REFERENCE.dureePlanPlusCourteMs).toBe(200);
    expect(MESURES_REFERENCE.dureePlanPlusLongueMs).toBe(7000);
    expect(MESURES_REFERENCE.plansMoinsDe1s).toBe(15);
    expect(MESURES_REFERENCE.plansDe1A3s).toBe(89);
    expect(MESURES_REFERENCE.plansDe3A6s).toBe(10);
    expect(MESURES_REFERENCE.plansPlusDe6s).toBe(1);
    expect(MESURES_REFERENCE.mouvementsContinus).toBe(52);
    expect(MESURES_REFERENCE.dureeMouvementMoyenneMs).toBe(1060);
  });

  it("coupes par tranche de 30 s : accroche dense puis rythme régulier", () => {
    expect(MESURES_REFERENCE.coupesParTranche30s).toEqual([21, 16, 15, 17, 15, 12, 13, 5]);
    expect(MESURES_REFERENCE.coupesParTranche30s[0]).toBe(Math.max(...MESURES_REFERENCE.coupesParTranche30s));
  });
});

describe("niveaux", () => {
  it("trois niveaux, durées médianes et densités de la fiche", () => {
    expect(NIVEAUX_RYTHME).toEqual(["sobre", "standard", "dynamique"]);
    expect(NIVEAUX.dynamique.dureePlanMedianeMs).toBe(2000);
    expect(NIVEAUX.standard.dureePlanMedianeMs).toBe(3500);
    expect(NIVEAUX.sobre.dureePlanMedianeMs).toBe(6000);
    expect(NIVEAUX.dynamique.evenementsParMinute).toBe(31);
    expect(NIVEAUX.standard.evenementsParMinute).toBe(18);
    expect(NIVEAUX.sobre.evenementsParMinute).toBe(8);
  });

  it("chaque niveau a un plan max supérieur à sa médiane, avec les valeurs figées", () => {
    for (const niveau of NIVEAUX_RYTHME) {
      expect(NIVEAUX[niveau].planMaxMs).toBeGreaterThan(NIVEAUX[niveau].dureePlanMedianeMs);
    }
    expect(NIVEAUX.dynamique.planMaxMs).toBe(7000);
    expect(NIVEAUX.standard.planMaxMs).toBe(10000);
    expect(NIVEAUX.sobre.planMaxMs).toBe(15000);
  });

  it("accroche : 1,6 fois la densité moyenne en dynamique et standard, 1,2 en sobre", () => {
    expect(NIVEAUX.dynamique.partEvenementsPremiers15Pourcent).toBeCloseTo(0.15 * 1.6, 10);
    expect(NIVEAUX.standard.partEvenementsPremiers15Pourcent).toBeCloseTo(0.15 * 1.6, 10);
    expect(NIVEAUX.sobre.partEvenementsPremiers15Pourcent).toBeCloseTo(0.15 * 1.2, 10);
  });
});

describe("profils générateurs", () => {
  it("table id -> niveau par défaut", () => {
    expect(PROFILS_GENERATEURS["facecam-animee"]).toBe("dynamique");
    expect(PROFILS_GENERATEURS.facecam).toBe("standard");
    expect(PROFILS_GENERATEURS["demo-facecam"]).toBe("standard");
    expect(PROFILS_GENERATEURS.avocat).toBe("sobre");
    expect(PROFILS_GENERATEURS["cas-concret"]).toBe("sobre");
    expect(PROFILS_GENERATEURS["tutoriel-outil"]).toBe("sobre");
    expect(PROFILS_GENERATEURS["tableau-anime"]).toBe("standard");
    expect(PROFILS_GENERATEURS["image-video"]).toBe("standard");
    expect(PROFILS_GENERATEURS.neutre).toBe("sobre");
  });

  it("un id inconnu renvoie standard", () => {
    expect(niveauParDefaut("generateur-inconnu")).toBe("standard");
    expect(niveauParDefaut("")).toBe("standard");
  });

  it("les clés héritées d'Object.prototype ne fuitent pas", () => {
    for (const id of ["toString", "__proto__", "constructor", "hasOwnProperty", "valueOf"]) {
      expect(niveauParDefaut(id), id).toBe("standard");
    }
  });
});
