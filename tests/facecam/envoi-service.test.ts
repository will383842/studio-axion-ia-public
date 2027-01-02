/**
 * Réception d'une prise : captures rattachées (D-13), avis sur la prise (C-10), demande jamais notée deux fois (D-18),
 * réponse aux avis « prévenir tôt » (B-14). Réglages éteints : la réception d'aujourd'hui.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => ({ ...mockNavigation }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const rattacher = vi.fn();
const avisDeLaPrise = vi.fn();
const annulerTravail = vi.fn();
const monterJeLis = vi.fn();
vi.mock("@/services/captures-facecam", () => ({ rattacherCaptures: rattacher }));
// Sans valeur préparée, le vrai montage « je lis » : serveur non relié dans cet essai.
vi.mock("@/services/fabrication-reseaux", async (o) => {
  const vrai = await o<typeof import("@/services/fabrication-reseaux")>();
  monterJeLis.mockImplementation(vrai.monterJeLis);
  return { ...vrai, monterJeLis };
});
vi.mock("@/services/etiquettes-prise", () => ({ avisDeLaPrise }));
vi.mock("@/services/travaux", async (o) => ({ ...(await o<typeof import("@/services/travaux")>()), annulerTravail }));
vi.setConfig({ testTimeout: 60_000 });

const MDP = "essai-envoi-service";
const fetchDepart = globalThis.fetch;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
  globalThis.fetch = (() => {
    throw new Error("fetch interdit dans ce test");
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = fetchDepart;
});
beforeEach(() => {
  rattacher.mockReset().mockResolvedValue(0);
  avisDeLaPrise.mockReset().mockResolvedValue("log");
  annulerTravail.mockReset().mockResolvedValue({ depense: {} });
});

async function preparer() {
  const memoire = await import("@/donnees/memoire");
  memoire.reinitialiserDepots();
  reinitialiserRequete();
  await (await import("@/services/auth")).seConnecter(MDP, false);
  (await import("@/services/boucle-generation")).suspendreBoucleGeneration(true);
  const envoi = await import("@/services/envoi-facecam");
  const { ecrireParametre } = await import("@/services/_commun");
  const { varianteId } = await envoi.creerVersionFacecamDepuisTexte("Une phrase. Une autre.");
  const t = new Date().toISOString();
  await memoire.depots().fichiers.enregistrer({ id: "f-1", cleStockage: "studio/prod/rushs/f-1.mov", nom: "IMG.MOV", mime: "video/quicktime", taille: 80_000_000, dureeSec: 31, origine: "envoi", statut: "pret", creeLe: t, modifieLe: t } as never);
  return { envoi, ecrireParametre, depots: memoire.depots, varianteId };
}

describe("réception", () => {
  it("rattache les captures ; leur panne n'arrête rien", async () => {
    const r = await preparer();
    rattacher.mockRejectedValue(new Error("panne"));
    const recu = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31);
    expect(rattacher).toHaveBeenCalledWith(recu.videoId, r.varianteId);
  });

  it("réglage éteint : aucun avis, aucune lecture, vue sans champ neuf", async () => {
    const r = await preparer();
    const vue = await r.envoi.vueEnvoiFacecam(r.varianteId);
    expect(vue).not.toHaveProperty("avisLog");
    expect(vue).not.toHaveProperty("avisPrise");
    const recu = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31);
    expect(recu).not.toHaveProperty("avis");
    expect(avisDeLaPrise).not.toHaveBeenCalled();
  });

  it("réglages allumés : les champs de la vue et la phrase d'avis", async () => {
    const r = await preparer();
    await r.ecrireParametre("facecam.avisLog", true);
    await r.ecrireParametre("facecam.avisPrise", true);
    expect(await r.envoi.vueEnvoiFacecam(r.varianteId)).toMatchObject({ avisLog: true, avisPrise: true });
    const recu = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31);
    expect(recu.avis).toContain("Apple Log");
  });

  it("l'avis est aussi porté à l'encart « Votre prise » ; éteint, le travail n'a rien de neuf", async () => {
    const { constatsDeLaPrise } = await import("@/domaine/facecam-constats");
    async function recevoirAvecMontage(allume: boolean) {
      const r = await preparer();
      if (allume) await r.ecrireParametre("facecam.avisLog", true);
      const t = "2027-01-01T00:00:00Z";
      await r.depots().travaux.enregistrer({ id: "t-parti", type: "fabrication", cibleId: "v", titre: "Montage", etapes: [], statut: "en_file", progression: 0, tentatives: 0, cleIdempotence: "t-parti", fournisseurUtilise: "simulation", parametres: { version: 1 }, creeLe: t, modifieLe: t } as never);
      monterJeLis.mockResolvedValueOnce({ videoId: "v", travailId: "t-parti" });
      const recu = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31);
      return { recu, parametres: (await r.depots().travaux.obtenir("t-parti"))!.parametres };
    }
    expect((await recevoirAvecMontage(false)).parametres).toEqual({ version: 1 });
    const { recu, parametres } = await recevoirAvecMontage(true);
    expect(parametres).toEqual({ version: 1, avisEnvoi: recu.avis });
    expect(constatsDeLaPrise(parametres)).toEqual([{ id: "avis-prise-envoi", source: "couleurs", message: recu.avis, gestes: [] }]);
  });

  it("refaite après une coupure : la demande n'est notée qu'une fois", async () => {
    const r = await preparer();
    const un = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31, "Un générique");
    const deux = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31, "Un générique");
    expect(deux.videoId).toBe(un.videoId);
    const video = await r.depots().videos.obtenir(un.videoId);
    expect((video!.entrees as { facecam: { consignes: unknown[] } }).facecam.consignes).toHaveLength(1);
  });
});

describe("« Reprendre » après un montage fini", () => {
  async function monte(statut: "termine" | "echec", cle: string) {
    const r = await preparer();
    const un = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31);
    for (const t of await r.depots().travaux.lister((x) => x.cibleId === un.videoId)) await r.depots().travaux.modifier(t.id, { statut: "annule" });
    const t = "2027-01-01T00:00:00Z";
    await r.depots().versions.enregistrer({ id: "ver-fini", videoId: un.videoId, numero: 9, commande: { prises: [{ cle }] }, statut: "prete", travailId: "t-fini", choisie: true, creeLe: t, modifieLe: t } as never);
    await r.depots().travaux.enregistrer({ id: "t-fini", type: "fabrication", cibleId: un.videoId, versionId: "ver-fini", titre: "Montage", etapes: [], statut, progression: 100, tentatives: 0, cleIdempotence: "t-fini", fournisseurUtilise: "simulation", creeLe: t, modifieLe: t } as never);
    const avant = (await r.depots().travaux.lister()).length;
    const deux = await r.envoi.recevoirVideoFacecam(r.varianteId, "f-1", 31);
    return { r, deux, neufs: (await r.depots().travaux.lister()).length - avant };
  }

  it("la même prise déjà montée : le montage fini est rendu, rien ne repart", async () => {
    const { deux, neufs } = await monte("termine", "studio/prod/rushs/f-1.mov");
    expect(deux.travailId).toBe("t-fini");
    expect(neufs).toBe(0);
  });

  it("montage en échec, ou d'une autre prise : il repart", async () => {
    for (const [statut, cle] of [["echec", "studio/prod/rushs/f-1.mov"], ["termine", "studio/prod/rushs/autre.mov"]] as const) {
      const { deux } = await monte(statut, cle);
      expect(deux.travailId).not.toBe("t-fini");
    }
  });
});

describe("réponse aux avis de la prise", () => {
  const travail = (constats: unknown[], statut = "en_cours") => ({ id: "t-1", type: "montage", cibleId: "vid-1", titre: "Montage", etapes: [], statut, progression: 0, tentatives: 0, cleIdempotence: "t-1", fournisseurUtilise: "simulation", parametres: { chaine: { constatsPrise: constats } }, creeLe: "2027-01-01T00:00:00Z", modifieLe: "2027-01-01T00:00:00Z" });
  const avis = [{ id: "son-vent", source: "son", message: "Du vent.", gestes: [{ id: "prise-monter", libelle: "Monter quand même" }, { id: "prise-refilmer", libelle: "Je refilme" }] }];

  it("sans avis sur le montage en cours : rien n'est arrêté", async () => {
    const r = await preparer();
    await r.depots().travaux.enregistrer(travail([]) as never);
    expect(await r.envoi.repondreAvisPrise("vid-1", "refilmer")).toEqual({ etat: "rien" });
    expect(annulerTravail).not.toHaveBeenCalled();
  });

  it("« Monter quand même » continue ; « Je refilme » arrête le travail", async () => {
    const r = await preparer();
    await r.depots().travaux.enregistrer(travail(avis) as never);
    expect(await r.envoi.repondreAvisPrise("vid-1", "monter")).toEqual({ etat: "continue" });
    expect(annulerTravail).not.toHaveBeenCalled();
    expect(await r.envoi.repondreAvisPrise("vid-1", "refilmer")).toEqual({ etat: "annulee" });
    expect(annulerTravail).toHaveBeenCalledWith("t-1");
  });

  it("travail déjà fini : rien", async () => {
    const r = await preparer();
    await r.depots().travaux.enregistrer(travail(avis, "termine") as never);
    expect(await r.envoi.repondreAvisPrise("vid-1", "refilmer")).toEqual({ etat: "rien" });
  });
});
