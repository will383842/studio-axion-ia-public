/**
 * D2 · le compte de CHAQUE réseau d'un créneau part vers le diffuseur : LinkedIn sur son compte, Facebook sur celui de `comptesParReseau`.
 * Faux fournisseur, dépôts en mémoire : aucun appel réel. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import type { DemandePublication, FournisseurPublication } from "@/fournisseurs/types";

process.env.R2_ACCOUNT_ID = "compte-essai";
process.env.R2_ACCESS_KEY_ID = "ACCES-ESSAI";
process.env.R2_SECRET_ACCESS_KEY = "secret-essai";
process.env.R2_BUCKET = "seau-essai";
process.env.FOURNISSEUR_STOCKAGE = "r2";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

// Espion sur envoyerVisuel (le vrai est appelé) : prouve les appels, sans option de production pour le remplacer.
const espion = vi.hoisted(() => ({ envoyer: vi.fn() }));
vi.mock("@/services/publications", async (orig) => {
  const m = await orig<typeof import("@/services/publications")>();
  return { ...m, envoyerVisuel: (...a: Parameters<typeof m.envoyerVisuel>) => espion.envoyer(...a) };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO } = await import("@/services/zernio");
const { envoyerVisuelDuCreneau, envoyerVisuelDuCreneauSurReseaux } = await import("@/services/envoi-visuel-creneau");

const DEMAIN = new Date(Date.now() + 26 * 3600_000).toISOString();
const VALIDEE = "2026-11-12T10:00:00Z";
const COMPTES = { linkedin: "compte-1:li:42", instagram: "compte-2", facebook: "compte-1:fb:page-1" } as const;
const AUTRE_PAGE = "compte-1:fb:page-2";
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;

let appels: DemandePublication[] = [];
const faux = (): FournisseurPublication =>
  ({
    id: "zernio",
    type: "publication",
    nom: "faux",
    reelPrevu: "faux",
    mode: "reel",
    capacites: { asynchrone: false, accordExige: false },
    listerCanaux: async () => [
      { id: "compte-1:li:42", organisationId: "zernio", nom: "Page LinkedIn", service: "linkedin", genre: "page" },
      { id: "compte-2", organisationId: "zernio", nom: "Compte Instagram", service: "instagram" },
      { id: "compte-1:fb:page-1", organisationId: "zernio", nom: "Page Facebook", service: "facebook", genre: "page" },
      { id: "compte-1:fb:page-2", organisationId: "zernio", nom: "Autre page Facebook", service: "facebook", genre: "page" },
    ],
    envoyer: async (d: DemandePublication) => {
      appels.push(d);
      return { idExterne: `ext-${appels.length}`, via: "zernio", statut: "brouillon" };
    },
  }) as unknown as FournisseurPublication;

async function ouvrirTout(): Promise<void> {
  await ecrireParametre(PARAM_EDITORIALE_ACTIVE, true);
  await ecrireParametre(PARAM_ENVOI_CALENDRIER, true);
  await ecrireParametre(PARAM_ARRET_ZERNIO, true);
}

async function creerVisuel(p: Record<string, unknown> = {}): Promise<void> {
  const le = "2026-11-10T08:00:00Z";
  await depots().visuels.enregistrer({
    id: "vis_1", famille: "carrousel", titre: "Cinq erreurs courantes", entree: { type: "sujet", sujet: "exemple" }, statut: "valide",
    modeTexte: "api", versionSpec: 1, coutCentimes: 0, creeLe: le, modifieLe: le,
    rendu: {
      empreinte: "e1", pdfCle: "visuels/vis_1/carrousel.pdf", vignetteCle: "visuels/vis_1/v.png",
      pages: [1, 2, 3].map((i) => ({ index: i, x1Cle: `visuels/vis_1/p${i}.png`, x2Cle: `visuels/vis_1/p${i}@2x.png` })), renduLe: le,
    },
    ...p,
  } as never);
}

async function creerCreneau(reseaux: Array<"linkedin" | "instagram" | "facebook"> = ["linkedin"], p: Record<string, unknown> = {}): Promise<string> {
  await depots().creneauxEditoriaux.enregistrer({
    id: "cr-1", jourVise: DEMAIN.slice(0, 10), heuresParReseau: Object.fromEntries(reseaux.map((r) => [r, DEMAIN])), compteCible: COMPTES[reseaux[0]], visuelId: "vis_1",
    textes: Object.fromEntries(reseaux.map((r) => [r, { texte: `Texte ${r}`, premierCommentaire: "" }])),
    statut: "valide", decalages: 0, valideeLe: VALIDEE, valideePar: "le fondateur", ...p,
  } as never);
  return "cr-1";
}

const OK = { lireUrl, fichierExiste: async () => true, textesAlternatifs: ["Page un", "Page deux", "Page trois"] };
const total = async () => depots().publications.compter();

beforeEach(async () => {
  const reel = await vi.importActual<typeof import("@/services/publications")>("@/services/publications");
  espion.envoyer.mockReset().mockImplementation((...a: unknown[]) => reel.envoyerVisuel(...(a as Parameters<typeof reel.envoyerVisuel>)));
  appels = [];
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  reinitialiserDepots();
  reinitialiserRequete();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("D2 · chaque réseau reçoit SON compte", () => {
  it("LinkedIn sur compteCible, Facebook sur comptesParReseau.facebook", async () => {
    await creerVisuel();
    const id = await creerCreneau(["linkedin", "facebook"], { comptesParReseau: { facebook: AUTRE_PAGE } });
    await ouvrirTout();
    const r = await envoyerVisuelDuCreneauSurReseaux(faux(), id, OK);
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    const parReseau = Object.fromEntries(appels.map((a) => [a.reseau, a.canalId]));
    expect(parReseau).toEqual({ linkedin: COMPTES.linkedin, facebook: AUTRE_PAGE });
  });

  it("sans comptesParReseau : comportement d'avant, compteCible partout où il est valable", async () => {
    await creerVisuel();
    const id = await creerCreneau(["facebook"]);
    await ouvrirTout();
    await envoyerVisuelDuCreneau(faux(), id, "facebook", OK);
    expect(appels.map((a) => a.canalId)).toEqual([COMPTES.facebook]);
  });
});
