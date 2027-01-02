/** Les trois choix de son : ce qui part vers l'aligneur selon ce qu'il annonce, et ce qu'un changement refait. */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import { schemaSon } from "@/domaine/facecam-style/son";
import type { DemandeFacecam, FournisseurFacecam } from "@/fournisseurs/facecam/client";
import { CAPACITE_DU_PROFIL, facecamAvecProfilSon, type ProfilEnvoye } from "@/moteurs/montage-facecam/profil-son";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";

const DEMANDE: DemandeFacecam = { idTravail: "t-1", source: "https://exemple.invalid/prise", parametres: { gardes: [] } };
const PROFILS: ProfilEnvoye[] = ["clair", "naturel", "aucun"];

async function envoyee(profil: ProfilEnvoye, annoncees: string[]) {
  let recue: DemandeFacecam | undefined;
  const f: FournisseurFacecam = {
    id: "simulation",
    mode: "simulation",
    soumettre: async (_route, demande) => ((recue = demande), { statut: "en_file" }),
    suivre: async () => ({ statut: "en_file" }),
  };
  await facecamAvecProfilSon(f, profil, async (p) => annoncees.includes(CAPACITE_DU_PROFIL[p])).soumettre("son", DEMANDE);
  return recue!;
}

describe("les trois choix de son", () => {
  it("sont ceux du style, « actuel » mis à part", () => {
    expect(["actuel", ...PROFILS].sort()).toEqual([...schemaSon.shape.profilSon.options].sort());
    expect(CAPACITE_DU_PROFIL).toEqual({ clair: "son.profil", naturel: "son.profils", aucun: "son.profils" });
  });

  it.each(PROFILS)("un aligneur qui annonce tout reçoit « %s »", async (profil) => {
    expect((await envoyee(profil, ["son", "son.profil", "son.profils"])).parametres).toEqual({ gardes: [], profil });
  });

  it("un aligneur qui ne connaît que « clair » ne reçoit ni « naturel » ni « aucun »", async () => {
    expect((await envoyee("clair", ["son", "son.profil"])).parametres).toEqual({ gardes: [], profil: "clair" });
    for (const profil of ["naturel", "aucun"] as const) expect(await envoyee(profil, ["son", "son.profil"])).toBe(DEMANDE);
  });

  it("changer de profil refait le son, pas l'image", () => {
    const signature = (profilSon: StyleVerrouille["son"]["profilSon"]) => signatureMontage({ facecam: { passages: [] } }, { ...STYLE_NEUTRE, son: { ...STYLE_NEUTRE.son, profilSon } });
    for (const [avant, apres] of [["actuel", "naturel"], ["clair", "aucun"], ["naturel", "clair"]] as const) {
      expect([...partiesARefaire(signature(avant), signature(apres))].sort()).toEqual(["habillage", "son"]);
    }
  });
});
