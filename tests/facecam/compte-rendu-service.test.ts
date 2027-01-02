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
const { ecrireStyle } = await import("@/services/style-facecam");
const { STYLE_NEUTRE } = await import("@/domaine/facecam-style");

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

  it("le coût est celui qu'on lui donne, sans calcul ; sans lui, rien", async () => {
    expect((await compteRenduDeLaVersion("ver-1", "Coût non connu."))?.cout).toBe("Coût non connu.");
    expect((await compteRenduDeLaVersion("ver-1"))?.cout).toBeNull();
  });
});

describe("X-35 · le rythme, au service", () => {
  const long = { moteur: "montage-facecam", plans: [{ debutSec: 0, finSec: 12, cadre: {} }], elements: [{ sorte: "sous-titres", id: "st", debutSec: 0, etat: "pose" }] };
  const commande = (plans: Record<string, unknown>) => ({ formatId: "facecam", entrees: {}, styles: { styleVerrouille: { ...STYLE_NEUTRE, plans: { ...STYLE_NEUTRE.plans, ...plans } } } });

  beforeEach(video);

  it("éteint : rien à surveiller ; allumé : l'écart est dit", async () => {
    await version("ver-1", { projetMontage: long, commande: commande({}) });
    expect((await compteRenduDeLaVersion("ver-1"))?.aSurveiller).toEqual([]);
    await ecrireParametre("facecam.rythmeControle", true);
    expect((await compteRenduDeLaVersion("ver-1"))?.aSurveiller).toHaveLength(1);
  });

  it("le style figé de la version juge, jamais le style d'aujourd'hui", async () => {
    await ecrireParametre("facecam.rythmeControle", true);
    await version("ver-1", { projetMontage: long, commande: commande({ auBonMoment: true, plusieurs: false }) });
    const avant = (await compteRenduDeLaVersion("ver-1"))?.aSurveiller;
    await ecrireStyle(structuredClone(STYLE_NEUTRE), 0);
    expect([avant, (await compteRenduDeLaVersion("ver-1"))?.aSurveiller]).toEqual([[], []]);
  });
});
