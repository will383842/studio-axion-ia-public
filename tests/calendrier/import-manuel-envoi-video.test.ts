/**
 * Import manuel, lot 5 · envoi d'une VIDÉO IMPORTÉE depuis le créneau, par le branchement de production (brouillon puis promotion).
 * Faux fournisseur, faux Zernio, dépôts en mémoire, aucun appel réseau réel. Données fictives. Interrupteurs fermés par défaut.
 * Vérifié : vidéo importée → brouillon puis promotion ; vidéo de l'usine ou non importée → toujours écartée (aucune ligne, aucun appel) ;
 * TikTok sans accord → refus avant le réseau ; story vidéo 16:9 → refus avant le réseau.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { creerFauxClientZernio, postExemple } from "../zernio/aides/faux-zernio";
import type { AppelEnregistre, ReponsePreparee } from "../zernio/aides/faux-zernio";
import type { PostZernio } from "@/fournisseurs/publication/zernio-client";
import type { DemandePublication, FournisseurPublication } from "@/fournisseurs/types";
import type { Fichier } from "@/domaine/types";
import { cleJour } from "@/lib/dates";

process.env.R2_ACCOUNT_ID = "compte-essai";
process.env.R2_ACCESS_KEY_ID = "ACCES-ESSAI";
process.env.R2_SECRET_ACCESS_KEY = "secret-essai";
process.env.R2_BUCKET = "seau-essai";
process.env.FOURNISSEUR_STOCKAGE = "r2";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO, PARAM_STORIES } = await import("@/services/zernio");
const { construireDepsEnvoiCalendrier, tourEnvoisCalendrierServeur, reinitialiserTourEnvoisCalendrier } = await import("@/services/branchement-envoi-calendrier");
const { creerVideoImportee } = await import("@/services/import-video-externe");

const MIN = 60_000;
const JOUR = 24 * 60 * MIN;
const arrondi = (t: number): number => Math.floor(t / MIN) * MIN;
const DEBUT = arrondi(Date.now());
const HEURE = new Date(arrondi(DEBUT + 2 * JOUR)).toISOString().replace(/\.\d{3}Z$/, "Z");
const COMPTES = { instagram: "compte-2", facebook: "compte-1:fb:page-1", tiktok: "compte-3" } as const;
type Reseau = keyof typeof COMPTES;
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;
const PHRASE_ECARTEE = "Une vidéo ne part pas seule depuis le calendrier pour l'instant";

let appels: DemandePublication[] = [];
let posts: Map<string, PostZernio>;
let faux: ReturnType<typeof creerFauxClientZernio>["faux"];
let clientBrut: ReturnType<typeof creerFauxClientZernio>["client"];
let horloge: ReturnType<typeof creerFauxClientZernio>["horloge"];
let appelsListerCanaux = 0;
let notifications: { titre: string; message?: string }[];
let maintenant: number;

const fauxFournisseur = (): FournisseurPublication =>
  ({
    id: "zernio", type: "publication", nom: "faux", reelPrevu: "faux", mode: "reel", capacites: { asynchrone: false, accordExige: false },
    listerCanaux: async () => (appelsListerCanaux++, [
      { id: COMPTES.instagram, organisationId: "zernio", nom: "Compte Instagram", service: "instagram" },
      { id: COMPTES.facebook, organisationId: "zernio", nom: "Page Facebook", service: "facebook", genre: "page" },
      { id: COMPTES.tiktok, organisationId: "zernio", nom: "Compte TikTok", service: "tiktok" },
    ]),
    envoyer: async (d: DemandePublication) => {
      appels.push(d);
      posts.set(`post-${appels.length}`, postExemple({ _id: `post-${appels.length}`, status: "draft", metadata: { origine: "studio", studioCle: d.cleEnvoi } }));
      return { idExterne: `ext-${appels.length}`, via: "zernio", statut: "brouillon" };
    },
  }) as unknown as FournisseurPublication;

function monterClient(): void {
  posts = new Map();
  const reponse = (a: AppelEnregistre): ReponsePreparee => {
    const chemin = new URL(a.url).pathname.replace(/^\/api/, "");
    if (a.methode === "GET" && chemin === "/v1/posts") {
      const statut = new URL(a.url).searchParams.get("status");
      return { statut: 200, corps: { posts: [...posts.values()].filter((p) => !statut || p.status === statut) } };
    }
    const id = chemin.split("/").pop() as string;
    const p = posts.get(id);
    if (!p) return { statut: 404, corps: { error: "introuvable" } };
    if (a.methode === "PUT") {
      posts.set(id, { ...p, status: "scheduled", scheduledFor: (a.json as { scheduledFor: string }).scheduledFor });
      return { statut: 200, corps: { post: posts.get(id) } };
    }
    return { statut: 200, corps: { post: p } };
  };
  const c = creerFauxClientZernio(reponse);
  faux = c.faux;
  horloge = c.horloge;
  clientBrut = c.client;
  horloge.avancer(maintenant - horloge.maintenant());
}

async function ouvrirTout(): Promise<void> {
  await ecrireParametre(PARAM_EDITORIALE_ACTIVE, true);
  await ecrireParametre(PARAM_ENVOI_CALENDRIER, true);
  await ecrireParametre(PARAM_ARRET_ZERNIO, true);
}

/** Vidéo importée (service existant) : 30 s ; `ratio` par la taille du fichier. `importee: false` = vidéo « de l'usine » (marque retirée). */
async function video(o: { largeur?: number; hauteur?: number; importee?: boolean; reseaux?: string[] } = {}): Promise<string> {
  const fichier: Fichier = { id: "f-vid1", cleStockage: "studio/dev/video/imp-1/f-vid1.mp4", nom: "ma-video.mp4", mime: "video/mp4", taille: 20 * 1024 * 1024, origine: "depot", statut: "pret", creeLe: "2026-11-27T10:00:00.000Z", modifieLe: "2026-11-27T10:00:00.000Z" };
  await depots().fichiers.enregistrer(fichier);
  const { videoId } = await creerVideoImportee({ fichierId: fichier.id, entiteId: "imp-1", titre: "Ma vidéo", reseaux: (o.reseaux ?? ["instagram", "facebook", "tiktok"]) as never, valide: true, dureeSec: 30, largeur: o.largeur ?? 1080, hauteur: o.hauteur ?? 1920 }, fichier);
  if (o.importee === false) {
    const v = await depots().videos.obtenir(videoId);
    await depots().videos.enregistrer({ ...v, origineVideo: undefined } as never);
  }
  return videoId;
}

