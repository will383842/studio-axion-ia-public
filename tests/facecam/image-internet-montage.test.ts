/** Fiche X-25b, seconde demande : l'image acceptée entre dans la vidéo. Dépôts en mémoire, rendu doublé, textes inventés. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

const proposer = vi.fn();
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const retoucher = vi.fn();
const panne = { captures: false };
vi.mock("@/services/fabrication", async (original) => ({ ...(await original<object>()), lancerRetouche: (...a: unknown[]) => retoucher(...a) }));
vi.mock("@/services/monteur-facecam", async (original) => ({
  ...(await original<object>()),
  poserImageAcceptee: async (...a: unknown[]) => { proposer(...a); return { phrase: "Image acceptée : il reste à appuyer sur « Lancer »." }; },
  motsDeLaPrise: async () => ({ mots: "un deux trois quatre cinq six sept huit neuf dix onze douze".split(" ").map((mot, i) => ({ mot, debutSec: i, finSec: i + 0.9 })), dureePriseSec: 12 }),
}));
vi.mock("@/services/captures-facecam", async (original) => ({
  ...(await original<object>()),
  capturesPourVideo: async () => {
    if (panne.captures) throw new Error("panne");
    return [{ id: "a", cle: "captures/a.png", largeur: 100, hauteur: 200 }];
  },
}));
vi.mock("@/services/capacites-conteneurs", async (original) => ({ ...(await original<object>()), capacitesDisponibles: async (n: string[]) => n.map(() => ({ etat: "disponible" })) }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { capturesDuMontage } = await import("@/services/facecam-branchements");
const { poserImage } = await import("@/services/pose-image-facecam");

const MDP = "essai-image";
const image = (id: string, etat: string, oui?: boolean) => ({
  id, etat, cle: `facecam/v-img/internet/${id}.jpg`, largeur: 1600, hauteur: 900,
  preuve: { source: "pexels", page: "https://www.pexels.com/photo/1/", licence: "libre", adresseLicence: "https://www.pexels.com/license/", empreinte: "e", conditionsLuesLe: "2027-01-01", recueLe: new Date().toISOString(), auteur: "Auteur inventé" },
  ...(oui !== undefined ? { reponse: { oui, le: new Date().toISOString() } } : {}),
});

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await ecrireParametre("facecam.imagesInternet", true);
  await ecrireParametre("facecam.chat.confirmation", false);
  panne.captures = false;
  retoucher.mockReset().mockImplementation(async () => ({ retoucheId: "r", travailId: "t" }));
  const date = new Date().toISOString();
  await depots().versions.enregistrer({ id: "ver-1", videoId: "v-img", numero: 1, statut: "prete", choisie: true, commande: { formatId: "facecam", entrees: {} }, creeLe: date, modifieLe: date } as never);
  const modele = (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: "v-img", estDemo: false, formatId: "facecam", versionChoisieId: "ver-1", entrees: { facecamImagesInternet: [image("oui", "acceptee", true), image("attente", "en-attente"), image("non", "refusee", false)] } });
});

describe("X-25b · la liste du montage", () => {
  it("vos captures, puis les images avec votre oui seulement", async () => {
    expect((await capturesDuMontage("v-img")).map((c) => c.id)).toEqual(["a", "internet-oui"]);
  });

  it("éteint : la liste sans image d'Internet est identique", async () => {
    await ecrireParametre("facecam.imagesInternet", false);
    expect(await capturesDuMontage("v-img")).toEqual([{ id: "a", cle: "captures/a.png", largeur: 100, hauteur: 200 }]);
  });

  it("une des deux lectures en panne n'efface pas l'autre", async () => {
    panne.captures = true;
    expect((await capturesDuMontage("v-img")).map((c) => c.id)).toEqual(["internet-oui"]);
    await ecrireParametre("facecam.imagesInternet", false);
    await expect(capturesDuMontage("v-img")).rejects.toThrow("panne");
  });
});

describe("X-25b · le oui pose l'image", () => {
  it("au moment demandé : une nouvelle version avec la carte « écran en grand »", async () => {
    expect(await poserImage("v-img", "oui", 3)).toContain("0:03");
    expect(retoucher).toHaveBeenCalledTimes(1);
    const options = retoucher.mock.calls[0][3] as { entrees: { facecam: { passages: { debutSec: number; expliquer: unknown }[] } } };
    expect(options.entrees.facecam.passages).toMatchObject([{ debutSec: 3, expliquer: { sorte: "ecran-en-grand", captureId: "internet-oui" } }]);
  });

  it("sans son oui, ou d'une autre vidéo : refus, rien ne part", async () => {
    for (const id of ["attente", "non", "inconnue"]) await expect(poserImage("v-img", id, 3)).rejects.toThrow();
    await expect(poserImage("v-04", "oui", 3)).rejects.toThrow();
    expect(retoucher).not.toHaveBeenCalled();
  });

  it("jamais avant la première version, ni sans instant", async () => {
    expect(await poserImage("v-img", "oui")).toContain("Où ?");
    const video = (await depots().videos.obtenir("v-img"))!;
    await depots().videos.enregistrer({ ...video, versionChoisieId: undefined });
    expect(await poserImage("v-img", "oui", 3)).toContain("première version");
    expect(retoucher).not.toHaveBeenCalled();
  });

  it("confirmation allumée : rien n'est fabriqué sans « Lancer », et c'est dit", async () => {
    await ecrireParametre("facecam.chat.confirmation", true);
    // Une seule pose : la carte écrit la même proposition que le chat ; rien ne part avant « Lancer ».
    expect(await poserImage("v-img", "oui", 3)).toBe("Image acceptée : il reste à appuyer sur « Lancer ».");
    expect(proposer).toHaveBeenCalledWith("v-img", "oui", 3);
    expect(retoucher).not.toHaveBeenCalled();
  });

  it("éteint : refus", async () => {
    await ecrireParametre("facecam.imagesInternet", false);
    await expect(poserImage("v-img", "oui", 3)).rejects.toThrow();
    expect(retoucher).not.toHaveBeenCalled();
  });
});
