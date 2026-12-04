/**
 * ALLUMER-PAYANTS-e-v1 · les deux réglages « prête avec remarques » sont ALLUMÉS par défaut : absent = allumé, seul un
 * `false` ÉCRIT éteint. Une lecture qui lève rend le défaut sûr (éteint), comme `voix.refaireAvecPrononciation`.
 * Doubles seulement : aucun dépôt réel, aucun appel fournisseur, aucun réseau.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as commun from "@/services/_commun";
import { PARAM_PRETE_AVEC_REMARQUES_IV, preteAvecRemarquesIVActive } from "@/services/prete-avec-remarques-iv";
import { PARAM_PRETE_AVEC_REMARQUES, preteAvecRemarquesActive } from "@/services/tableau-remarques";

/** Double de `lireParametre` : une clé absente rend le défaut passé par l'appelant. */
const absent = async <T>(_id: string, defaut: T): Promise<T> => defaut;

afterEach(() => vi.restoreAllMocks());

describe("tableau.preteAvecRemarques : absent = allumé, false écrit = éteint", () => {
  it("absent : allumé, et le défaut transmis au lecteur est true", async () => {
    expect(PARAM_PRETE_AVEC_REMARQUES).toBe("tableau.preteAvecRemarques");
    const lire = vi.fn(absent) as never;
    expect(await preteAvecRemarquesActive(lire)).toBe(true);
    expect(lire).toHaveBeenCalledWith(PARAM_PRETE_AVEC_REMARQUES, true);
  });

  it("false écrit : éteint", async () => {
    expect(await preteAvecRemarquesActive((async () => false) as never)).toBe(false);
  });

  it("toute autre valeur écrite allume : seul false éteint", async () => {
    for (const v of ["false", "true", 0, 1, {}, null, undefined]) {
      expect(await preteAvecRemarquesActive((async () => v) as never), JSON.stringify(v)).toBe(true);
    }
  });

  it("lecture qui lève : défaut sûr (éteint)", async () => {
    expect(
      await preteAvecRemarquesActive(async () => {
        throw new Error("panne");
      }),
    ).toBe(false);
  });

  it("lecteur par défaut (module _commun) : même règle", async () => {
    const lire = vi.spyOn(commun, "lireParametre").mockImplementation(absent);
    expect(await preteAvecRemarquesActive()).toBe(true);
    lire.mockImplementation(async () => false as never);
    expect(await preteAvecRemarquesActive()).toBe(false);
  });
});

describe("imageVideo.preteAvecRemarques : absent = allumé, false écrit = éteint", () => {
  it("absent : allumé, et le défaut transmis au lecteur est true", async () => {
    expect(PARAM_PRETE_AVEC_REMARQUES_IV).toBe("imageVideo.preteAvecRemarques");
    const lire = vi.spyOn(commun, "lireParametre").mockImplementation(absent);
    expect(await preteAvecRemarquesIVActive()).toBe(true);
    expect(lire).toHaveBeenCalledWith(PARAM_PRETE_AVEC_REMARQUES_IV, true);
  });

  it("false écrit : éteint", async () => {
    vi.spyOn(commun, "lireParametre").mockResolvedValue(false as never);
    expect(await preteAvecRemarquesIVActive()).toBe(false);
  });

  it("toute autre valeur écrite allume : seul false éteint", async () => {
    const lire = vi.spyOn(commun, "lireParametre");
    for (const v of ["false", "true", 0, 1, {}, null, undefined]) {
      lire.mockResolvedValue(v as never);
      expect(await preteAvecRemarquesIVActive(), JSON.stringify(v)).toBe(true);
    }
  });

  it("lecture qui lève : défaut sûr (éteint)", async () => {
    vi.spyOn(commun, "lireParametre").mockRejectedValue(new Error("base en panne"));
    expect(await preteAvecRemarquesIVActive()).toBe(false);
  });
});
