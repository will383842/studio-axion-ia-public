/** C-05 : le réglage `facecam.gardesVisage` ne part que dans la passe image ; éteint, la demande est celle d'aujourd'hui. */
import { describe, expect, it, vi } from "vitest";
import type { DemandeFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam/client";
import { facecamAvecGardes } from "@/moteurs/montage-facecam/gardes-visage";

function double() {
  const envois: { route: RouteFacecam; demande: DemandeFacecam }[] = [];
  const suivre = vi.fn(async () => ({ statut: "en_file" as const }));
  const f: FournisseurFacecam = {
    id: "simulation",
    mode: "simulation",
    soumettre: async (route, demande) => {
      envois.push({ route, demande });
      return { statut: "en_file" };
    },
    suivre,
  };
  return { f, envois, suivre };
}

const passe = (): DemandeFacecam => ({ idTravail: "t-1", source: "adresse", parametres: { etape: "passe", points: "p" } });

describe("facecamAvecGardes", () => {
  it("allumé : ajoute gardesVisage à la passe image, sans toucher à la demande reçue", async () => {
    const { f, envois } = double();
    const demande = passe();
    await facecamAvecGardes(f, async () => true).soumettre("image", demande);
    expect(envois[0].demande).toEqual({ ...demande, parametres: { etape: "passe", points: "p", gardesVisage: true } });
    expect(demande.parametres).toEqual({ etape: "passe", points: "p" });
  });

  it("éteint ou réglage illisible : la demande reçue, même objet", async () => {
    for (const allume of [async () => false, async () => Promise.reject(new Error("panne"))]) {
      const { f, envois } = double();
      const demande = passe();
      await facecamAvecGardes(f, allume).soumettre("image", demande);
      expect(envois[0].demande).toBe(demande);
    }
  });

  it("autre route ou autre étape : même objet, le réglage n'est même pas lu", async () => {
    const { f, envois } = double();
    const allume = vi.fn(async () => true);
    const avec = facecamAvecGardes(f, allume);
    const cas: [RouteFacecam, DemandeFacecam][] = [
      ["visages", passe()],
      ["image", { ...passe(), parametres: { etape: "cadrage" } }],
      ["image", { ...passe(), parametres: { etape: "images" } }],
      ["image", { idTravail: "t-2", source: "adresse" }],
    ];
    for (const [route, demande] of cas) await avec.soumettre(route, demande);
    expect(envois.map((e) => e.demande)).toEqual(cas.map(([, d]) => d));
    envois.forEach((e, i) => expect(e.demande).toBe(cas[i][1]));
    expect(allume).not.toHaveBeenCalled();
  });

  it("relaie l'annulation quand le fournisseur sait annuler, et seulement alors", async () => {
    const { f } = double();
    expect("annuler" in facecamAvecGardes(f, async () => true)).toBe(false);
    const annules: [RouteFacecam, string][] = [];
    const sachantAnnuler = { ...f, annuler: async (route: RouteFacecam, id: string) => void annules.push([route, id]) };
    const avec = facecamAvecGardes(sachantAnnuler, async () => true) as typeof sachantAnnuler;
    await avec.annuler("image", "t-1");
    expect(annules).toEqual([["image", "t-1"]]);
  });

  it("garde l'identité du fournisseur et son suivi", async () => {
    const { f, suivre } = double();
    const avec = facecamAvecGardes(f, async () => true);
    expect([avec.id, avec.mode]).toEqual(["simulation", "simulation"]);
    await avec.suivre("image", "t-1");
    expect(suivre).toHaveBeenCalledWith("image", "t-1");
  });
});
