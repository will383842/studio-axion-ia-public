/** X-38 : créer les vidéos à partir des extraits. Dépôts en mémoire, fabrication doublée, textes inventés. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const appel = vi.fn();
const monter = vi.fn();
vi.mock("@/services/depense-claude-video", async (original) => ({ ...(await original<object>()), executerRolePourVideo: (...a: unknown[]) => appel(...a) }));
vi.mock("@/services/monteur-facecam", async (original) => ({
  ...(await original<object>()),
  motsDeLaPrise: async () => ({
    mots: Array.from({ length: 30 }, (_, n) => "Voici une phrase que nous disons ici même bien clairement.".split(" ").map((mot, i) => ({ mot, debutSec: n * 10 + i, finSec: n * 10 + i + 0.9 }))).flat(),
    dureePriseSec: 300,
  }),
}));
vi.mock("@/services/fabrication-reseaux", async (original) => ({ ...(await original<object>()), monterJeLis: (...a: unknown[]) => monter(...a) }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre, ErreurStudio } = await import("@/services/_commun");
const { creerExtraits, extraitsDeLaVideo, proposerExtraits } = await import("@/services/extraits-facecam");

const MDP = "essai-creation";

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await ecrireParametre("facecam.extraitsCourts", true);
  const date = new Date().toISOString();
  await depots().fichiers.enregistrer({ id: "fic-prise", nom: "prise.mp4", type: "video/mp4", tailleOctets: 10, cle: "prises/prise.mp4", dureeSec: 300, creeLe: date, modifieLe: date } as never);
  const entrees = { facecam: { coupes: { auto: [], retablies: ["coupe-gardee"] } }, facecamMonteur: { coupesDemandees: [{ id: "dedans", debutSec: 120, finSec: 122 }, { id: "dehors", debutSec: 250, finSec: 260 }] } };
  await depots().versions.enregistrer({ id: "ver-1", videoId: "v-ext", numero: 1, statut: "prete", choisie: true, commande: { formatId: "facecam", entrees }, creeLe: date, modifieLe: date } as never);
  const modele = (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: "v-ext", varianteId: undefined, estDemo: false, formatId: "facecam", versionChoisieId: "ver-1", entrees: { prises: [{ rushId: "rush-1", fichierId: "fic-prise", dureeSec: 300 }], priseRetenueId: "rush-1" } });
  const raison = "Un conseil complet et clair.";
  appel.mockReset().mockImplementation(async () => ({ ok: true, simule: false, donnees: { propositions: [{ premier: 10, dernier: 39, raison }, { premier: 100, dernier: 129, raison }, { premier: 200, dernier: 229, raison }] } }));
  monter.mockReset().mockImplementation(async () => ({ videoId: "x", travailId: "t" }));
  await proposerExtraits("v-ext");
});

const video = async (id: string) => (await depots().videos.obtenir(id))!;
const autresVideos = async () => depots().videos.lister((v) => v.id !== "v-ext" && (v.entrees as { facecamExtraitDe?: unknown }).facecamExtraitDe !== undefined);
type Entrees = { prises: { fichierId: string }[]; facecamMonteur: { coupesDemandees: { id: string; debutSec: number; finSec: number }[] }; facecam: { coupes: { retablies: string[] } }; facecamExtraitDe: unknown };

describe("X-38 · créer les extraits", () => {
  it("la même prise, ses coupes, et l'original identique hors de son rangement", async () => {
    const version = JSON.stringify(await depots().versions.obtenir("ver-1"));
    const { facecamExtraits: _avant, ...original } = (await video("v-ext")).entrees as Record<string, unknown>;
    const r = await creerExtraits("v-ext", ["ext-100-129"]);
    expect(r.echecs).toEqual([]);
    expect(r.creees).toHaveLength(1);
    const e = (await video(r.creees[0].videoId)).entrees as unknown as Entrees;
    expect(e.prises.map((p) => p.fichierId)).toEqual(["fic-prise"]);
    expect(e.facecamMonteur.coupesDemandees.map((c) => c.id)).toEqual(["extrait-avant", "extrait-apres", "dedans"]);
    expect(e.facecam.coupes.retablies).toEqual(["coupe-gardee"]);
    expect(e.facecamExtraitDe).toEqual({ videoId: "v-ext", extraitId: "ext-100-129" });
    expect(monter).toHaveBeenCalledTimes(1);
    const { facecamExtraits: _apres, ...reste } = (await video("v-ext")).entrees as Record<string, unknown>;
    expect(reste).toEqual(original);
    expect(JSON.stringify(await depots().versions.obtenir("ver-1"))).toBe(version);
    expect((await extraitsDeLaVideo("v-ext")).propositions.map((p) => p.videoId)).toEqual([undefined, r.creees[0].videoId, undefined]);
  });

  it("double clic, deux onglets : une vidéo par extrait", async () => {
    const [a, b] = await Promise.all([creerExtraits("v-ext", ["ext-10-39"]), creerExtraits("v-ext", ["ext-10-39"])]);
    expect(a.creees).toEqual(b.creees);
    expect(await autresVideos()).toHaveLength(1);
    expect(monter).toHaveBeenCalledTimes(1);
  });

  it("une panne au deuxième : le premier et le troisième partent ; le clic suivant reprend la même vidéo", async () => {
    let n = 0;
    monter.mockImplementation(async () => {
      if (++n === 2) throw new Error("panne");
      return { videoId: "x", travailId: "t" };
    });
    const r = await creerExtraits("v-ext", ["ext-10-39", "ext-100-129", "ext-200-229"]);
    expect(r.creees.map((c) => c.extraitId)).toEqual(["ext-10-39", "ext-200-229"]);
    expect(r.echecs.map((c) => c.extraitId)).toEqual(["ext-100-129"]);
    expect(await autresVideos()).toHaveLength(3);
    const suite = await creerExtraits("v-ext", ["ext-100-129"]);
    expect(suite.creees).toHaveLength(1);
    expect(await autresVideos()).toHaveLength(3);
  });

  it("lancement refusé (place, crédit) : la phrase est dite, la vidéo attend", async () => {
    monter.mockImplementation(async () => {
      throw new ErreurStudio("PLACE", "Une autre vidéo se fabrique.");
    });
    const r = await creerExtraits("v-ext", ["ext-10-39"]);
    expect(r.echecs).toEqual([{ extraitId: "ext-10-39", phrase: "Une autre vidéo se fabrique." }]);
    expect(r.creees).toHaveLength(1);
    await creerExtraits("v-ext", ["ext-10-39"]);
    expect(await autresVideos()).toHaveLength(1);
    expect(monter).toHaveBeenCalledTimes(1);
  });

  it("éteint, identifiant inconnu, recherche périmée : rien n'est créé", async () => {
    await ecrireParametre("facecam.extraitsCourts", false);
    await expect(creerExtraits("v-ext", ["ext-10-39"])).rejects.toThrow();
    await ecrireParametre("facecam.extraitsCourts", true);
    expect((await creerExtraits("v-ext", ["inconnu"])).creees).toEqual([]);
    const date = new Date().toISOString();
    await depots().versions.enregistrer({ id: "ver-2", videoId: "v-ext", numero: 2, statut: "prete", choisie: true, commande: { formatId: "facecam", entrees: {} }, creeLe: date, modifieLe: date } as never);
    await depots().videos.enregistrer({ ...(await video("v-ext")), versionChoisieId: "ver-2" });
    await expect(creerExtraits("v-ext", ["ext-10-39"])).rejects.toThrow();
    expect(await autresVideos()).toHaveLength(0);
    expect(monter).not.toHaveBeenCalled();
  });
});
