/**
 * Fiche X-25a : le service des images d'internet. Dépôts en mémoire ; banques, DNS, stockage et contrôle de l'aligneur
 * remplacés par des faux (aucun réseau).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DemandeFacecam, FournisseurFacecam } from "@/fournisseurs/facecam";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "203.0.113.7", family: 4 }] }));

const objets = new Map<string, Uint8Array>();
let panneEffacement = false;
const stockage = {
  urlLecture: async (cle: string) => `https://stockage.invalid/${cle}`,
  urlLectureDuree: async (cle: string) => `https://stockage.invalid/${cle}`,
  urlDepotDuree: async (cle: string) => `https://stockage.invalid/${cle}`,
  supprimer: async (cle: string) => {
    if (panneEffacement) throw new Error("stockage en panne");
    objets.delete(cle);
  },
};
vi.mock("@/services/_commun", async (original) => {
  const reel = await original<typeof import("@/services/_commun")>();
  return { ...reel, fournisseur: async (type: Parameters<typeof reel.fournisseur>[0]) => (type === "stockage" ? stockage : reel.fournisseur(type)) };
});

/** Faux contrôle de l'aligneur : ce qu'il rendra, et les demandes reçues. */
let controle: Record<string, unknown> | "en-cours" | "absent";
const demandes: DemandeFacecam[] = [];
vi.mock("@/fournisseurs/facecam", async (original) => {
  const etat = () => {
    if (controle === "en-cours") return { statut: "en_cours" as const, progression: 10 };
    if (controle === "absent") return { statut: "echec" as const, erreur: { code: "non-implemente" as const, reessayable: false, message: "absent" } };
    return { statut: "termine" as const, resultat: controle };
  };
  const faux = {
    id: "simulation",
    mode: "simulation",
    soumettre: async (_r: string, d: DemandeFacecam) => {
      demandes.push(d);
      if (controle !== "absent") objets.set((d.parametres as { cles: { image: string } }).cles.image, new Uint8Array([9]));
      return etat();
    },
    suivre: async () => etat(),
  } as unknown as FournisseurFacecam;
  return { ...(await original<typeof import("@/fournisseurs/facecam")>()), fournisseurFacecam: () => faux };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { CONDITIONS_LUES_LE, viderCacheRecherches } = await import("@/fournisseurs/illustration/images-libres");
const service = await import("@/services/images-internet");
const { imageUtilisable } = await import("@/domaine/images-internet");

const MDP = "essai-images-internet";
const VIDEO = "v-04";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const OK = { ok: true, visages: 0, largeur: 1880, hauteur: 1253, sha256: "a".repeat(64) };
const appels: string[] = [];
let reponseImage: () => Response;
let reponseBanque: (url: string) => Response;

const photo = (id: number) => ({ id, width: 4000, height: 3000, url: `https://www.pexels.com/photo/${id}/`, photographer: "inventé", src: { large2x: `https://images.pexels.com/photos/${id}.jpeg` } });

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", entrees: {}, corbeilleLe: undefined });
  await ecrireParametre("facecam.imagesInternet", true);
  objets.clear();
  demandes.length = 0;
  appels.length = 0;
  panneEffacement = false;
  controle = OK;
  CONDITIONS_LUES_LE.pexels = "2027-01-01";
  CONDITIONS_LUES_LE.pixabay = "";
  viderCacheRecherches();
  vi.stubEnv("PEXELS_API_KEY", "cle-pexels-essai");
  vi.stubEnv("PIXABAY_API_KEY", "cle-pixabay-essai");
  reponseImage = () => new Response(JPEG);
  reponseBanque = () => new Response(JSON.stringify({ photos: [1, 2, 3, 4, 5].map(photo) }));
  vi.stubGlobal("fetch", async (entree: string | URL, i?: { method?: string; body?: Uint8Array }) => {
    const url = String(entree);
    if (url.startsWith("https://stockage.invalid/")) {
      objets.set(url.slice("https://stockage.invalid/".length), i?.body ?? new Uint8Array());
      return new Response(null);
    }
    appels.push(url);
    return url.startsWith("https://api.pexels.com/") || url.startsWith("https://pixabay.com/api/") ? reponseBanque(url) : reponseImage();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const chercher = () => service.chercherImages(VIDEO, "bureau lumineux");
const deposees = () => [...objets.keys()];

describe("refus avant tout appel", () => {
  it("éteint, sans session, autre format, corbeille, mots refusés", async () => {
    await ecrireParametre("facecam.imagesInternet", false);
    await expect(chercher()).rejects.toThrow();
    await expect(service.imagesDeLaVideo(VIDEO)).rejects.toThrow();
    await expect(service.repondreImage(VIDEO, "x", "oui")).rejects.toThrow();
    await ecrireParametre("facecam.imagesInternet", true);
    await expect(service.chercherImages(VIDEO, "un deux trois quatre cinq six")).rejects.toThrow();
    await expect(service.chercherImages(VIDEO, "x@exemple.invalid")).rejects.toThrow();
    await ecrireParametre("facecam.vosMots.liste", [{ mot: "Zorblex", ajouteLe: "2027-01-01" }]);
    await expect(service.chercherImages(VIDEO, "bureau zorblex")).rejects.toThrow();
    await depots().videos.modifier(VIDEO, { corbeilleLe: new Date().toISOString() });
    await expect(chercher()).rejects.toThrow();
    await depots().videos.modifier(VIDEO, { formatId: "avocat", corbeilleLe: undefined });
    await expect(chercher()).rejects.toThrow();
    reinitialiserRequete();
    await expect(chercher()).rejects.toThrow();
    expect(appels).toEqual([]);
  });

  it("conditions pas lues : la banque n'est jamais appelée", async () => {
    CONDITIONS_LUES_LE.pexels = "";
    expect(await chercher()).toEqual({ etat: "rien", images: [] });
    expect(appels).toEqual([]);
  });
});

describe("recherche et contrôle", () => {
  it("trois images au plus, contrôlées, avec leur preuve ; seuls les mots sortent", async () => {
    const r = await chercher();
    expect(r.images).toHaveLength(3);
    expect(appels[0]).toContain("query=bureau%20lumineux");
    expect(appels.join(" ")).not.toContain(VIDEO);
    const images = await service.imagesDeLaVideo(VIDEO);
    expect(images.map((i) => i.etat)).toEqual(["en-attente", "en-attente", "en-attente"]);
    expect(images[0]).toMatchObject({ cle: "facecam/v-04/internet/pexels-1.jpg", largeur: 1880, preuve: { source: "pexels", licence: "libre", adresseLicence: "https://www.pexels.com/license/", conditionsLuesLe: "2027-01-01", empreinte: OK.sha256 } });
    expect(images.some(imageUtilisable)).toBe(false);
    // Le brut est effacé dès la fin du contrôle : il ne reste que les copies contrôlées.
    expect(deposees().sort()).toEqual([1, 2, 3].map((n) => `facecam/v-04/internet/pexels-${n}.jpg`));
    expect(demandes[0].parametres).toMatchObject({ etape: "controle-image", largeurMin: 1280 });
  });

  it("la même recherche : réponse gardée 24 h, une seule entrée par image, la suite des résultats", async () => {
    await chercher();
    const r = await chercher();
    expect(appels.filter((a) => a.startsWith("https://api."))).toHaveLength(1);
    const ids = (await service.imagesDeLaVideo(VIDEO)).map((i) => i.id);
    expect(ids).toEqual([1, 2, 3, 4, 5].map((n) => `pexels-${n}`));
    expect(r.images.map((i) => i.id)).toEqual(["pexels-4", "pexels-5"]);
  });

  it("douze au plus par vidéo", async () => {
    let depart = 0;
    reponseBanque = () => {
      depart += 10;
      return new Response(JSON.stringify({ photos: [1, 2, 3].map((n) => photo(depart + n)) }));
    };
    for (const m of ["un", "deux", "trois", "quatre", "cinq"]) await service.chercherImages(VIDEO, m);
    expect(await service.imagesDeLaVideo(VIDEO)).toHaveLength(12);
  });

  it("visage, même petit : écartée, aucun fichier, jamais reproposée", async () => {
    controle = { ok: false, raison: "visage", visages: 1, largeur: 1880, hauteur: 1253 };
    reponseBanque = () => new Response(JSON.stringify({ photos: [photo(1)] }));
    await chercher();
    expect(await service.imagesDeLaVideo(VIDEO)).toMatchObject([{ etat: "ecartee", raison: "visage" }]);
    expect(deposees()).toEqual([]);
    expect((await chercher()).images).toEqual([]);
  });

  it("une page HTML nommée .jpg, un fichier trop lourd : écartées sans rien garder", async () => {
    reponseImage = () => new Response("<html></html>");
    reponseBanque = () => new Response(JSON.stringify({ photos: [photo(1)] }));
    await chercher();
    reponseImage = () => new Response("x", { headers: { "content-length": String(16 * 1024 * 1024) } });
    reponseBanque = () => new Response(JSON.stringify({ photos: [photo(2)] }));
    await service.chercherImages(VIDEO, "autre chose");
    expect((await service.imagesDeLaVideo(VIDEO)).map((i) => i.raison)).toEqual(["pas-une-image", "trop-lourde"]);
    expect(deposees()).toEqual([]);
    expect(demandes).toEqual([]);
  });

  it("contrôle absent de l'aligneur : l'image reste « controle », jamais « en-attente »", async () => {
    controle = "absent";
    expect((await chercher()).etat).toBe("controle");
    expect((await service.imagesDeLaVideo(VIDEO)).map((i) => i.etat)).toEqual(["controle", "controle", "controle"]);
    controle = { fichierCle: "une-reponse-d-un-autre-travail" };
    expect((await service.imagesDeLaVideo(VIDEO)).map((i) => i.etat)).toEqual(["controle", "controle", "controle"]);
  });

  it("contrôle long : avance au passage suivant", async () => {
    controle = "en-cours";
    await chercher();
    controle = OK;
    expect((await service.imagesDeLaVideo(VIDEO))[0].etat).toBe("en-attente");
  });

  it("banque en panne : « echec », sans clé dans le journal ni dans la réponse", async () => {
    CONDITIONS_LUES_LE.pexels = "";
    CONDITIONS_LUES_LE.pixabay = "2027-01-01";
    const lignes: unknown[] = [];
    const espions = (["log", "warn", "error"] as const).map((n) => vi.spyOn(console, n).mockImplementation((...a) => void lignes.push(a.map(String))));
    reponseBanque = (url) => {
      throw new Error(`échec de ${url}`);
    };
    const r = await chercher();
    const journal = JSON.stringify([lignes, await depots().evenements.lister(), r]);
    espions.forEach((e) => e.mockRestore());
    expect(r.etat).toBe("echec");
    expect(journal).not.toContain("cle-pixabay-essai");
    expect(journal).not.toContain("bureau");
  });
});

describe("la réponse", () => {
  it("« oui » rend utilisable ; « non » efface le fichier tout de suite", async () => {
    await chercher();
    const oui = await service.repondreImage(VIDEO, "pexels-1", "oui");
    expect(imageUtilisable(oui)).toBe(true);
    const non = await service.repondreImage(VIDEO, "pexels-2", "non");
    expect(non).toMatchObject({ etat: "refusee" });
    expect(non.cle).toBeUndefined();
    expect(deposees()).not.toContain("facecam/v-04/internet/pexels-2.jpg");
    await expect(service.repondreImage(VIDEO, "pexels-2", "oui")).rejects.toThrow();
    await expect(service.repondreImage(VIDEO, "inconnue", "oui")).rejects.toThrow();
  });
});

describe("X-25b · la porte du « oui » et l'écran", () => {
  it("seule une image acceptée sort d'imagesAcceptees, sous « internet- »", async () => {
    await chercher();
    expect(await service.imagesAcceptees(VIDEO)).toEqual([]);
    await service.repondreImage(VIDEO, "pexels-1", "oui");
    await service.repondreImage(VIDEO, "pexels-2", "non");
    expect(await service.imagesAcceptees(VIDEO)).toEqual([{ id: "internet-pexels-1", cle: "facecam/v-04/internet/pexels-1.jpg", largeur: 1880, hauteur: 1253 }]);
    expect(await service.imagesAcceptees("v-inconnue")).toEqual([]);
  });

  it("acceptée sans preuve complète ou sans empreinte : absente", async () => {
    await chercher();
    await service.repondreImage(VIDEO, "pexels-1", "oui");
    const video = await depots().videos.obtenir(VIDEO);
    const liste = (video!.entrees as { facecamImagesInternet: { preuve: { empreinte: string } }[] }).facecamImagesInternet;
    liste[0].preuve.empreinte = "";
    await depots().videos.modifier(VIDEO, { entrees: { facecamImagesInternet: liste } });
    expect(await service.imagesAcceptees(VIDEO)).toEqual([]);
  });

  it("éteint : rien", async () => {
    await chercher();
    await service.repondreImage(VIDEO, "pexels-1", "oui");
    await ecrireParametre("facecam.imagesInternet", false);
    expect(await service.imagesAcceptees(VIDEO)).toEqual([]);
    await expect(service.vueImages(VIDEO)).rejects.toThrow();
  });

  it("vueImages : ni clé, ni empreinte ; aperçu seulement pour une image contrôlée", async () => {
    await chercher();
    await service.repondreImage(VIDEO, "pexels-2", "non");
    const vues = await service.vueImages(VIDEO);
    expect(vues[0]).toEqual({
      id: "pexels-1",
      etat: "en-attente",
      apercu: "https://stockage.invalid/facecam/v-04/internet/pexels-1.jpg",
      source: "pexels",
      page: "https://www.pexels.com/photo/1/",
      auteur: "inventé",
      licence: "libre",
      adresseLicence: "https://www.pexels.com/license/",
    });
    expect(vues[1]).toMatchObject({ etat: "refusee" });
    expect(vues[1].apercu).toBeUndefined();
    expect(JSON.stringify(vues)).not.toMatch(/"cle"|empreinte/);
  });
});

describe("effacement des images non retenues", () => {
  const T0 = new Date("2027-01-01T00:00:00.000Z").getTime();
  const plusTard = (ms: number) => vi.setSystemTime(T0 + ms);
  const H = 3_600_000;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("studio-axion-ia.images-internet-passage")];
    plusTard(0);
  });

  it("23 h 59 : gardée ; 24 h et 1 min : effacée, entrée gardée ; l'acceptée jamais", async () => {
    await chercher();
    await service.repondreImage(VIDEO, "pexels-1", "oui");
    await ecrireParametre("facecam.imagesInternet", false);
    plusTard(24 * H - 60_000);
    expect(await service.effacerImagesNonRetenues()).toBe(0);
    plusTard(25 * H);
    expect(await service.effacerImagesNonRetenues()).toBe(2);
    const video = await depots().videos.obtenir(VIDEO);
    const liste = (video!.entrees as { facecamImagesInternet: { etat: string; cle?: string }[] }).facecamImagesInternet;
    expect(liste.map((i) => [i.etat, !!i.cle])).toEqual([["acceptee", true], ["refusee", false], ["refusee", false]]);
    expect(deposees()).toEqual(["facecam/v-04/internet/pexels-1.jpg"]);
  });

  it("une fois par heure au plus ; une panne est réessayée au tour suivant", async () => {
    await chercher();
    plusTard(25 * H);
    panneEffacement = true;
    expect(await service.effacerImagesNonRetenues()).toBe(0);
    panneEffacement = false;
    expect(await service.effacerImagesNonRetenues()).toBe(3);
    // Une nouvelle image déjà échue dans la même heure : le passage attend l'heure suivante.
    await ecrireParametre("facecam.imagesInternet", true);
    plusTard(0);
    await service.chercherImages(VIDEO, "autre chose");
    plusTard(25 * H + 60_000);
    expect(await service.effacerImagesNonRetenues()).toBe(0);
    plusTard(26 * H + 60_000);
    expect(await service.effacerImagesNonRetenues()).toBeGreaterThan(0);
    expect(deposees()).toEqual([]);
  });
});
