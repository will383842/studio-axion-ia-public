/** LOT-Q2 · relecture payante sans oui, ouverture seulement proposée, titre non posé. Dépôts en mémoire, aucun appel. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, lancerRetouche } = await import("@/services/fabrication");
const service = await import("@/services/monteur-facecam");
const { choisirOuverture } = await import("@/services/ouverture-facecam");
const { ecrireParametre } = await import("@/services/_commun");
const { entreesFacecamVides } = await import("@/domaine/facecam");
const { avecRelectureDemandee, relectureDemandee } = await import("@/moteurs/montage-facecam/relecture-deux-passes");

const MDP = "essai-lot-q2";
const VIDEO = "v-04";
const MOTS = Array.from({ length: 30 }, (_, i) => ({ mot: `mot${i}`, debutSec: i, finSec: i + 0.8 }));
const CHOIX = { id: "o1", premierMot: 10, dernierMot: 13, debutPriseSec: 10, finPriseSec: 13.8, debutMonteeSec: 10, phrase: "Une phrase essai.", titre: "Un titre" };

let deja = new Set<string>();
const versions = () => depots().versions.lister((v) => v.videoId === VIDEO);
const nouvelles = async () => (await versions()).filter((v) => !deja.has(v.id));

async function preparer(change: (e: Record<string, unknown>) => Record<string, unknown> = (e) => e) {
  await service.deposerJsonGz("essai/mots.json.gz", MOTS);
  const commande = await construireCommande(VIDEO);
  commande.entrees = change({ ...commande.entrees, facecam: { ...entreesFacecamVides(), transcriptionCle: "essai/mots.json.gz" } });
  await depots().versions.enregistrer({ id: "ver-q2", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: new Date().toISOString(), majLe: new Date().toISOString() } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-q2", statut: "prete" });
  deja = new Set((await versions()).map((v) => v.id));
}

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("une relecture ne se repaie pas sans un nouveau oui", () => {
  it("une retouche qui recopie les entrées (rythme, logos…) ôte la marque", async () => {
    await preparer(avecRelectureDemandee);
    await lancerRetouche(VIDEO, [], "Rythme changé");
    const [v] = await nouvelles();
    expect(relectureDemandee(v!.commande.entrees)).toBe(false);
  });

  it("des entrées recopiées par l'appelant l'ôtent aussi", async () => {
    await preparer(avecRelectureDemandee);
    const e = (await depots().versions.obtenir("ver-q2"))!.commande.entrees!;
    await lancerRetouche(VIDEO, [], "Version complète", { entrees: { ...e } });
    const [v] = await nouvelles();
    expect(relectureDemandee(v!.commande.entrees)).toBe(false);
  });

  it("demandée : la marque part avec la version", async () => {
    await preparer();
    const e = (await depots().versions.obtenir("ver-q2"))!.commande.entrees!;
    await lancerRetouche(VIDEO, [], "Relire", { entrees: avecRelectureDemandee(e), relecture: true });
    const [v] = await nouvelles();
    expect(relectureDemandee(v!.commande.entrees)).toBe(true);
  });
});

describe("l'ouverture seulement proposée n'est pas rangée comme choisie", () => {
  const ranger = async (choix = CHOIX) => {
    const video = (await depots().videos.obtenir(VIDEO))!;
    await depots().videos.enregistrer({ ...video, entrees: { facecamOuvertures: { versionId: "ver-q2", propositions: [choix], choisie: null } } });
  };

  it("confirmation allumée : « Lancer » n'a pas encore été touché", async () => {
    await ecrireParametre("facecam.ouvertureForte", true);
    await ecrireParametre("facecam.chat.confirmation", true);
    await preparer();
    await ranger();
    expect((await choisirOuverture(VIDEO, "o1")).choisie).toBeNull();
    expect((await depots().videos.obtenir(VIDEO))!.entrees).toMatchObject({ facecamOuvertures: { choisie: null } });
    expect(await nouvelles()).toEqual([]);
  });

  it("confirmation éteinte : le titre non posé est dit à l'écran", async () => {
    await ecrireParametre("facecam.ouvertureForte", true);
    // Aucun mot entier dans le passage : le titre ne se pose pas.
    await preparer();
    await ranger({ ...CHOIX, debutPriseSec: 10.2, finPriseSec: 10.6 });
    const vue = await choisirOuverture(VIDEO, "o1");
    expect(vue.choisie).toBe("o1");
    expect(vue.phrase).toContain("je n'ai pas posé de titre");
  });
});
