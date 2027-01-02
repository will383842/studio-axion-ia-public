/** Fiche A-10c : ce qui se passe quand l'animation échoue. PUR, aucun réseau. */
import { describe, expect, it } from "vitest";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { ATTENTES_PANNE_SEC, choisirRepli, PHRASES_REPLI, type CauseRepli, type NiveauAnime } from "@/moteurs/montage-facecam/animation-replis";
import { PHRASE_REALISATEUR_PANNE, PHRASE_REALISATEUR_REFUSE } from "@/moteurs/montage-facecam-animee/realisateur";

const CAUSES: CauseRepli[] = ["plan-refuse", "credit-epuise", "claude-indisponible", "service-en-panne", "rendu-impossible", "sans-plaquette", "format-non-anime", "cadence", "inconnue"];
const NIVEAUX: NiveauAnime[] = ["sobre", "equilibre", "dynamique"];
const TOUT = CAUSES.flatMap((c) => NIVEAUX.flatMap((n) => [0, 1, 2, 3, 4, 5].map((e) => choisirRepli(c, n, e))));

describe("A-10c · la table", () => {
  it("crédit épuisé : les règles, au même niveau, sans attendre", () => {
    for (const n of NIVEAUX) expect(choisirRepli("credit-epuise", n, 0)).toEqual({ suite: "regles", niveau: n, phrase: PHRASES_REPLI.creditEpuise });
  });

  it("plan refusé ou Claude indisponible : les règles, avec la phrase du réalisateur, niveau gardé", () => {
    for (const e of [0, 5]) {
      expect(choisirRepli("plan-refuse", "dynamique", e)).toEqual({ suite: "regles", niveau: "dynamique", phrase: PHRASE_REALISATEUR_REFUSE });
      expect(choisirRepli("claude-indisponible", "sobre", e)).toEqual({ suite: "regles", niveau: "sobre", phrase: PHRASE_REALISATEUR_PANNE });
    }
  });

  it("service en panne : trois attentes (un quart d'heure au plus), puis la vidéo sort", () => {
    expect([0, 1, 2].map((e) => choisirRepli("service-en-panne", "sobre", e))).toEqual([60, 180, 600].map((delaiSec) => ({ suite: "attendre", delaiSec, phrase: PHRASES_REPLI.attente })));
    for (const e of [3, 4, 50]) expect(choisirRepli("service-en-panne", "sobre", e)).toEqual({ suite: "sans-animation", phrase: PHRASES_REPLI.servicePanne });
    expect(ATTENTES_PANNE_SEC.reduce((s, x) => s + x, 0)).toBeLessThanOrEqual(900);
  });

  it("un compte d'essais illisible : première attente", () => {
    for (const e of [NaN, -1, Infinity]) expect(choisirRepli("service-en-panne", "sobre", e)).toMatchObject({ suite: "attendre", delaiSec: 60 });
  });

  it("les autres causes : sans animation, chacune sa phrase", () => {
    const attendu = { "rendu-impossible": PHRASES_REPLI.renduImpossible, "sans-plaquette": PHRASES_REPLI.sansPlaquette, "format-non-anime": PHRASES_REPLI.formatNonAnime, cadence: PHRASES_REPLI.cadence };
    for (const [cause, phrase] of Object.entries(attendu)) expect(choisirRepli(cause, "equilibre", 0)).toEqual({ suite: "sans-animation", phrase });
  });

  it("une cause inconnue ou mal écrite ne casse rien", () => {
    for (const c of ["xyz", "inconnue", "toString", undefined, null, 42, {}]) expect(choisirRepli(c, "equilibre", 0)).toEqual({ suite: "sans-animation", phrase: PHRASES_REPLI.renduImpossible });
  });

  it("aucune cause n'arrête la vidéo", () => {
    for (const r of TOUT) {
      expect(["regles", "attendre", "sans-animation"]).toContain(r.suite);
      expect(r.phrase.length).toBeGreaterThan(0);
    }
  });

  it("aucun montant ni mot technique à l'écran", () => {
    for (const phrase of Object.values(PHRASES_REPLI)) expect(phrase).not.toMatch(/€|\$|plafond|budget|coût|repli|\bplan\b/i);
  });

  it("le type du niveau exclut « aucun »", () => {
    // @ts-expect-error « aucun » n'anime rien : il n'a pas de repli.
    const n: NiveauAnime = "aucun" satisfies DosageMotion;
    expect(n).toBe("aucun");
  });
});

describe("A-12 · les deux causes de la piste", () => {
  it.each(["couleurs-inconnues", "sens"] as const)("%s : sans animation, la phrase de la piste", async (cause) => {
    const { choisirRepli } = await import("@/moteurs/montage-facecam/animation-replis");
    const { PHRASES_PISTE } = await import("@/moteurs/montage-facecam/piste-animable");
    expect(choisirRepli(cause, "equilibre", 0)).toEqual({ suite: "sans-animation", phrase: PHRASES_PISTE[cause] });
  });
});
