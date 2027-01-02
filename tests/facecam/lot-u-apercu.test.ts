/** LOT-U · un aperçu n'est jamais pris pour une vraie fabrication. Dépôts en mémoire, `fetch` interdit. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StatutTravail, Travail, TypeTravail, Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, lancerFabricationConfirmee, maquetteRapide } = await import("@/services/fabrication");
const { versCarte } = await import("@/services/presentation");
const { vueFormatsFacecam } = await import("@/services/formats-facecam");
const { obtenirVideo } = await import("@/services/videos");
const relance = await import("@/services/relance-facecam");
const { historiqueVersions } = await import("@/services/retouche-chat/historique");
const { ecrireParametre } = await import("@/services/_commun");
const { MESSAGE_DISQUE_PLEIN } = await import("@/moteurs/montage-facecam/place-disque");
(await import("@/services/boucle-generation")).suspendreBoucleGeneration(true);

const MDP = "essai-lot-u-apercu";
const VIDEO = "v-04";
const plusTard = () => new Date(Date.now() + 60_000).toISOString();

async function travail(id: string, type: TypeTravail, statut: StatutTravail, plus: Partial<Travail> = {}) {
  const t = plusTard();
  await depots().travaux.enregistrer({ id, type, statut, cibleId: VIDEO, progression: 10, etapes: [], tentatives: 1, creeLe: t, modifieLe: t, estDemo: true, ...plus } as unknown as Travail);
}
const video = async () => (await depots().videos.obtenir(VIDEO))!;
const placePleine = { parametres: { chaine: { echec: { message: MESSAGE_DISQUE_PLEIN } } } };

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  for (const t of await depots().travaux.lister((x) => x.cibleId === VIDEO)) await depots().travaux.supprimer(t.id);
});

describe("la carte et la fiche", () => {
  it.each(["en_cours", "en_file", "echec"] as const)("aperçu « %s » : la carte ne dit rien, la fiche ne le suit pas", async (statut) => {
    await travail("trav-ap", "apercu", statut);
    expect((await versCarte(await video())).travail).toBeUndefined();
    expect((await obtenirVideo(VIDEO))!.travail).toBeFalsy();
  });

  it("un aperçu en route reste lisible à part, pour la page qui l'attend", async () => {
    await travail("trav-ap", "apercu", "en_cours");
    expect((await obtenirVideo(VIDEO))!.travailApercu?.id).toBe("trav-ap");
  });

  it("sans aperçu : la fabrication s'affiche comme avant, sans champ de plus", async () => {
    await travail("trav-fab", "fabrication", "en_file");
    expect((await versCarte(await video())).travail?.id).toBe("trav-fab");
    const d = (await obtenirVideo(VIDEO))!;
    expect(d.travail?.id).toBe("trav-fab");
    expect("travailApercu" in d).toBe(false);
  });
});

describe("les formats", () => {
  beforeEach(async () => {
    await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"] } as Partial<Video>);
    const commande = await construireCommande(VIDEO);
    await depots().versions.enregistrer({ id: "ver-u", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: plusTard(), modifieLe: plusTard() } as never);
    await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-u", statut: "prete" });
  });
  const etats = async () => (await vueFormatsFacecam(VIDEO)).pastilles.filter((p) => p.coche).map((p) => p.etat);

  it("un aperçu en route ne met aucun format « en cours »", async () => {
    const avant = await etats();
    await travail("trav-ap", "apercu", "en_cours");
    expect(await etats()).toEqual(avant);
  });
});

describe("la fabrication et la maquette", () => {
  it("un aperçu en route n'est pas « déjà en cours » : la vraie fabrication part", async () => {
    await travail("trav-ap", "apercu", "en_cours");
    expect((await lancerFabricationConfirmee(VIDEO, { confirme: true })).travailId).not.toBe("trav-ap");
  });

  it("une fabrication en route reste « déjà en cours »", async () => {
    await travail("trav-fab", "fabrication", "en_cours");
    expect((await lancerFabricationConfirmee(VIDEO, { confirme: true })).travailId).toBe("trav-fab");
  });

  it("la maquette rapide n'est pas refusée à cause d'un aperçu", async () => {
    await travail("trav-ap", "apercu", "en_cours");
    await expect(maquetteRapide(VIDEO)).resolves.toMatchObject({ versionId: expect.any(String) });
  });
});

describe("la relance", () => {
  beforeEach(async () => {
    await ecrireParametre("facecam.relanceAuto", true);
    await depots().videos.modifier(VIDEO, { versionChoisieId: undefined, statut: "brouillon" });
  });

  it("un aperçu plus récent ne fait pas abandonner l'attente d'un refus", async () => {
    await relance.noterAttente(VIDEO, "var-u", { code: "ALIGNEUR_ABSENT", message: "Pas de serveur." });
    await travail("trav-ap", "apercu", "en_cours");
    expect(await relance.attenteDeLaVideo(VIDEO)).not.toBeNull();
  });

  it("place : l'attente reste, notée même si un aperçu a suivi", async () => {
    await travail("trav-fab", "fabrication", "echec", { ...placePleine, creeLe: new Date(Date.now() - 1000).toISOString(), modifieLe: new Date().toISOString() });
    await travail("trav-ap", "apercu", "termine");
    await relance.relancerVideosEnAttente(Date.now());
    expect(await relance.attenteDeLaVideo(VIDEO)).toMatchObject({ genre: "place", travailId: "trav-fab" });
  });

  it("un aperçu arrêté faute de place n'est jamais noté ni relancé", async () => {
    await travail("trav-ap", "apercu", "echec", placePleine);
    await relance.relancerVideosEnAttente(Date.now() + 3_600_000);
    expect(await relance.attenteDeLaVideo(VIDEO)).toBeNull();
  });
});

describe("l'historique du chat", () => {
  it("ne liste pas une maquette", () => {
    const v = (id: string, numero: number, statut: string) => ({ id, videoId: "A", numero, statut, choisie: false, creeLe: "2027-01-01T00:00:00.000Z" }) as never;
    expect(historiqueVersions([v("APERCU", 0, "maquette"), v("V1", 1, "prete")], "A").map((x) => x.id)).toEqual(["V1"]);
  });
});

const { travailDejaParti } = await import("@/services/scripts");
const { listerTravaux, travauxDeLaCible } = await import("@/services/travaux");

describe("le second « oui » voyant et l'accueil", () => {
  it.each(["en_cours", "en_file"] as const)("aperçu « %s » : aucun travail n'est « déjà parti »", async (statut) => {
    await travail("trav-ap", "apercu", statut);
    expect(await travailDejaParti(VIDEO)).toBe(false);
    await travail("trav-fab", "fabrication", statut);
    expect(await travailDejaParti(VIDEO)).toBe(true);
  });

  it.each(["en_cours", "en_file", "echec"] as const)("aperçu « %s » : absent de la liste « en cours » de l'accueil, gardé pour la vidéo", async (statut) => {
    await travail("trav-ap", "apercu", statut);
    await travail("trav-fab", "fabrication", "en_cours");
    const accueil = (await listerTravaux()).map((t) => t.id);
    expect(accueil).toContain("trav-fab");
    expect(accueil).not.toContain("trav-ap");
    expect((await travauxDeLaCible(VIDEO)).map((t) => t.id)).toContain("trav-ap");
  });
});
