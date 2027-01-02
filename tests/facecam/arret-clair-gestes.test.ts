/** Fiche B-06 : les trois gestes (service et actions). Dépôts en mémoire, moteur simulé, aucun réseau. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Travail, Video, VersionVideo } from "@/domaine/types";
import { BRIQUE_SANS_SOUS_TITRES, PHRASES_ARRET, type MotifArret } from "@/moteurs/montage-facecam/arret-clair";
import { etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { reessayerMiseEnTexte, livrerSansMontage, relancerHabillage } = await import("@/services/arret-clair-facecam");
const actions = await import("@/app/(studio)/videos/actions-facecam");

const MDP = "essai-arret-clair";
const VIDEO = "v-04";

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

const travailDe = async (id: string) => (await depots().travaux.obtenir(id))!;
const chaineDe = async (id: string) => (await travailDe(id)).parametres!.chaine as EtatChaine;

async function poserVersion(patch: Partial<VersionVideo> = {}): Promise<VersionVideo> {
  const commande = { ...(await construireCommande((await depots().videos.obtenir(VIDEO))!.id)), moteurId: "montage-facecam" };
  const modele = (await depots().versions.lister())[0];
  const version = { ...modele, id: "ver-b06", videoId: VIDEO, numero: 90, commande, travailId: "trav-b06", statut: "echec", ...patch } as VersionVideo;
  await depots().versions.enregistrer(version);
  await depots().videos.modifier(VIDEO, { versionChoisieId: version.id });
  return version;
}

async function poserArret(motif: MotifArret = "mise-en-texte", plus: Partial<EtatChaine> = {}): Promise<string> {
  await poserVersion();
  const chaine: EtatChaine = {
    ...etatChaineInitial(),
    travaux: { transcrire: { id: "x", statut: "echec", essais: 2, erreur: { code: "refuse", message: "panne", reessayable: false } } },
    echec: { brique: "transcrire", message: PHRASES_ARRET[motif], motif, reessayable: true },
    ...plus,
  };
  const travail: Travail = { id: "trav-b06", type: "fabrication", cibleId: VIDEO, versionId: "ver-b06", titre: "essai", statut: "echec", progression: 10, etapes: [], tentatives: 1, creeLe: "2026-01-01T00:00:00.000Z", modifieLe: "2026-01-01T00:00:00.000Z", estDemo: true, parametres: { chaine } } as unknown as Travail;
  await depots().travaux.enregistrer(travail);
  return travail.id;
}

describe("B-06 · réessayer et livrer sans montage", () => {
  it("« Livrer sans montage » : le même travail repart, la mise en texte n'est pas refaite", async () => {
    const id = await poserArret();
    expect(await livrerSansMontage(VIDEO)).toEqual({ travailId: id });
    const c = await chaineDe(id);
    expect(c.sansMontage).toBe(true);
    expect(c.travaux.transcrire?.statut).toBe("echec");
    expect(c.echec).toBeUndefined();
    expect((await travailDe(id)).statut).toBe("en_cours");
  });

  it("« Réessayer » retire un ancien choix et relance la mise en texte", async () => {
    const id = await poserArret("mise-en-texte", { sansMontage: true });
    await reessayerMiseEnTexte(VIDEO);
    const c = await chaineDe(id);
    expect(c.sansMontage).toBeUndefined();
    expect(c.travaux.transcrire).toBeUndefined();
  });

  it("une vidéo illisible ne peut pas être livrée", async () => {
    const id = await poserArret("illisible");
    await expect(livrerSansMontage(VIDEO)).rejects.toThrow("Cette vidéo ne peut pas être livrée : choisissez-en une autre.");
    expect((await travailDe(id)).statut).toBe("echec");
  });

  it.each([["reessayer", reessayerMiseEnTexte], ["livrer", livrerSansMontage]] as const)("deux clics (%s) : un seul identifiant, un seul départ", async (_n, geste) => {
    const id = await poserArret();
    const [a, b] = await Promise.all([geste(VIDEO), geste(VIDEO)]);
    expect(a).toEqual({ travailId: id });
    expect(b).toEqual({ travailId: id });
    expect((await travailDe(id)).tentatives).toBe(2);
  });

  it("vidéo d'un autre format, à la corbeille ou inconnue : introuvable ; sans arrêt : pas en échec", async () => {
    await poserArret();
    await depots().videos.modifier(VIDEO, { formatId: "avocat" });
    for (const geste of [reessayerMiseEnTexte, livrerSansMontage, relancerHabillage]) await expect(geste(VIDEO)).rejects.toMatchObject({ code: "INTROUVABLE" });
    await depots().videos.modifier(VIDEO, { formatId: "facecam", corbeilleLe: "2026-01-02T00:00:00.000Z" });
    await expect(livrerSansMontage(VIDEO)).rejects.toMatchObject({ code: "INTROUVABLE" });
    await expect(livrerSansMontage("inconnue")).rejects.toMatchObject({ code: "INTROUVABLE" });
    await depots().videos.modifier(VIDEO, { corbeilleLe: undefined });
    await depots().travaux.enregistrer({ ...(await travailDe("trav-b06")), parametres: {} });
    await expect(livrerSansMontage(VIDEO)).rejects.toMatchObject({ code: "PAS_EN_ECHEC" });
  });

  it("les actions rendent un résultat sérialisable", async () => {
    const id = await poserArret();
    expect(await actions.livrerSansMontageAction(VIDEO)).toEqual({ ok: true, donnees: { travailId: id } });
    await poserArret("illisible");
    expect((await actions.livrerSansMontageAction(VIDEO)).ok).toBe(false);
    expect((await actions.reessayerMiseEnTexteAction(VIDEO)).ok).toBe(true);
    expect((await actions.relancerHabillageAction(VIDEO)).ok).toBe(false);
  });
});

describe("B-06 · les actions d'écran", () => {
  it("les actions rendent un résultat sérialisable", async () => {
    const id = await poserArret();
    expect(await actions.livrerSansMontageAction(VIDEO)).toEqual({ ok: true, donnees: { travailId: id } });
    await poserArret("illisible");
    expect((await actions.livrerSansMontageAction(VIDEO)).ok).toBe(false);
    expect((await actions.reessayerMiseEnTexteAction(VIDEO)).ok).toBe(true);
    expect((await actions.relancerHabillageAction(VIDEO)).ok).toBe(false);
  });
});

describe("B-06 · relancer les sous-titres", () => {
  const sansSousTitres = () => poserVersion({ statut: "prete", projetMontage: { moteur: "montage-facecam", sauts: [{ brique: BRIQUE_SANS_SOUS_TITRES, message: "x" }] } } as Partial<VersionVideo>);

  it("une retouche aux entrées inchangées, une seule même à deux clics", async () => {
    const version = await sansSousTitres();
    const [a, b] = await Promise.all([relancerHabillage(VIDEO), relancerHabillage(VIDEO)]);
    expect(a).toEqual(b);
    const retouches = await depots().retouches.lister((r) => r.videoId === VIDEO && r.versionId === version.id);
    expect(retouches).toHaveLength(1);
    expect(retouches[0].consigne).toBe("Sous-titres relancés");
    const nouvelle = (await depots().versions.lister((v) => v.videoId === VIDEO && v.travailId === a.travailId))[0];
    expect(nouvelle.commande.entrees).toEqual(version.commande.entrees);
  });

  it("des sous-titres présents : rien à relancer", async () => {
    await poserVersion({ statut: "prete", projetMontage: { sauts: [] } } as Partial<VersionVideo>);
    await expect(relancerHabillage(VIDEO)).rejects.toMatchObject({ code: "RIEN_A_RELANCER" });
  });
});
