/**
 * D2 · vidéo importée : le brouillon part sur le compte propre au réseau (`comptesParReseau`), pas sur `compteCible`.
 * Faux fournisseur, faux Zernio, dépôts en mémoire. Données fictives.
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

describe("D2 · vidéo importée : le compte du réseau", () => {
  it("Instagram part sur comptesParReseau.instagram quand compteCible est celui d'un autre réseau", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "instagram", { compteCible: COMPTES.facebook, comptesParReseau: { instagram: COMPTES.instagram } });
    await tour();
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({ reseau: "instagram", cible: COMPTES.instagram });
  });

  it("sans comptesParReseau : compteCible, comme avant", async () => {
    await ouvrirTout();
    const id = await video();
    await creneau(id, "instagram");
    await tour();
    expect(appels[0]).toMatchObject({ reseau: "instagram", cible: COMPTES.instagram });
  });
});
