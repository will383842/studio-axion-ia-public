/** C-04 : ce qui part à la passe image pour la lumière stable, et la lecture de son constat. */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { lireConstatLumiere, lumiereStableDeLaCommande } from "@/domaine/lumiere-stable";

const commande = (stabiliserLumiere: unknown) => ({ styles: { styleVerrouille: { ...structuredClone(STYLE_NEUTRE), visage: { ...STYLE_NEUTRE.visage, stabiliserLumiere } } } }) as never;

describe("C-04 · ce qui part", () => {
  it("réglage allumé : `stabiliserLumiere: true`", () => {
    expect(lumiereStableDeLaCommande(commande(true))).toEqual({ stabiliserLumiere: true });
  });

  it("éteint, absent, autre que `true` ou sans style : clé absente", () => {
    for (const c of [commande(false), commande("true"), commande(1), commande(undefined), {}, { styles: {} }] as never[]) {
      expect({ lut: 1, ...lumiereStableDeLaCommande(c) }).toEqual({ lut: 1 });
      expect(Object.keys(lumiereStableDeLaCommande(c))).toEqual([]);
    }
  });
});

describe("C-04 · lecture du constat", () => {
  it("constat complet : oui/non, raison et instants des sauts", () => {
    const lumiereStable = { appliquee: false, raison: "saut", variationAvant: 0.3, variationApres: 0.3, sauts: [20, 72.5] };
    expect(lireConstatLumiere({ lumiereStable, autre: 1 })).toEqual({ appliquee: false, raison: "saut", sauts: [20, 72.5] });
    expect(lireConstatLumiere({ lumiereStable: { appliquee: true, raison: null, sauts: [] } })).toEqual({ appliquee: true, raison: null, sauts: [] });
  });

  it("ancien conteneur ou réponse illisible : null (jamais « vérifié »)", () => {
    for (const r of [undefined, null, "x", {}, { lumiereStable: null }, { lumiereStable: "oui" }, { lumiereStable: { appliquee: "oui", sauts: [] } }, { lumiereStable: { appliquee: true } }]) {
      expect(lireConstatLumiere(r), JSON.stringify(r)).toBeNull();
    }
  });

  it("un saut ou une raison illisible est écarté, le reste est gardé", () => {
    expect(lireConstatLumiere({ lumiereStable: { appliquee: false, raison: 3, sauts: [5, "6", null, -1] } })).toEqual({ appliquee: false, raison: null, sauts: [5] });
  });
});
