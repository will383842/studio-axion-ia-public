/** X-21 · La liste des versions : le service et ses actions. Dépôts en mémoire, aucun réseau. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const svc = await import("@/services/versions-facecam");
const videos = await import("@/services/videos");
const actions = await import("@/app/(studio)/videos/actions-facecam");

const MDP = "essai-versions";
const VIDEO = "v-vf";
const id = (n: number) => `vf-${n}`;
const date = (n: number) => `2026-12-0${(n % 9) + 1}T10:00:00.000Z`;

const carte = (k: number) => ({ sorte: "carte", id: `c${k}`, debutSec: k * 5, finSec: k * 5 + 2, etat: "pose" });
const projet = (cartes: number) => ({ moteur: "montage-facecam", elements: Array.from({ length: cartes }, (_, k) => carte(k + 1)), reprise: { dureeSec: 40 } });

async function version(numero: number, e: { parent?: number; cartes?: number; statut?: string; note?: string; plus?: Record<string, unknown> } = {}) {
  const statut = e.statut ?? "prete";
  await depots().versions.enregistrer({
    id: id(numero), videoId: VIDEO, numero, statut, choisie: false, creeLe: date(numero), modifieLe: date(numero),
    ...(e.parent ? { parentVersionId: id(e.parent) } : {}), ...(e.note ? { noteRetouche: e.note } : {}),
    commande: { versionContrat: 2, moteurId: "montage-facecam", videoId: VIDEO, formatId: "facecam", langue: "fr-FR", ratios: ["9:16"], styles: {}, plans: [], entrees: {} },
    ...(statut === "prete" ? { projetMontage: projet(e.cartes ?? 0) } : {}),
    ...e.plus,
  } as never);
  if (statut !== "prete") return;
  await depots().fichiers.enregistrer({ id: `fic-${numero}`, cleStockage: `studio/test/vf/${numero}.mp4`, nom: "a.mp4", mime: "video/mp4", taille: 1, origine: "genere", statut: "pret", creeLe: date(numero), modifieLe: date(numero) } as never);
  await depots().sorties.enregistrer({ id: `sor-${numero}`, videoId: VIDEO, versionId: id(numero), ratio: "9:16", fichierId: `fic-${numero}`, dureeSec: 30 + numero, creeLe: date(numero), modifieLe: date(numero) } as never);
}
async function video(choisie: number, plus: Record<string, unknown> = {}) {
  const modele = (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: VIDEO, estDemo: false, formatId: "facecam", versionChoisieId: id(choisie), corbeilleLe: undefined, etapeEditoriale: "a_publier", ...plus } as never);
}
/** V1 à V4 ; V3 part de V1 et V4 de V2. */
async function quatre(choisie = 4) {
  await video(choisie);
  await version(1, { cartes: 1 });
  await version(2, { parent: 1, cartes: 4 });
  await version(3, { parent: 1, cartes: 2 });
  await version(4, { parent: 2, cartes: 4, note: "Titre changé" });
}
const ligne = async (n: number) => (await svc.versionsDeLaVideo(VIDEO)).lignes.find((l) => l.numero === n)!;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  vi.restoreAllMocks();
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
});

