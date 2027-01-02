/** X-38 : le service (proposer, ranger). Dépôts en mémoire, Claude doublé, textes inventés. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const appel = vi.fn();
const mots = vi.fn();
vi.mock("@/services/depense-claude-video", async (original) => ({ ...(await original<object>()), executerRolePourVideo: (...a: unknown[]) => appel(...a) }));
vi.mock("@/services/monteur-facecam", () => ({ motsDeLaPrise: () => mots() }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { extraitsDeLaVideo, proposerExtraits } = await import("@/services/extraits-facecam");

const MDP = "essai-extraits";
const REGLAGE = "facecam.extraitsCourts";

/** Phrases de 10 mots, une seconde par mot ; `dureePriseSec` fixée à part. */
function transcription(dureePriseSec = 300) {
  const liste = Array.from({ length: 30 }, (_, n) => "Voici une phrase que nous disons ici même bien clairement.".split(" ").map((mot, i) => ({ mot, debutSec: n * 10 + i, finSec: n * 10 + i + 0.9 }))).flat();
  return { mots: liste, dureePriseSec };
}
const reponse = () => ({ ok: true, simule: false, donnees: { propositions: [{ premier: 10, dernier: 39, raison: "Un conseil complet et clair." }] } });

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
async function version(id: string, formatId = "facecam") {
  const date = new Date().toISOString();
  await depots().versions.enregistrer({ id, videoId: "v-ext", numero: 1, statut: "prete", choisie: true, commande: { formatId, entrees: {} }, creeLe: date, modifieLe: date } as never);
  const modele = (await depots().videos.obtenir("v-ext")) ?? (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: "v-ext", estDemo: false, formatId, versionChoisieId: id });
}
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await ecrireParametre(REGLAGE, true);
  await version("ver-1");
  appel.mockReset().mockImplementation(async () => reponse());
  mots.mockReset().mockImplementation(async () => transcription());
});

const entrees = async () => (await depots().videos.obtenir("v-ext"))!.entrees as Record<string, unknown>;

describe("X-38 · le service", () => {
  it("éteint, sans session, autre format : refus, aucun appel", async () => {
    await ecrireParametre(REGLAGE, false);
    await expect(extraitsDeLaVideo("v-ext")).rejects.toThrow();
    await expect(proposerExtraits("v-ext")).rejects.toThrow();
    await ecrireParametre(REGLAGE, true);
    await version("ver-1", "avocat");
    await expect(proposerExtraits("v-ext")).rejects.toThrow();
    await version("ver-1");
    reinitialiserRequete();
    await expect(proposerExtraits("v-ext")).rejects.toThrow();
    expect(appel).not.toHaveBeenCalled();
    expect(mots).not.toHaveBeenCalled();
  });

  it("un affichage ne coûte rien, dix fois de suite", async () => {
    for (let i = 0; i < 10; i++) expect(await extraitsDeLaVideo("v-ext")).toEqual({ etat: "aucun", propositions: [] });
    expect(appel).not.toHaveBeenCalled();
  });

  it("prise de 2 min 59 : prise courte, aucun appel ; à 3 minutes, la recherche part", async () => {
    mots.mockImplementation(async () => transcription(179));
    expect((await extraitsDeLaVideo("v-ext")).etat).toBe("prise-courte");
    expect((await proposerExtraits("v-ext")).etat).toBe("prise-courte");
    expect(appel).not.toHaveBeenCalled();
    mots.mockImplementation(async () => transcription(180));
    expect((await proposerExtraits("v-ext")).etat).toBe("prets");
  });

  it("un clic, un appel ; l'original ne bouge pas hors de son rangement", async () => {
    const avant = await entrees();
    const version1 = JSON.stringify(await depots().versions.obtenir("ver-1"));
    const vue = await proposerExtraits("v-ext");
    expect(vue.etat).toBe("prets");
    expect(vue.propositions.map((e) => e.id)).toEqual(["ext-10-39"]);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(await extraitsDeLaVideo("v-ext")).toEqual(vue);
    const { facecamExtraits, ...reste } = await entrees();
    expect(facecamExtraits).toMatchObject({ versionId: "ver-1", crees: {} });
    expect(reste).toEqual(avant);
    expect(JSON.stringify(await depots().versions.obtenir("ver-1"))).toBe(version1);
  });

  it("deux clics en même temps : un seul appel", async () => {
    const [a, b] = await Promise.all([proposerExtraits("v-ext"), proposerExtraits("v-ext")]);
    expect(a).toEqual(b);
    expect(appel).toHaveBeenCalledTimes(1);
  });

  it("une autre version : périmés ; les vidéos déjà créées restent liées", async () => {
    await proposerExtraits("v-ext");
    const video = (await depots().videos.obtenir("v-ext"))!;
    const range = (video.entrees as { facecamExtraits: object }).facecamExtraits;
    await depots().videos.enregistrer({ ...video, entrees: { ...video.entrees, facecamExtraits: { ...range, crees: { "ext-10-39": "v-fille" } } } });
    await version("ver-2");
    expect((await extraitsDeLaVideo("v-ext")).etat).toBe("perimes");
    const vue = await proposerExtraits("v-ext");
    expect(vue.propositions[0].videoId).toBe("v-fille");
  });

  it("panne : une phrase, rien d'écrit", async () => {
    appel.mockImplementation(async () => ({ ok: false }));
    await expect(proposerExtraits("v-ext")).rejects.toThrow("Je n'ai pas pu chercher");
    expect((await entrees()).facecamExtraits).toBeUndefined();
  });

  it("aucun passage gardé : « rien-de-clair »", async () => {
    appel.mockImplementation(async () => ({ ok: true, donnees: { propositions: [] } }));
    expect(await proposerExtraits("v-ext")).toEqual({ etat: "rien-de-clair", propositions: [] });
  });
});
