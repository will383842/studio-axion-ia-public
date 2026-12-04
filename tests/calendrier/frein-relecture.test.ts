/** Lot 9 · frein de la relecture ciblée : fenêtre glissante d'une minute, plafond de 6. */
import { beforeEach, describe, expect, it } from "vitest";
import { FENETRE_RELECTURE_MS, RELECTURES_MAX_PAR_MINUTE, prendreJetonRelecture, reinitialiserFreinRelecture } from "@/domaine/calendrier/frein-relecture";

const T = 5_000_000;
beforeEach(() => reinitialiserFreinRelecture());

describe("prendreJetonRelecture", () => {
  it("accorde le plafond puis refuse", () => {
    for (let i = 0; i < RELECTURES_MAX_PAR_MINUTE; i++) expect(prendreJetonRelecture(T + i)).toBe(true);
    expect(prendreJetonRelecture(T + 100)).toBe(false);
  });

  it("la fenêtre glisse : un jeton revient une minute après le plus ancien", () => {
    for (let i = 0; i < RELECTURES_MAX_PAR_MINUTE; i++) prendreJetonRelecture(T);
    expect(prendreJetonRelecture(T + FENETRE_RELECTURE_MS - 1)).toBe(false);
    expect(prendreJetonRelecture(T + FENETRE_RELECTURE_MS)).toBe(true);
  });
});
