/** D-15 : les mesures du code, sans aucune image. */
import { describe, expect, it } from "vitest";
import type { ControleFormat } from "@/briques/formats-facecam/controle";
import { LECTURE_SEC_PAR_MOT, mesurer } from "@/moteurs/montage-facecam/mesures-relecture";
import type { ElementRelu } from "@/moteurs/montage-facecam/relecture-deux-passes";

const carte = (id: string, debutSec: number, finSec: number, textes: string[] = ["Trois idées"]): ElementRelu => ({ id, sorte: "carte", debutSec, finSec, textes, pleinEcran: true });
const format = (...defauts: ControleFormat["defauts"]): ControleFormat => ({ ratio: "9:16", ok: false, defauts, alertes: [] });

describe("D-15 · mesures", () => {
  it("rien à dire sur une vidéo saine", () => {
    expect(mesurer({ elements: [carte("a", 2, 6)], visageCache: [], format: null })).toEqual([]);
  });

  it("visage couvert : relu dans l'état, une fois par élément", () => {
    expect(mesurer({ elements: [carte("a", 2, 6)], visageCache: [{ elementId: "a" }, { elementId: "a" }], format: null })).toEqual([{ elementId: "a", defaut: "visage-couvert", instantSec: 4 }]);
  });

  it("lecture trop courte : sous 0,3 s par mot affiché", () => {
    const dix = "un deux trois quatre cinq six sept huit neuf dix";
    expect(LECTURE_SEC_PAR_MOT).toBe(0.3);
    expect(mesurer({ elements: [carte("a", 2, 3, [dix])], visageCache: [], format: null })).toEqual([{ elementId: "a", defaut: "lecture-trop-courte", instantSec: 2.5 }]);
    expect(mesurer({ elements: [carte("a", 2, 5, [dix])], visageCache: [], format: null })).toEqual([]);
  });

  it("contrôle de format relu : sous-titres sur le visage, hors cadre, carte sur le visage", () => {
    const r = mesurer({
      elements: [carte("a", 2, 6)],
      visageCache: [],
      format: format(
        { type: "sous-titres-sur-visage", debutSec: 10, finSec: 12, message: "" },
        { type: "carte-hors-image", debutSec: 3, finSec: 5, message: "" },
        { type: "carte-sur-visage", debutSec: 3, finSec: 5, message: "" },
        { type: "yeux-hors-bande", debutSec: 0, finSec: 1, message: "" },
      ),
    });
    expect(r.map((x) => [x.elementId, x.defaut])).toEqual([
      [null, "sous-titres-sur-visage"],
      ["a", "hors-cadre"],
      ["a", "visage-couvert"],
    ]);
  });
});
