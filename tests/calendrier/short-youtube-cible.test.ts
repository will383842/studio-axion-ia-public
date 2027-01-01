/**
 * D12 : un YouTube Short importé naît sous la clé « youtube-shorts » ; la boucle d'envoi (doublure) demande l'envoi sur
 * « youtube-shorts », jamais sur « youtube » (que le fournisseur refuse). Dépôts en mémoire, aucun réseau réel.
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
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => ({}) }));
const stock = vi.hoisted(() => ({ fichier: undefined as unknown }));
vi.mock("@/services/fichiers", async (original) => ({ ...(await original<typeof import("@/services/fichiers")>()), fichiersEnvoyes: async () => [stock.fichier] }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO } = await import("@/services/zernio");
const { construireDepsEnvoiCalendrier, reinitialiserTourEnvoisCalendrier } = await import("@/services/branchement-envoi-calendrier");
const { ajouterEntree } = await import("@/app/(studio)/calendrier/actions/ajouter");

const MIN = 60_000;
const JOUR = 24 * 60 * MIN;
const arrondi = (t: number): number => Math.floor(t / MIN) * MIN;
const DEBUT = arrondi(Date.now());
const HEURE = new Date(arrondi(DEBUT + 2 * JOUR)).toISOString().replace(/\.\d{3}Z$/, "Z");
const COMPTES = { instagram: "compte-2", facebook: "compte-1:fb:page-1", tiktok: "compte-3" } as const;
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;

let appels: DemandePublication[] = [];
let posts: Map<string, PostZernio>;
let clientBrut: ReturnType<typeof creerFauxClientZernio>["client"];
let horloge: ReturnType<typeof creerFauxClientZernio>["horloge"];
let notifications: { titre: string; message?: string }[];
let maintenant: number;

const fauxFournisseur = (): FournisseurPublication =>
  ({
    id: "zernio", type: "publication", nom: "faux", reelPrevu: "faux", mode: "reel", capacites: { asynchrone: false, accordExige: false },
    listerCanaux: async () => ([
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
  horloge = c.horloge;
  clientBrut = c.client;
  horloge.avancer(maintenant - horloge.maintenant());
}

async function ouvrirTout(): Promise<void> {
  await ecrireParametre(PARAM_EDITORIALE_ACTIVE, true);
  await ecrireParametre(PARAM_ENVOI_CALENDRIER, true);
  await ecrireParametre(PARAM_ARRET_ZERNIO, true);
}

const options = (extra: Record<string, unknown> = {}) => ({
  service: () => fauxFournisseur(), client: clientBrut, maintenant: () => maintenant, lireUrl, fichierExiste: async () => true,
  notifier: async (n: { titre: string; message?: string }) => { notifications.push(n); }, ...extra,
});

beforeEach(() => {
  appels = [];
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


const FICHIER: Fichier = { id: "f-s1", cleStockage: "studio/dev/entree/ent-s/f-s1.mp4", nom: "short.mp4", mime: "video/mp4", taille: 10 * 1024 * 1024, sha256: "s".repeat(64), largeur: 1080, hauteur: 1920, dureeSec: 30, origine: "depot", statut: "pret", creeLe: "2026-11-27T10:00:00.000Z", modifieLe: "2026-11-27T10:00:00.000Z" } as Fichier;
const LIEN = { jour: cleJour(HEURE), heure: "09:00", compteCible: "compte-yt", reseau: "youtube" as const, fichierIds: ["f-s1"], entiteId: "ent-s", cle: "s1", format: "short" as const, confirmerPasse: true, confirmerProximite: true };

describe("YouTube Short importé : la clé « youtube-shorts »", () => {
  it("le créneau naît sous « youtube-shorts » (heure, texte), jamais « youtube »", async () => {
    stock.fichier = FICHIER;
    const r = await ajouterEntree({ ...LIEN, textes: { youtube: { texte: "Mon Short", premierCommentaire: "" } } });
    expect(r.ok).toBe(true);
    const [c] = await depots().creneauxEditoriaux.lister();
    expect(Object.keys(c.heuresParReseau)).toEqual(["youtube-shorts"]);
    expect(c.textes?.["youtube-shorts"]?.texte).toBe("Mon Short");
    expect(c.textes).not.toHaveProperty("youtube");
  });
  it("la boucle demande l'envoi sur « youtube-shorts »", async () => {
    await ouvrirTout();
    stock.fichier = FICHIER;
    const r = await ajouterEntree({ ...LIEN, textes: { youtube: { texte: "Mon Short", premierCommentaire: "" } } });
    expect(r.ok).toBe(true);
    const [c] = await depots().creneauxEditoriaux.lister();
    await depots().creneauxEditoriaux.enregistrer({ ...c, statut: "valide", valideeLe: "2026-11-12T10:00:00Z", valideePar: "le fondateur" } as never);
    const lignes = await construireDepsEnvoiCalendrier(options() as never).creneaux();
    expect(lignes.map((l) => l.reseau)).toEqual(["youtube-shorts"]);
  });
});