async function creneau(videoId: string, reseau: Reseau, p: Record<string, unknown> = {}, heure: string = HEURE): Promise<string> {
  await depots().creneauxEditoriaux.enregistrer({
    id: "manuel-vid-1", jourVise: cleJour(heure), heuresParReseau: { [reseau]: heure }, compteCible: COMPTES[reseau], videoId,
    textes: { [reseau]: { texte: `Texte ${reseau}`, premierCommentaire: "" } },
    statut: "valide", decalages: 0, valideeLe: "2026-11-12T10:00:00Z", valideePar: "le fondateur", ...p,
  } as never);
  return "manuel-vid-1";
}

const options = (extra: Record<string, unknown> = {}) => ({
  service: () => fauxFournisseur(), client: clientBrut, maintenant: () => maintenant, lireUrl, fichierExiste: async () => true,
  notifier: async (n: { titre: string; message?: string }) => { notifications.push(n); }, ...extra,
});
const tour = (extra: Record<string, unknown> = {}) => tourEnvoisCalendrierServeur(options(extra) as never);
const demande = (reseau: Reseau, p: Record<string, unknown> = {}) => ({ creneauId: "manuel-vid-1", nature: "video", reseau, dateIso: HEURE, texte: `Texte ${reseau}`, ...p });

beforeEach(() => {
  appels = [];
  appelsListerCanaux = 0;
  notifications = [];
  maintenant = DEBUT;
  monterClient();
  reinitialiserDepots();
  reinitialiserRequete();
  reinitialiserTourEnvoisCalendrier();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("import manuel · vidéo importée : brouillon puis promotion", () => {
  it("brouillon créé (texte du créneau, format et durée transmis), puis promotion à H-2", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "instagram");
    await tour();
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({ reseau: "instagram", mode: "brouillon", format: "9:16", dureeSec: 30, cible: COMPTES.instagram });
    expect(appels[0].texte).toContain("Texte instagram");
    expect(appels[0].fichierCle).toMatch(/^https:\/\//);
    expect(appels[0]).not.toHaveProperty("story");
    expect((await depots().envoisPlanifies.lister()).map((e) => e.statut)).toEqual(["valide"]);

    maintenant = Date.parse(HEURE) - 2 * 60 * MIN;
    horloge.avancer(maintenant - horloge.maintenant());
    await tour();
    expect(appels).toHaveLength(1);
    expect((await depots().envoisPlanifies.lister()).map((e) => e.statut)).toEqual(["programme"]);
    expect(faux.appels.filter((a) => a.methode === "PUT")).toHaveLength(1);
  });

  it("story vidéo 9:16 : story vraie, aucun premier commentaire", async () => {
    await ouvrirTout();
    await ecrireParametre(PARAM_STORIES, true);
    const id = await video();
    await creneau(id, "instagram", { story: true, textes: { instagram: { texte: "Texte instagram", premierCommentaire: "Un commentaire" } } });
    await tour();
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({ story: true, reseau: "instagram", format: "9:16", dureeSec: 30 });
    expect(appels[0]).not.toHaveProperty("premierCommentaire");
  });
});

describe("import manuel · les autres vidéos restent écartées", () => {
  it("vidéo non importée (usine) : aucune ligne, aucun appel, la même phrase", async () => {
    await ouvrirTout();
    const id = await video({ importee: false });
    await creneau(id, "instagram");
    const avant = await depots().publications.compter();
    expect(await construireDepsEnvoiCalendrier(options() as never).creneaux()).toEqual([]);
    await tour();
    expect(appels).toHaveLength(0);
    expect(faux.appels).toHaveLength(0);
    expect(await depots().publications.compter()).toBe(avant);
    expect(await depots().envoisPlanifies.compter()).toBe(0);
    expect(notifications.some((n) => (n.message ?? "").includes(PHRASE_ECARTEE))).toBe(true);
  });

  it.each([
    ["créneau qui n'est pas « manuel-… »", { id: "cr-autre" }],
    ["créneau « vid-… » du plan vidéo", { id: "vid-1" }],
    ["aucune trace de validation", { valideePar: "" }],
  ])("vidéo importée mais %s : aucune ligne, aucun appel", async (_nom, p) => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "instagram", p);
    expect(await construireDepsEnvoiCalendrier(options() as never).creneaux()).toEqual([]);
    await tour();
    expect(appels).toHaveLength(0);
  });

  it("adaptateur appelé directement pour une vidéo non importée : refus, zéro appel", async () => {
    await ouvrirTout();
    const id = await video({ importee: false });
    await creneau(id, "instagram");
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("instagram"), videoId: id } as never)).rejects.toMatchObject({ code: "CRENEAU_NON_VALIDE" });
    expect(appels).toHaveLength(0);
  });

  it("adaptateur : validation sans nom (vide ou absente) : refus, zéro appel", async () => {
    await ouvrirTout();
    const id = await video();
    for (const valideePar of ["", "  ", undefined]) {
      await creneau(id, "instagram", { valideePar });
      await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("instagram"), videoId: id } as never)).rejects.toMatchObject({ code: "CRENEAU_NON_VALIDE" });
    }
    expect(appels).toHaveLength(0);
  });

  it("vidéo importée sur Pinterest : aucune ligne, refus direct, aucun appel", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "instagram", { heuresParReseau: { pinterest: HEURE }, compteCible: "tableau-1", textes: { pinterest: { texte: "Texte", premierCommentaire: "" } } });
    expect(await construireDepsEnvoiCalendrier(options() as never).creneaux()).toEqual([]);
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("instagram", { reseau: "pinterest" }), videoId: id } as never)).rejects.toMatchObject({ code: "RESEAU" });
    await tour();
    expect(appels).toHaveLength(0);
    expect(appelsListerCanaux).toBe(0);
  });

  it.each([
    ["à moins de 30 minutes", 10 * MIN],
    ["déjà passé", -10 * MIN],
  ])("créneau %s : aucun appel", async (_nom, ecart) => {
    await ouvrirTout();
    const id = await video();
    const avant = await depots().publications.compter();
    await creneau(id, "instagram", {}, new Date(maintenant + ecart).toISOString().replace(/\.\d{3}Z$/, "Z"));
    await tour();
    expect(appels).toHaveLength(0);
    expect(faux.appels).toHaveLength(0);
    expect(await depots().publications.compter()).toBe(avant);
  });

  it("le jour du créneau est le jour de Paris de l'heure (pas de second créneau « vid-… »)", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "instagram", {}, "2026-12-10T23:30:00Z");
    const c = await depots().creneauxEditoriaux.obtenir("manuel-vid-1");
    expect(c?.jourVise).toBe("2026-12-11");
    expect(cleJour(c!.heuresParReseau.instagram!)).toBe(c!.jourVise);
  });

  it("porte fermée : zéro appel", async () => {
    const id = await video();
    await creneau(id, "instagram");
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("instagram"), videoId: id } as never)).rejects.toMatchObject({ code: "ENVOI_CALENDRIER_FERME" });
    expect(appels).toHaveLength(0);
  });
});

