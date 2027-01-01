/** Compte rendu du montage : le service (fiche X-20). Dépôts en mémoire, aucun réseau. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { compteRenduDeLaVersion } = await import("@/services/compte-rendu-montage");

const MDP = "essai-compte-rendu";
const REGLAGE = "facecam.compteRendu";

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await ecrireParametre(REGLAGE, true);
});
afterEach(() => vi.restoreAllMocks());

const projet = { moteur: "montage-facecam", elements: [{ sorte: "carte", id: "a", debutSec: 3, etat: "pose" }] };

async function version(id: string, plus: Record<string, unknown> = {}, formatId = "facecam") {
  const date = new Date().toISOString();
  await depots().versions.enregistrer({ id, videoId: "v-cr", numero: 1, statut: "prete", choisie: true, commande: { formatId, entrees: {} }, projetMontage: projet, creeLe: date, modifieLe: date, ...plus } as never);
}
async function video() {
  const modele = (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: "v-cr", estDemo: false, formatId: "facecam", versionChoisieId: "ver-1" });
}

describe("service du compte rendu", () => {
  beforeEach(async () => {
    await video();
    await version("ver-1");
  });

  it("rend le compte rendu d'une version face caméra, sans rien enregistrer", async () => {
    const avant = JSON.stringify(await depots().versions.obtenir("ver-1"));
    const cr = await compteRenduDeLaVersion("ver-1");
    expect(cr?.ajoute).toEqual([{ sorte: "carte", libelle: "1 carte", instantsSec: [3] }]);
    expect(cr?.cout).toBeNull();
    expect(JSON.stringify(await depots().versions.obtenir("ver-1"))).toBe(avant);
  });

  it("réglage éteint : rien", async () => {
    await ecrireParametre(REGLAGE, false);
    expect(await compteRenduDeLaVersion("ver-1")).toBeNull();
  });

  it("version absente, autre format ou pas encore montée : rien", async () => {
    await version("ver-autre", {}, "carrousel");
    await version("ver-vide", { projetMontage: undefined });
    expect(await compteRenduDeLaVersion("ver-inconnue")).toBeNull();
    expect(await compteRenduDeLaVersion("ver-autre")).toBeNull();
    expect(await compteRenduDeLaVersion("ver-vide")).toBeNull();
  });

  it("sans session : refus", async () => {
    reinitialiserRequete();
    await expect(compteRenduDeLaVersion("ver-1")).rejects.toThrow();
  });

  it("le coût : vidéo finie seulement, jamais pendant une fabrication, et en panne rien", async () => {
    await ecrireParametre("facecam.coutNonBloquant", true);
    expect((await compteRenduDeLaVersion("ver-1"))?.cout).toBe("Cette vidéo n'a rien coûté.");
    await version("ver-2", { numero: 2, statut: "en_fabrication", choisie: false });
    expect((await compteRenduDeLaVersion("ver-1"))?.cout).toBeNull();
    await depots().versions.modifier("ver-2", { statut: "prete" });
    vi.spyOn(depots().depenses, "lister").mockRejectedValue(new Error("panne"));
    const cr = await compteRenduDeLaVersion("ver-1");
    expect(cr?.cout).toBeNull();
    expect(cr?.ajoute).toHaveLength(1);
  });
});
