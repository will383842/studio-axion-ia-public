/** CODE-131 : la couleur BT.709 du rendu face caméra v4, éteinte par défaut. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { couleurRenduV4 } from "../../studio-rendu/src/operations/facecam-v4";

const lire = (chemin: string) => readFileSync(join(__dirname, "../..", chemin), "utf8");

describe("CODE-131 · couleur du rendu v4", () => {
  it("éteint : rien n'est ajouté à la commande ; seul « 1 » l'allume", () => {
    expect(couleurRenduV4({})).toEqual({});
    expect(couleurRenduV4({ STUDIO_RENDU_V4_BT709: "0" })).toEqual({});
    expect(couleurRenduV4({ STUDIO_RENDU_V4_BT709: "1" })).toEqual({ colorSpace: "bt709" });
  });

  it("le rendu v4 l'étale dans renderMedia, et ne porte aucun `colorSpace` écrit en dur", () => {
    const s = lire("studio-rendu/src/operations/facecam-v4.ts");
    expect(s).toContain("...couleurRenduV4(),\n    });");
    expect(s.match(/colorSpace: "bt709"/g)).toHaveLength(1);
  });

  it("aucun autre rendu ne change : les réglages communs n'en portent pas", () => {
    expect(lire("studio-rendu/src/remotion.ts")).not.toContain("colorSpace");
  });
});
