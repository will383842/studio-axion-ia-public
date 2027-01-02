/** C-04 : ce qui part à la passe image pour la lumière stable, et la lecture de son constat. */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import type { Travail } from "@/domaine/types";
import { commandeEssai } from "./aide-chaine";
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

describe("C-04 · la passe élargie d'un format ajouté après coup", () => {
  async function passeLarge(stabiliserLumiere: boolean) {
    const facecam = creerFacecamSimule();
    const moteur = creerMoteurMontageFacecam({ chaine: () => ({ facecam }) });
    const c = { ...commandeEssai(), styles: { lut: null, ...(commande(stabiliserLumiere) as { styles: object }).styles } } as never as ReturnType<typeof commandeEssai>;
    let travail: Travail = await moteur.lancer(c, { travailId: "t-c04", versionId: "ver-c04", titre: "Essai" });
    let resultat;
    for (let i = 0; i < 40 && travail.statut !== "termine"; i++) ({ travail, resultat } = await moteur.avancer(travail, c, Date.now()));
    const cr = { ...c, ratios: ["16:9" as const] };
    const parent = { versionId: "ver-c04", projetMontage: resultat!.projetMontage, pistes: [] };
    let t = await moteur.reexporter({ commande: cr, contexte: { travailId: "t-c04b", versionId: "ver-c04", titre: "Format" }, cible: { ratio: "16:9" }, parent });
    for (let i = 0; i < 20 && t.statut !== "termine" && t.statut !== "echec"; i++) ({ travail: t } = await moteur.avancer(t, cr, Date.now()));
    return facecam.soumises.find((s) => s.demande.idTravail.includes("passe-formats"))!.demande.parametres!;
  }

  it("allumé : elle part avec `stabiliserLumiere`, comme celle du 9:16 doit le faire", async () => {
    expect(await passeLarge(true)).toMatchObject({ etape: "passe", stabiliserLumiere: true });
  });
  it("éteint : la clé est absente", async () => {
    expect(await passeLarge(false)).not.toHaveProperty("stabiliserLumiere");
  });
});
