/** Fiche A-09a : la demande de rendu des animations, fabriquée à partir du bloc et des mots montés. Pure. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as animation from "@/domaine/facecam-animation";
import type { MotHorodate } from "@/domaine/types";
import { demandeAnimation, type EntreeDemandeAnimation } from "@/moteurs/montage-facecam/demande-animation";

vi.mock("@/domaine/facecam-animation", async (importer) => {
  const vrai = await importer<typeof animation>();
  return { ...vrai, versTemps: vi.fn(vrai.versTemps) };
});

const MOTS: MotHorodate[] = Array.from({ length: 10 }, (_, i) => ({ mot: `m${i}`, debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const BLOC = animation.depuisElements([{ id: "Chrono", debut: 1, fin: 2.4 }], MOTS, { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 1 });
const ENTREE: EntreeDemandeAnimation = { allume: true, bloc: BLOC, mots: MOTS, pisteCle: "studio/essai/piste.mov", dureeSec: 5, cadence: 30, ratio: "9:16" };

beforeEach(() => {
  vi.mocked(animation.versTemps).mockClear();
});

describe("A-09a · demande d'animation", () => {
  it("réglage éteint : rien, et rien n'est calculé", () => {
    expect(demandeAnimation({ ...ENTREE, allume: false })).toEqual({ rien: "eteint" });
    expect(animation.versTemps).not.toHaveBeenCalled();
  });

  it("allumé : la piste seule en lecture, les plaquettes en secondes de la vidéo montée", () => {
    const mots = MOTS.map((m) => ({ ...m, debutSec: m.debutSec + 1, finSec: m.finSec + 1 }));
    expect(demandeAnimation({ ...ENTREE, mots })).toEqual({
      demande: {
        operation: "facecam-animation",
        file: "longue",
        lectures: { piste: "studio/essai/piste.mov" },
        parametres: { dureeSec: 5, cadence: 30, largeur: 1080, hauteur: 1920, plan: { elementsV4: [{ id: "Chrono", debut: 2, fin: 3.4, motIndex: 2 }] } },
      },
    });
  });

  it("25 images par seconde, autre format, aucune animation : rien, avec la raison", () => {
    expect(demandeAnimation({ ...ENTREE, cadence: 25 })).toEqual({ rien: "cadence" });
    expect(demandeAnimation({ ...ENTREE, ratio: "2:1" as never })).toEqual({ rien: "format" });
    // A-10b : chaque format part à sa taille.
    expect(demandeAnimation({ ...ENTREE, ratio: "1:1" })).toMatchObject({ demande: { parametres: { largeur: 1080, hauteur: 1080 } } });
    expect(demandeAnimation({ ...ENTREE, bloc: null })).toEqual({ rien: "sans-animation" });
    expect(demandeAnimation({ ...ENTREE, bloc: { ...BLOC, plaquettes: [] } })).toEqual({ rien: "sans-animation" });
    expect(demandeAnimation({ ...ENTREE, mots: [] })).toEqual({ rien: "sans-animation" });
  });

  it("A-09b : les bruitages sont recopiés tels quels ; absents, la demande ne change pas", () => {
    const parametres = (bruitages?: boolean) => (demandeAnimation({ ...ENTREE, ...(bruitages === undefined ? {} : { bruitages }) }) as { demande: { parametres: Record<string, unknown> } }).demande.parametres;
    expect(parametres(true).bruitages).toBe(true);
    expect(parametres(false).bruitages).toBe(false);
    expect(parametres()).not.toHaveProperty("bruitages");
  });
});