describe("import manuel · TikTok : accord et niveau lus sur le créneau", () => {
  it("sans accord : refus avant le réseau, rien n'est parti", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "tiktok");
    const avant = await depots().publications.compter();
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("tiktok"), videoId: id } as never)).rejects.toMatchObject({ code: "TIKTOK_CASE" });
    expect(appels).toHaveLength(0);
    expect(await depots().publications.compter()).toBe(avant);
  });

  it("par le tour : sans accord, aucun appel au fournisseur", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "tiktok");
    await tour();
    expect(appels).toHaveLength(0);
  });

  it("accord et niveau gardés sur le créneau : transmis", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "tiktok", { consentementTiktok: true, niveauConfidentialiteTiktok: "SELF_ONLY" });
    await tour();
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({ reseau: "tiktok", consentementTiktok: true, niveauConfidentialiteTiktok: "SELF_ONLY", mode: "brouillon" });
  });
});

describe("import manuel · réseau absent du kit, YouTube Shorts", () => {
  it("créneau sur un réseau absent du kit : refus, aucun appel au diffuseur, pas d'état « cree »", async () => {
    await ouvrirTout();
    // Le kit liste tous les réseaux connus du Studio : seul un réseau inconnu du kit en est absent.
    const id = await video();
    const avant = await depots().publications.compter();
    await creneau(id, "tiktok", { consentementTiktok: true });
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("tiktok", { reseau: "reseau-absent" }), videoId: id } as never)).rejects.toMatchObject({ code: "RESEAU" });
    await tour();
    expect(appels).toHaveLength(0);
    expect(appelsListerCanaux).toBe(0);
    expect(faux.appels).toHaveLength(0);
    expect((await depots().envoisPlanifies.lister()).map((e) => e.statut)).not.toContain("cree");
    expect(await depots().publications.compter()).toBe(avant);
  });

  it("YouTube Shorts éteint : refus avant toute réservation, aucun appel", async () => {
    await ouvrirTout();
    const id = await video();
    const avant = await depots().publications.compter();
    await creneau(id, "instagram");
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("instagram", { reseau: "youtube-shorts" }), videoId: id } as never)).rejects.toMatchObject({ code: "YOUTUBE_ETEINT" });
    expect(appels).toHaveLength(0);
    expect(await depots().publications.compter()).toBe(avant);
  });
});

