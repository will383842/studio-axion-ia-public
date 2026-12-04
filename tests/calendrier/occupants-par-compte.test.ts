/**
 * D2 · anti-doublon par compte : deux créneaux frères (même visuel, Facebook, pages différentes) ne s'excluent pas.
 * Faux fournisseur, faux client, dépôts en mémoire. Données fictives.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import type { DemandePublication, FournisseurPublication } from "@/fournisseurs/types";
import type { PostZernio } from "@/fournisseurs/publication/zernio-client";
import { ErreurZernio } from "@/fournisseurs/publication/zernio-erreurs";
import { creerFauxClientZernio, postExemple, type AppelEnregistre, type ReponsePreparee } from "../zernio/aides/faux-zernio";

process.env.R2_ACCOUNT_ID = "compte-essai";
process.env.R2_ACCESS_KEY_ID = "ACCES-ESSAI";
process.env.R2_SECRET_ACCESS_KEY = "secret-essai";
process.env.R2_BUCKET = "seau-essai";
process.env.FOURNISSEUR_STOCKAGE = "r2";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

// Espions (le vrai code est appelé) : prouvent les appels sans option de production pour les remplacer.
const espion = vi.hoisted(() => ({ visuel: vi.fn(), reel: vi.fn(), tour: vi.fn(), validation: vi.fn() }));
vi.mock("@/services/envoi-visuel-creneau", async (orig) => {
  const m = await orig<typeof import("@/services/envoi-visuel-creneau")>();
  return { ...m, envoyerVisuelDuCreneau: (...a: Parameters<typeof m.envoyerVisuelDuCreneau>) => espion.visuel(...a) };
});
vi.mock("@/services/publications", async (orig) => {
  const m = await orig<typeof import("@/services/publications")>();
  return { ...m, envoyerReel: (...a: unknown[]) => espion.reel(...a) };
});
vi.mock("@/services/validation-auto-calendrier", async (orig) => {
  const m = await orig<typeof import("@/services/validation-auto-calendrier")>();
  return { ...m, validerAutomatiquementCreneaux: (...a: Parameters<typeof m.validerAutomatiquementCreneaux>) => espion.validation(...a) };
});
vi.mock("@/services/branchement-envoi-calendrier", async (orig) => {
  const m = await orig<typeof import("@/services/branchement-envoi-calendrier")>();
  return { ...m, tourEnvoisCalendrierServeur: (...a: Parameters<typeof m.tourEnvoisCalendrierServeur>) => espion.tour(...a) };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO } = await import("@/services/zernio");
const branchement = await import("@/services/branchement-envoi-calendrier");
const { tourEnvoisCalendrierServeur, construireDepsEnvoiCalendrier, reinitialiserTourEnvoisCalendrier } = branchement;
const { validerEntree, validerEntreeServeur } = await import("@/services/valider-entree");
const { reessayerEnvoi } = await import("@/services/reprise-envois");
const { lancerAnnexe, annexesEnVol, contenuDuTour } = await import("@/services/boucle");

const MIN = 60_000;
const JOUR = 24 * 60 * MIN;
const RACINE = join(__dirname, "..");
const source = (p: string): string => readFileSync(join(RACINE, p), "utf8");
const COMPTES = { linkedin: "compte-1:li:42", instagram: "compte-2", facebook: "compte-1:fb:page-1" } as const;
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;
const arrondi = (t: number): number => Math.floor(t / MIN) * MIN;
const DEBUT = arrondi(Date.now());
const VALIDEE = "2026-11-12T10:00:00Z";
const ALT = "Cinq erreurs courantes à éviter";

let appelsFournisseur: DemandePublication[] = [];
let posts: Map<string, PostZernio>;
let faux: ReturnType<typeof creerFauxClientZernio>["faux"];
let clientBrut: ReturnType<typeof creerFauxClientZernio>["client"];
let horloge: ReturnType<typeof creerFauxClientZernio>["horloge"];
let methodesClient: string[];
let notifications: { titre: string; message?: string; lien?: string }[];
let maintenant: number;
let echec: string | null;

function fauxFournisseur(): FournisseurPublication {
  return {
    id: "zernio", type: "publication", nom: "faux", reelPrevu: "faux", mode: "reel", capacites: { asynchrone: false, accordExige: false },
    listerCanaux: async () => [
      { id: COMPTES.linkedin, organisationId: "zernio", nom: "Page LinkedIn", service: "linkedin", genre: "page" },
      { id: COMPTES.instagram, organisationId: "zernio", nom: "Compte Instagram", service: "instagram" },
      { id: COMPTES.facebook, organisationId: "zernio", nom: "Page Facebook", service: "facebook", genre: "page" },
    ],
    envoyer: async (d: DemandePublication) => {
      appelsFournisseur.push(d);
      if (echec === "refus") throw new ErreurZernio("refuse", "refus net", { statut: 400 });
      posts.set(`post-${appelsFournisseur.length}`, postExemple({ _id: `post-${appelsFournisseur.length}`, status: "draft", metadata: { origine: "studio", studioCle: d.cleEnvoi } }));
      return { idExterne: `ext-${appelsFournisseur.length}`, via: "zernio", statut: "brouillon" };
    },
  } as unknown as FournisseurPublication;
}

function monterClient(): void {
  posts = new Map();
  methodesClient = [];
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
const client = () =>
  new Proxy(clientBrut, { get: (cible, nom: string) => (typeof (cible as never)[nom] === "function" ? (...a: unknown[]) => { methodesClient.push(nom); return ((cible as never)[nom] as (...x: unknown[]) => unknown)(...a); } : (cible as never)[nom]) });

async function ouvrirTout(): Promise<void> {
  await ecrireParametre(PARAM_EDITORIALE_ACTIVE, true);
  await ecrireParametre(PARAM_ENVOI_CALENDRIER, true);
  await ecrireParametre(PARAM_ARRET_ZERNIO, true);
}

async function creerVisuel(p: Record<string, unknown> = {}): Promise<void> {
  const le = "2026-11-10T08:00:00Z";
  await depots().visuels.enregistrer({
    id: "vis_1", famille: "carrousel", titre: "Cinq erreurs courantes", entree: { type: "sujet", sujet: "exemple" }, statut: "valide",
    modeTexte: "api", versionSpec: 1, coutCentimes: 0, creeLe: le, modifieLe: le, spec: { alt: ALT },
    rendu: {
      empreinte: "e1", pdfCle: "visuels/vis_1/carrousel.pdf", vignetteCle: "visuels/vis_1/v.png",
      pages: [1, 2, 3].map((i) => ({ index: i, x1Cle: `visuels/vis_1/p${i}.png`, x2Cle: `visuels/vis_1/p${i}@2x.png` })), renduLe: le,
    },
    ...p,
  } as never);
}

const heureDu = (jours: number): string => new Date(arrondi(DEBUT + jours * JOUR)).toISOString().replace(/\.\d{3}Z$/, "Z");

async function creerCreneau(id: string, reseau: "linkedin" | "instagram" | "facebook", p: Record<string, unknown> = {}): Promise<void> {
  await depots().creneauxEditoriaux.enregistrer({
    id, jourVise: heureDu(2).slice(0, 10), heuresParReseau: { [reseau]: heureDu(2) }, compteCible: COMPTES[reseau], visuelId: "vis_1",
    textes: { [reseau]: { texte: `Texte ${reseau}`, premierCommentaire: "" } },
    statut: "valide", decalages: 0, valideeLe: VALIDEE, valideePar: "le fondateur", ...p,
  } as never);
}

const options = (extra: Record<string, unknown> = {}) => ({
  service: () => fauxFournisseur(), client: client(), maintenant: () => maintenant, lireUrl, fichierExiste: async () => true,
  notifier: async (n: { titre: string; message?: string; lien?: string }) => { notifications.push(n); }, ...extra,
});
const tour = (extra: Record<string, unknown> = {}) => tourEnvoisCalendrierServeur(options(extra) as never);
/** Un tour de plus, 6 minutes après le précédent (le tour est limité à un toutes les 5 minutes). */
const tourSuivant = async (extra: Record<string, unknown> = {}) => { maintenant += 6 * MIN; horloge.avancer(6 * MIN); return tour(extra); };

