/** X-33 : le service. Dépôts en mémoire, Claude doublé, textes inventés. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const appel = vi.fn();
const mots = vi.fn();
vi.mock("@/services/depense-claude-video", async (original) => ({ ...(await original<object>()), executerRolePourVideo: (...a: unknown[]) => appel(...a) }));
vi.mock("@/services/monteur-facecam", () => ({ motsDeLaPrise: () => mots(), appliquerOuverture: async () => ({}) }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { choisirOuverture, ouverturesDeLaVideo, proposerOuvertures } = await import("@/services/ouverture-facecam");

const MDP = "essai-ouverture";
const REGLAGE = "facecam.ouvertureForte";
const TEXTES = ["Bonjour à toutes et à tous.", "Votre équipe perd deux heures chaque jour.", "Une liste simple règle ce problème durablement.", "Trois gestes suffisent pour bien démarrer demain."];

function transcription(textes = TEXTES) {
  let t = 0;
  const sortie = textes.flatMap((texte) => {
    const dits = texte.split(" ").map((mot) => ({ mot, debutSec: (t += 0.5) - 0.5, finSec: t - 0.05 }));
    t += 1;
    return dits;
  });
  return { mots: sortie, dureePriseSec: t };
}
const reponse = () => ({ ok: true, simule: false, donnees: { propositions: [{ premier: 6, dernier: 12, titre: "Deux heures perdues chaque jour" }] } });

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
async function version(id: string, formatId = "facecam") {
  const date = new Date().toISOString();
  await depots().versions.enregistrer({ id, videoId: "v-ouv", numero: 1, statut: "prete", choisie: true, commande: { formatId, entrees: {} }, creeLe: date, modifieLe: date } as never);
  const modele = (await depots().videos.obtenir("v-ouv")) ?? (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: "v-ouv", estDemo: false, formatId, versionChoisieId: id });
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
afterEach(() => vi.restoreAllMocks());

const fige = async () => JSON.stringify(await depots().versions.obtenir("ver-1"));

describe("X-33 · le service de l'ouverture", () => {
  it("un affichage ne coûte rien, dix fois de suite", async () => {
    for (let i = 0; i < 10; i++) expect(await ouverturesDeLaVideo("v-ouv")).toEqual({ etat: "aucune", propositions: [], choisie: null });
    expect(appel).not.toHaveBeenCalled();
  });
  it("un clic, un appel ; sans réponse, aucun choix n'est fait ; la version n'est pas touchée", async () => {
    const avant = await fige();
    const vue = await proposerOuvertures("v-ouv");
    expect(vue).toMatchObject({ etat: "pretes", versionId: "ver-1", choisie: null });
    expect(vue.propositions.map((o) => o.phrase)).toEqual([TEXTES[1]]);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(await ouverturesDeLaVideo("v-ouv")).toEqual(vue);
    expect(await fige()).toBe(avant);
  });
  it("double clic : un seul appel", async () => {
    const [a, b] = await Promise.all([proposerOuvertures("v-ouv"), proposerOuvertures("v-ouv")]);
    expect(a).toEqual(b);
    expect(appel).toHaveBeenCalledTimes(1);
  });
  it("le choix est gardé ; revenir à son début ; un choix inconnu est refusé", async () => {
    const id = (await proposerOuvertures("v-ouv")).propositions[0].id;
    expect((await choisirOuverture("v-ouv", id)).choisie).toBe(id);
    expect((await ouverturesDeLaVideo("v-ouv")).choisie).toBe(id);
    expect((await choisirOuverture("v-ouv", "origine")).choisie).toBe("origine");
    await expect(choisirOuverture("v-ouv", "ouv-900-901")).rejects.toThrow();
  });
  it("une autre version : périmées, et rien ne se choisit", async () => {
    const id = (await proposerOuvertures("v-ouv")).propositions[0].id;
    await version("ver-2");
    expect((await ouverturesDeLaVideo("v-ouv")).etat).toBe("perimees");
    await expect(choisirOuverture("v-ouv", id)).rejects.toThrow();
  });
  it("une panne ne change rien", async () => {
    const avant = JSON.stringify(await depots().videos.obtenir("v-ouv"));
    appel.mockResolvedValue({ ok: false, message: "Crédit épuisé." });
    await expect(proposerOuvertures("v-ouv")).rejects.toThrow("Je n'ai pas pu chercher");
    expect(JSON.stringify(await depots().videos.obtenir("v-ouv"))).toBe(avant);
  });
  it("moins de trois phrases possibles : aucun appel, « rien de mieux »", async () => {
    mots.mockImplementation(async () => transcription(TEXTES.slice(0, 2)));
    expect((await proposerOuvertures("v-ouv")).etat).toBe("rien-de-mieux");
    expect(appel).not.toHaveBeenCalled();
  });
  it.each([
    ["réglage éteint", async () => ecrireParametre(REGLAGE, false)],
    ["sans session", async () => reinitialiserRequete()],
    ["autre format", async () => version("ver-1", "image-video")],
  ])("%s : refus, aucun appel", async (_nom, casser) => {
    await casser();
    await expect(proposerOuvertures("v-ouv")).rejects.toThrow();
    await expect(ouverturesDeLaVideo("v-ouv")).rejects.toThrow();
    expect(appel).not.toHaveBeenCalled();
  });
  it("« garder mon début » sans recherche n'écrit rien : la recherche reste proposée", async () => {
    const avant = JSON.stringify(await depots().videos.obtenir("v-ouv"));
    expect(await choisirOuverture("v-ouv", "origine")).toEqual({ etat: "aucune", propositions: [], choisie: null });
    expect(JSON.stringify(await depots().videos.obtenir("v-ouv"))).toBe(avant);
  });
  it("une recherche finie pendant le choix n'est pas écrasée", async () => {
    await proposerOuvertures("v-ouv");
    appel.mockResolvedValue({ ok: true, simule: false, donnees: { propositions: [{ premier: 13, dernier: 19, titre: "Une liste qui aide" }] } });
    const lire = depots().videos.obtenir.bind(depots().videos);
    let liberer = () => {};
    const attente = new Promise<void>((r) => (liberer = r));
    // Le choix a lu la vidéo, puis la recherche finit avant qu'il n'écrive.
    const espion = vi.spyOn(depots().videos, "obtenir").mockImplementationOnce(async (id) => {
      const lue = await lire(id);
      await attente;
      return lue;
    });
    const choix = choisirOuverture("v-ouv", "origine");
    await vi.waitFor(() => expect(espion).toHaveBeenCalled());
    await proposerOuvertures("v-ouv");
    liberer();
    await choix;
    expect((await ouverturesDeLaVideo("v-ouv")).propositions.map((o) => o.titre)).toEqual(["Une liste qui aide"]);
  });
});
