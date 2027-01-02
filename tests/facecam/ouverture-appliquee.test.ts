/** X-33b, seconde demande : le choix refait la vidéo. Dépôts en mémoire, textes inventés, aucun appel. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const service = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");
const { entreesFacecamVides, lireEntreesFacecam } = await import("@/domaine/facecam");
const { ouvertureGardee } = await import("@/moteurs/montage-facecam/recalcul-coupes");
const { appliquerOperations } = await import("@/moteurs/montage-facecam/monteur/appliquer");

const MDP = "essai-ouverture-appliquee";
const VIDEO = "v-04";
const MOTS = Array.from({ length: 30 }, (_, i) => ({ mot: `mot${i}`, debutSec: i, finSec: i + 0.8 }));
const CHOIX = { id: "o1", premierMot: 10, dernierMot: 13, debutPriseSec: 10, finPriseSec: 13.8, debutMonteeSec: 10, phrase: "Une phrase essai.", titre: "Un titre" };

let deja = new Set<string>();
const versions = () => depots().versions.lister((v) => v.videoId === VIDEO);
const nouvelles = async () => (await versions()).filter((v) => !deja.has(v.id));

async function preparer() {
  await service.deposerJsonGz("essai/mots.json.gz", MOTS);
  const commande = await construireCommande(VIDEO);
  commande.entrees = { ...commande.entrees, facecam: { ...entreesFacecamVides(), transcriptionCle: "essai/mots.json.gz" } };
  await depots().versions.enregistrer({ id: "ver-ouv", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: new Date().toISOString(), majLe: new Date().toISOString() } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-ouv", statut: "prete" });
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
  await preparer();
});

describe("X-33b · le choix refait la vidéo", () => {
  it("éteint : aucune version", async () => {
    expect(await service.appliquerOuverture(VIDEO, CHOIX)).toEqual({});
    expect(await nouvelles()).toEqual([]);
  });

  it("double clic : UNE version, qui porte la phrase et son titre au début", async () => {
    await ecrireParametre("facecam.ouvertureForte", true);
    await Promise.all([service.appliquerOuverture(VIDEO, CHOIX), service.appliquerOuverture(VIDEO, CHOIX)]);
    const [v, ...reste] = await nouvelles();
    expect(reste).toEqual([]);
    const f = lireEntreesFacecam(v!.commande.entrees);
    expect(f.coupes.ouverture).toEqual({ debutSec: 10, finSec: 13.8, titre: "Un titre" });
    const titre = f.passages.filter((p) => p.id.startsWith("ouverture-"));
    expect(titre).toHaveLength(1);
    expect(titre[0]!.debutSec).toBeCloseTo(0, 1);
  });

  it("« garder mon début » : la phrase et son titre partent", async () => {
    await ecrireParametre("facecam.ouvertureForte", true);
    await service.appliquerOuverture(VIDEO, CHOIX);
    const [v] = await nouvelles();
    await depots().versions.enregistrer({ ...v!, statut: "prete" });
    await depots().videos.modifier(VIDEO, { versionChoisieId: v!.id, statut: "prete" });
    deja = new Set((await versions()).map((x) => x.id));
    await service.appliquerOuverture(VIDEO, "origine");
    const [w] = await nouvelles();
    const f = lireEntreesFacecam(w!.commande.entrees);
    expect(f.coupes.ouverture).toBeUndefined();
    expect(f.passages.filter((p) => p.id.startsWith("ouverture-"))).toEqual([]);
  });

  it("confirmation allumée : proposé, puis « Lancer » fabrique", async () => {
    await ecrireParametre("facecam.ouvertureForte", true);
    await ecrireParametre("facecam.chat.confirmation", true);
    expect(await service.appliquerOuverture(VIDEO, CHOIX)).toMatchObject({ propose: true });
    expect(await nouvelles()).toEqual([]);
    const p = (await service.filMonteur(VIDEO)).at(-1)!.proposition!;
    await service.lancerProposition(VIDEO, p.id);
    const [v] = await nouvelles();
    expect(lireEntreesFacecam(v!.commande.entrees).coupes.ouverture).toMatchObject({ debutSec: 10 });
  });

  it("une opération du monteur garde la phrase au début", () => {
    const facecam = { ...entreesFacecamVides(), coupes: { auto: [], retablies: [], ouverture: { debutSec: 10, finSec: 13.8, titre: "t" } } };
    const r = appliquerOperations({ facecam, reglages: { son: { bruitages: [] }, coupesDemandees: [], traces: [], cartesAuto: [] } as never }, [], { mots: [], dureePriseSec: 30, origine: "demande", nouvelId: (p) => p });
    expect(r.etat.facecam.coupes.ouverture).toEqual(facecam.coupes.ouverture);
  });

  it("coupes refaites : la phrase reste si quelque chose d'elle reste, sinon elle part et c'est dit", () => {
    const entrees = { ...entreesFacecamVides(), coupes: { auto: [], retablies: [], ouverture: { debutSec: 10, finSec: 13.8, titre: "t" } } };
    const etat = { sauts: [] as { brique: string; message: string }[] };
    const coupe = (debutSec: number, finSec: number) => [{ id: "s", type: "silence" as const, debutSec, finSec }];
    expect(ouvertureGardee(etat as never, entrees, coupe(9, 12), new Set(), [])).toEqual(entrees.coupes.ouverture);
    expect(etat.sauts).toEqual([]);
    expect(ouvertureGardee(etat as never, entrees, coupe(9, 14), new Set(), [])).toBeUndefined();
    ouvertureGardee(etat as never, entrees, coupe(9, 14), new Set(), []);
    expect(etat.sauts).toHaveLength(1);
  });
});
