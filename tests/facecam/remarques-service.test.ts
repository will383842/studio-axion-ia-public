/** X-19b : le carnet côté serveur. Dépôts en mémoire, textes inventés. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const { ajouterRemarque, listerRemarques, modifierRemarque, retirerRemarque } = await import("@/services/remarques-facecam");

const MDP = "essai-remarques";
const REGLAGES = ["facecam.retours", "facecam.ecranUnique", "facecam.chat.confirmation"];
const CLE = "facecam.remarques.v-rem";
const coupe = { id: "c1", type: "silence", debutSec: 10, finSec: 15 };

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
async function version(id: string, coupes: unknown[] = [], videoId = "v-rem") {
  const date = new Date().toISOString();
  await depots().versions.enregistrer({ id, videoId, numero: 1, statut: "prete", choisie: true, commande: { formatId: "facecam", entrees: { facecam: { coupes: { auto: coupes, retablies: [] } } } }, creeLe: date, modifieLe: date } as never);
}
async function video(plus: Record<string, unknown> = {}) {
  const modele = (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: "v-rem", estDemo: false, formatId: "facecam", versionChoisieId: "ver-1", ...plus } as never);
}
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  for (const r of REGLAGES) await ecrireParametre(r, true);
  await version("ver-1");
  await video();
});
afterEach(() => vi.restoreAllMocks());

const ajouter = (texte = "Plus de lumière ici", dansMontageSec = 40, versionId = "ver-1") => ajouterRemarque("v-rem", { versionId, dansMontageSec, texte });

describe("X-19b · le service des remarques", () => {
  it("posée en regardant une autre version que la courante : le bon instant de la prise", async () => {
    await version("ver-2", [coupe]);
    const [r] = await ajouter("Ici", 35, "ver-2");
    expect(r).toMatchObject({ dansPriseSec: 40, dansMontageSec: 35, etat: "a_envoyer", place: { sec: 40 } });
  });
  it("la place suit les coupes de la version courante, et dit un passage retiré", async () => {
    await ajouter();
    await version("ver-1", [coupe]);
    expect((await listerRemarques("v-rem"))[0].place).toEqual({ sec: 35 });
    await version("ver-1", [{ ...coupe, debutSec: 38, finSec: 42 }]);
    expect((await listerRemarques("v-rem"))[0]).toMatchObject({ texte: "Plus de lumière ici", place: { retire: true } });
  });
  it("version inconnue ou d'une autre vidéo : refus", async () => {
    await version("ver-autre", [], "v-autre");
    await expect(ajouter("x", 1, "ver-autre")).rejects.toThrow();
    await expect(ajouter("x", 1, "ver-absente")).rejects.toThrow();
    await expect(ajouter("x", -1)).rejects.toThrow();
  });
  it("deux ajouts ensemble : deux remarques", async () => {
    await Promise.all([ajouter("une"), ajouter("deux")]);
    expect(await listerRemarques("v-rem")).toHaveLength(2);
  });
  it("modifier et retirer ; une envoyée ne se modifie plus mais se retire", async () => {
    const [r] = await ajouter();
    expect((await modifierRemarque("v-rem", r.id, "Moins fort"))[0].texte).toBe("Moins fort");
    await ecrireParametre(CLE, (await lireParametre<object[]>(CLE, [])).map((x) => ({ ...x, etat: "envoyee" })));
    await expect(modifierRemarque("v-rem", r.id, "Autre")).rejects.toThrow("déjà envoyée");
    expect(await retirerRemarque("v-rem", r.id)).toEqual([]);
  });
  it("30 à envoyer au plus ; 120 gardées, les envoyées les plus anciennes partent", async () => {
    const base = { versionId: "ver-1", dansPriseSec: 1, dansMontageSec: 1, texte: "t", creeLe: "2026-10-01T10:00:00.000Z" };
    await ecrireParametre(CLE, Array.from({ length: 30 }, (_, i) => ({ ...base, id: `a${i}`, etat: "a_envoyer" })));
    await expect(ajouter()).rejects.toThrow("30");
    await ecrireParametre(CLE, Array.from({ length: 120 }, (_, i) => ({ ...base, id: `e${i}`, etat: "envoyee" })));
    const apres = await ajouter();
    expect(apres).toHaveLength(120);
    expect(apres[0].id).toBe("e1");
    expect(apres.at(-1)!.etat).toBe("a_envoyer");
  });
  it("une liste illisible n'est pas écrasée", async () => {
    await ecrireParametre(CLE, { pas: "une liste" });
    await expect(ajouter()).rejects.toThrow("illisible");
    expect(await lireParametre(CLE, null)).toEqual({ pas: "une liste" });
  });
  it.each([
    ["retours éteint", async () => ecrireParametre("facecam.retours", false)],
    ["écran unique éteint", async () => ecrireParametre("facecam.ecranUnique", false)],
    ["confirmation éteinte", async () => ecrireParametre("facecam.chat.confirmation", false)],
    ["sans session", async () => reinitialiserRequete()],
    ["autre format", async () => video({ formatId: "image-video" })],
    ["à la corbeille", async () => video({ corbeilleLe: new Date().toISOString() })],
  ])("%s : refus, rien d'écrit", async (_nom, casser) => {
    await casser();
    await expect(ajouter()).rejects.toThrow();
    await expect(listerRemarques("v-rem")).rejects.toThrow();
    expect(await lireParametre(CLE, null)).toBeNull();
  });
});