const duVisuel = async () => depots().publications.lister((p) => p.visuelId === "vis_1" && p.via === "zernio");
const totaux = async () => ({ publications: await depots().publications.compter(), envois: await depots().envoisPlanifies.compter() });

beforeEach(async () => {
  espion.visuel.mockReset().mockImplementation(async (...a: unknown[]) => (await vi.importActual<typeof import("@/services/envoi-visuel-creneau")>("@/services/envoi-visuel-creneau")).envoyerVisuelDuCreneau(...(a as Parameters<typeof import("@/services/envoi-visuel-creneau").envoyerVisuelDuCreneau>)));
  espion.reel.mockReset().mockImplementation(() => { throw new Error("envoyerReel ne doit pas être appelé en V1"); });
  espion.tour.mockReset().mockImplementation(async (...a: unknown[]) => (await vi.importActual<typeof import("@/services/branchement-envoi-calendrier")>("@/services/branchement-envoi-calendrier")).tourEnvoisCalendrierServeur(...(a as never[])));
  espion.validation.mockReset().mockImplementation(async (...a: unknown[]) => (await vi.importActual<typeof import("@/services/validation-auto-calendrier")>("@/services/validation-auto-calendrier")).validerAutomatiquementCreneaux(...(a as never[])));
  appelsFournisseur = [];
  notifications = [];
  echec = null;
  maintenant = DEBUT;
  monterClient();
  reinitialiserDepots();
  reinitialiserRequete();
  reinitialiserTourEnvoisCalendrier();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("appel réseau réel interdit")));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("D2 · occupants par compte", () => {
  it("le second créneau (autre page Facebook, via comptesParReseau) n'est pas exclu « occupe » par la publication du premier", async () => {
    await ouvrirTout();
    await creerVisuel();
    // Le premier frère est déjà chez le diffuseur sur la page 1.
    await depots().publications.enregistrer({ id: "pub-x", visuelId: "vis_1", reseau: "facebook", via: "zernio", statut: "brouillon", etatEnvoi: "envoye", cleEnvoi: "f".repeat(64), date: heureDu(2), texte: "t", canalId: COMPTES.facebook, creeLe: VALIDEE, modifieLe: VALIDEE } as never);
    await creerCreneau("c2", "facebook", { comptesParReseau: { facebook: "compte-1:fb:page-2" } });
    const lignes = await construireDepsEnvoiCalendrier(options() as never).creneaux();
    expect(lignes.map((l) => l.id)).toEqual(["c2"]);
  });

  it("même page : toujours exclu « occupe » (anti-doublon inchangé)", async () => {
    await ouvrirTout();
    await creerVisuel();
    await depots().publications.enregistrer({ id: "pub-x", visuelId: "vis_1", reseau: "facebook", via: "zernio", statut: "brouillon", etatEnvoi: "envoye", cleEnvoi: "f".repeat(64), date: heureDu(2), texte: "t", canalId: COMPTES.facebook, creeLe: VALIDEE, modifieLe: VALIDEE } as never);
    await creerCreneau("c2", "facebook", { comptesParReseau: { facebook: COMPTES.facebook } });
    const lignes = await construireDepsEnvoiCalendrier(options() as never).creneaux();
    expect(lignes).toEqual([]);
  });
});