describe("versionsDeLaVideo", () => {
  it("la plus récente d'abord, chacune comparée à son parent", async () => {
    await quatre();
    const { lignes, enFabrication, publiee } = await svc.versionsDeLaVideo(VIDEO);
    expect(lignes.map((l) => l.numero)).toEqual([4, 3, 2, 1]);
    expect({ enFabrication, publiee }).toEqual({ enFabrication: false, publiee: false });
    // V3 vient de V1 (1 carte), pas de V2 (4 cartes).
    expect((await ligne(3)).changements).toEqual(["1 carte en plus"]);
    expect((await ligne(3)).parentNumero).toBe(1);
    expect((await ligne(2)).changements).toEqual(["3 cartes en plus"]);
    expect((await ligne(1)).changements).toEqual(["Première version"]);
    expect((await ligne(4)).changements).toEqual(["Titre changé"]);
    expect(await ligne(4)).toMatchObject({ choisie: true, refus: null, dureeSec: 34 });
  });
  it("trois changements au plus, puis le nombre des autres", async () => {
    await video(2);
    await version(1);
    await version(2, { parent: 1, cartes: 1, plus: { commande: { formatId: "facecam", entrees: { facecam: { image: { couleurs: "plus", lumiere: "plus", mine: "plus", dents: "plus" } } } } } });
    const l = await ligne(2);
    expect(l.changements).toHaveLength(3);
    expect(l.autres).toBeGreaterThan(0);
  });
  it("rien de changé et aucune note : « Détail non connu. »", async () => {
    await video(2);
    await version(1);
    await version(2, { parent: 1 });
    expect((await ligne(2)).changements).toEqual(["Détail non connu."]);
  });
  it("une version ratée ou en fabrication dit pourquoi ; un aperçu n'entre jamais", async () => {
    await quatre();
    await version(5, { parent: 4, statut: "en_fabrication" });
    await version(0, { statut: "maquette" });
    await version(6, { statut: "echec" });
    const r = await svc.versionsDeLaVideo(VIDEO);
    expect(r.lignes.map((l) => l.numero)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(r.enFabrication).toBe(true);
    expect((await ligne(5)).refus).toContain("en fabrication");
    expect((await ligne(6)).refus).toContain("pas été terminée");
  });
  it("une version illisible ne vide pas la liste", async () => {
    await quatre();
    await version(3, { parent: 1, plus: { commande: null } });
    const r = await svc.versionsDeLaVideo(VIDEO);
    expect(r.lignes).toHaveLength(4);
    expect((await ligne(3)).changements).toEqual(["Détail non connu."]);
    expect((await ligne(2)).changements).toEqual(["3 cartes en plus"]);
  });
  it("trente versions : dix calculées, les autres à la demande", async () => {
    await video(30);
    await version(1);
    for (let n = 2; n <= 30; n++) await version(n, { parent: n - 1, cartes: n });
    const courte = await svc.versionsDeLaVideo(VIDEO);
    expect(courte.lignes).toHaveLength(30);
    expect(courte.lignes.filter((l) => l.changements.length)).toHaveLength(10);
    const longue = await svc.versionsDeLaVideo(VIDEO, { toutes: true });
    expect(longue.lignes.every((l) => l.changements.length)).toBe(true);
  });
  it("vidéo publiée : dit", async () => {
    await quatre();
    await video(4, { etapeEditoriale: "publiee" });
    expect((await svc.versionsDeLaVideo(VIDEO)).publiee).toBe(true);
  });
  it("sans session, autre format, corbeille ou absente : refus", async () => {
    await quatre();
    await video(4, { formatId: "avocat" });
    await expect(svc.versionsDeLaVideo(VIDEO)).rejects.toThrow();
    await video(4, { corbeilleLe: date(1) });
    await expect(svc.versionsDeLaVideo(VIDEO)).rejects.toThrow();
    await expect(svc.versionsDeLaVideo("inconnue")).rejects.toThrow();
    await video(4);
    reinitialiserRequete();
    await expect(svc.versionsDeLaVideo(VIDEO)).rejects.toThrow();
    await expect(svc.lectureDeLaVersion(VIDEO, id(2))).rejects.toThrow();
    await expect(svc.revenirAVersion(VIDEO, id(2))).rejects.toThrow();
  });
});

describe("regarder et revenir", () => {
  it("« Regarder » donne le fichier de CETTE version et ne change rien", async () => {
    await quatre();
    const choisir = vi.spyOn(videos, "choisirVersion");
    // Le stockage simulé rend une même adresse de démonstration : on vérifie quel fichier est demandé.
    const fichiers = vi.spyOn(depots().fichiers, "obtenir");
    const r = await svc.lectureDeLaVersion(VIDEO, id(2));
    expect(r.numero).toBe(2);
    expect(r.adresse).toBeTruthy();
    expect(fichiers.mock.calls.map((c) => c[0])).toEqual(["fic-2"]);
    expect(choisir).not.toHaveBeenCalled();
    expect((await depots().videos.obtenir(VIDEO))!.versionChoisieId).toBe(id(4));
  });
  it("ratée, aperçu, sans fichier, ou d'une autre vidéo : refus partout", async () => {
    await quatre();
    await version(5, { statut: "echec" });
    await version(0, { statut: "maquette" });
    await version(6);
    await depots().sorties.supprimer("sor-6");
    await depots().versions.enregistrer({ ...(await depots().versions.obtenir(id(1)))!, id: "ailleurs", videoId: "autre" });
    for (const v of [id(5), id(0), id(6), "ailleurs"]) await expect(svc.lectureDeLaVersion(VIDEO, v)).rejects.toThrow();
    for (const v of [id(5), id(0), "ailleurs"]) await expect(svc.revenirAVersion(VIDEO, v)).rejects.toThrow();
  });
  it("revenir n'efface rien : quatre versions, mêmes fichiers", async () => {
    await quatre();
    const compter = async () => [(await depots().versions.lister((v) => v.videoId === VIDEO)).length, (await depots().fichiers.lister()).length, (await depots().sorties.lister((s) => s.videoId === VIDEO)).length];
    const avant = await compter();
    const r = await svc.revenirAVersion(VIDEO, id(2));
    expect(r).toEqual({ numero: 2, phrase: "La version 2 est la vidéo choisie. Vos prochaines modifications partiront de la version 2." });
    expect(await compter()).toEqual(avant);
    expect((await depots().videos.obtenir(VIDEO))!.versionChoisieId).toBe(id(2));
    expect((await ligne(2)).choisie).toBe(true);
  });
  it("retour à V2 puis une modification : V5, fille de V2", async () => {
    await quatre();
    // Vidéo de démonstration : le moteur accepte la retouche sans la chaîne réelle.
    await video(4, { estDemo: true });
    await svc.revenirAVersion(VIDEO, id(2));
    const { retoucherImage } = await import("@/services/monteur-facecam");
    await retoucherImage(VIDEO, { couleurs: "plus" }, { garder: false });
    const neuve = (await depots().versions.lister((v) => v.videoId === VIDEO)).find((v) => v.numero === 5);
    expect(neuve?.parentVersionId).toBe(id(2));
  });
  it("pendant une fabrication, la phrase ne promet pas d'où part la suite", async () => {
    await quatre();
    await version(5, { parent: 4, statut: "en_fabrication" });
    const { phrase } = await svc.revenirAVersion(VIDEO, id(2));
    expect(phrase).not.toContain("partiront de la version 2");
    expect(phrase).toContain("elle prendra la place à la fin");
  });
  it("vidéo déjà publiée : elle ne change pas", async () => {
    await quatre();
    await video(4, { etapeEditoriale: "publiee" });
    expect((await svc.revenirAVersion(VIDEO, id(2))).phrase).toContain("La vidéo déjà publiée ne change pas.");
  });
});

describe("actions", () => {
  it("rendent un Resultat, réussi ou non", async () => {
    await quatre();
    const liste = await actions.versionsDeLaVideoAction(VIDEO);
    expect(liste.ok && liste.donnees.lignes).toHaveLength(4);
    const lu = await actions.lectureDeLaVersionAction(VIDEO, id(2));
    expect(lu.ok && lu.donnees.numero).toBe(2);
    expect((await actions.revenirAVersionAction(VIDEO, id(2))).ok).toBe(true);
    expect((await actions.revenirAVersionAction(VIDEO, "inconnue")).ok).toBe(false);
  });
});