describe("import manuel · story vidéo", () => {
  it("story sur un autre réseau qu'Instagram ou Facebook : refus avant le service", async () => {
    await ouvrirTout();
    await ecrireParametre(PARAM_STORIES, true);
    const id = await video();
    await creneau(id, "tiktok", { story: true, consentementTiktok: true });
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("tiktok", { story: true }), videoId: id } as never)).rejects.toMatchObject({ code: "RESEAU" });
    expect(appels).toHaveLength(0);
    expect(appelsListerCanaux).toBe(0);
  });

  it("16:9 : refus avant le réseau, rien n'est parti", async () => {
    await ouvrirTout();
    await ecrireParametre(PARAM_STORIES, true);
    const id = await video({ largeur: 1920, hauteur: 1080 });
    await creneau(id, "instagram", { story: true });
    const avant = await depots().publications.compter();
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("instagram", { story: true }), videoId: id } as never)).rejects.toMatchObject({ code: "RESEAU" });
    expect(appels).toHaveLength(0);
    expect(appelsListerCanaux).toBe(0);
    expect(await depots().publications.compter()).toBe(avant);
  });

  it("stories fermées : refus avant le réseau", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "instagram", { story: true });
    await expect(construireDepsEnvoiCalendrier(options() as never).envoyerReel("zernio", { ...demande("instagram", { story: true }), videoId: id } as never)).rejects.toMatchObject({ code: "STORY_ETEINTE" });
    expect(appels).toHaveLength(0);
  });
});
