/** C-03 : la cible de teint. Vide : rien ne change, à l'objet près. Posée : elle part dans la passe image seulement. */
import { describe, expect, it, vi } from "vitest";
import type { DemandeFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam/client";
import { cibleDuMontage, lireLook, lookAGarder } from "@/moteurs/montage-facecam/look";
import { facecamAvecPeauCible } from "@/moteurs/montage-facecam/peau-cible";

const CIBLE = { L: 62.4, a: 14.2, b: 18.9, mesure: "apres-lut-bt709" as const, version: 1 as const };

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

const passe = (plus: Record<string, unknown> = {}): DemandeFacecam => ({ idTravail: "t-1", source: "adresse", parametres: { etape: "passe", ...plus } });

describe("facecamAvecPeauCible", () => {
  it("cible vide : le même fournisseur, la capacité n'est pas lue", () => {
    const { f } = double();
    const capable = vi.fn(async () => true);
    expect(facecamAvecPeauCible(f, null, capable)).toBe(f);
    expect(capable).not.toHaveBeenCalled();
  });

  it("ajoute la cible à la passe image, sans toucher à la demande reçue", async () => {
    const { f, envois } = double();
    const demande = passe({ points: "p", teinte: "plus-chaud" });
    await facecamAvecPeauCible(f, CIBLE, async () => true).soumettre("image", demande);
    expect(envois[0].demande).toEqual({ ...demande, parametres: { etape: "passe", points: "p", teinte: "plus-chaud", peauCible: { L: 62.4, a: 14.2, b: 18.9 } } });
    expect(demande.parametres).toEqual({ etape: "passe", points: "p", teinte: "plus-chaud" });
  });

  it("l'ancienne référence de la peau ne part plus ; le mur reste, pour la balance", async () => {
    const { f, envois } = double();
    const avec = facecamAvecPeauCible(f, CIBLE, async () => true);
    const demande = passe({ lookWill: { peauLab: [60, 12, 18], murLab: [80, 0, 2] } });
    await avec.soumettre("image", demande);
    expect(envois[0].demande.parametres!.lookWill).toEqual({ murLab: [80, 0, 2] });
    expect(demande.parametres!.lookWill).toEqual({ peauLab: [60, 12, 18], murLab: [80, 0, 2] });
    await avec.soumettre("image", passe({ lookWill: { peauLab: [60, 12, 18] } }));
    expect(envois[1].demande.parametres).not.toHaveProperty("lookWill");
  });

  it("aligneur trop ancien ou capacité illisible : la demande reçue, même objet", async () => {
    for (const capable of [async () => false, async () => Promise.reject(new Error("panne"))]) {
      const { f, envois } = double();
      const demande = passe({ lookWill: { peauLab: [60, 12, 18] } });
      await facecamAvecPeauCible(f, CIBLE, capable).soumettre("image", demande);
      expect(envois[0].demande).toBe(demande);
    }
  });

  it("autre route ou autre étape : même objet, la capacité n'est pas lue", async () => {
    const { f, envois, suivre } = double();
    const capable = vi.fn(async () => true);
    const avec = facecamAvecPeauCible(f, CIBLE, capable);
    const cas: [RouteFacecam, DemandeFacecam][] = [
      ["visages", passe()],
      ["image", passe({ etape: "cadrage" })],
      ["image", passe({ etape: "images" })],
      ["image", { idTravail: "t-2", source: "adresse" }],
    ];
    for (const [route, demande] of cas) await avec.soumettre(route, demande);
    envois.forEach((e, i) => expect(e.demande).toBe(cas[i][1]));
    expect(capable).not.toHaveBeenCalled();
    expect([avec.id, avec.mode]).toEqual(["simulation", "simulation"]);
    await avec.suivre("image", "t-1");
    expect(suivre).toHaveBeenCalledWith("image", "t-1");
  });
});

describe("cibleDuMontage", () => {
  const visage = { luminance: 128, teinteDeg: 53, peauLab: [62.4, 14.2, 18.9] };

  it("lit la peau mesurée sur le montage fini", () => {
    expect(cibleDuMontage({ version: 2, visage })).toEqual(CIBLE);
  });

  it("rien sans contrôles, en version 1, sans mesure ou hors des bornes", () => {
    expect(cibleDuMontage(undefined)).toBeNull();
    expect(cibleDuMontage({ visage })).toBeNull();
    expect(cibleDuMontage({ version: 1, visage })).toBeNull();
    expect(cibleDuMontage({ version: 2 })).toBeNull();
    for (const peauLab of [undefined, [62, 14], [62, Number.NaN, 18], [19, 14, 18], [91, 14, 18], [62, -11, 18], [62, 14, 41]]) {
      expect(cibleDuMontage({ version: 2, visage: { ...visage, peauLab } })).toBeNull();
    }
  });
});

describe("lireLook garde les champs qu'il ne connaît pas", () => {
  const brut = { image: { lumiere: "plus" }, le: "2027-01-01", style: { nom: "sobre" }, reference: { peauLab: "illisible" } };

  it("à la lecture puis à l'écriture suivante", () => {
    const lu = lireLook(brut)!;
    expect(lu).toMatchObject({ style: { nom: "sobre" }, image: { lumiere: "plus", mine: "juste" } });
    expect(lu).not.toHaveProperty("reference");
    const ecrit = lookAGarder(lu, lu.image, "neutre", { videoId: "v" }, "2027-01-02");
    expect(ecrit).toMatchObject({ style: { nom: "sobre" }, le: "2027-01-02" });
    expect(lireLook(ecrit)).toMatchObject({ style: { nom: "sobre" } });
  });

  it("une mesure en attente n'est pas reportée sur le look suivant", () => {
    const lu = lireLook({ ...brut, aMesurer: { videoId: "v", versionId: "ancienne" } })!;
    expect(lookAGarder(lu, lu.image, "neutre", { videoId: "v" }, "2027-01-02")).not.toHaveProperty("aMesurer");
  });
});
