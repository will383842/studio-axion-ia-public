/**
 * Import manuel, lot 4b · les textes alternatifs saisis à l'import (rangés sur le CRÉNEAU) atteignent l'envoi par le branchement de production.
 * Faux fournisseur, dépôts en mémoire, aucun appel réseau réel. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { creerFauxClientZernio } from "../zernio/aides/faux-zernio";
import type { DemandePublication, FournisseurPublication } from "@/fournisseurs/types";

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
const { construireDepsEnvoiCalendrier } = await import("@/services/branchement-envoi-calendrier");

const DEMAIN = new Date(Date.now() + 26 * 3600_000).toISOString();
const COMPTES = { linkedin: "compte-1:li:42", instagram: "compte-2", facebook: "compte-1:fb:page-1" } as const;
type Reseau = keyof typeof COMPTES;
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;
const OK = { lireUrl, fichierExiste: async () => true };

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

/** Visuel importé : `pdf` = un seul document ; sinon `pages` images. */
async function visuelImporte(o: { pages?: number; pdf?: boolean; titre?: string } = {}): Promise<void> {
  const le = "2026-11-10T08:00:00Z";
  const pdf = o.pdf === true;
  const n = o.pages ?? 3;
  const pages = pdf ? [] : Array.from({ length: n }, (_, i) => ({ index: i + 1, x1Cle: `entrees/imp/p${i + 1}.jpg`, x2Cle: `entrees/imp/p${i + 1}.jpg` }));
  await depots().visuels.enregistrer({
    id: "vis_imp", famille: pdf || n > 1 ? "carrousel" : "infographie", reseaux: ["linkedin", "instagram", "facebook"], titre: o.titre ?? "Mon guide", entree: { type: "session" },
    statut: "valide", modeTexte: "import", versionSpec: 1, coutCentimes: 0, creeLe: le, modifieLe: le, valideLe: le,
    rendu: { empreinte: "e1", pdfCle: pdf ? "entrees/imp/guide.pdf" : "", vignetteCle: pdf ? "entrees/imp/guide.pdf" : pages[0].x1Cle, pages, renduLe: le },
    importe: { le, fichierIds: ["f1"] },
  } as never);
}

async function creneau(reseau: Reseau, p: Record<string, unknown> = {}, commentaire = ""): Promise<string> {
  await depots().creneauxEditoriaux.enregistrer({
    id: "cr-imp", jourVise: DEMAIN.slice(0, 10), heuresParReseau: { [reseau]: DEMAIN }, compteCible: COMPTES[reseau], visuelId: "vis_imp",
    textes: { [reseau]: { texte: `Texte ${reseau}`, premierCommentaire: commentaire } },
    statut: "valide", decalages: 0, valideeLe: "2026-11-12T10:00:00Z", valideePar: "le fondateur", ...p,
  } as never);
  return "cr-imp";
}

beforeEach(() => {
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

const ALTS = ["Page un", "Page deux", "Page trois"];

async function envoyer(reseau: Reseau): Promise<unknown> {
  const deps = construireDepsEnvoiCalendrier({ client: creerFauxClientZernio().client, service: faux, lireUrl, fichierExiste: async () => true });
  return deps.envoyerReel("zernio", { creneauId: "cr-imp", videoId: "vis_imp", nature: "visuel", reseau } as never);
}

describe("import manuel · textes alternatifs du créneau jusqu'à l'envoi", () => {
  it("(a) LinkedIn en images : les textes du créneau partent", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 3 });
    await creneau("linkedin", { textesAlternatifs: ALTS });
    await envoyer("linkedin");
    expect(appels).toHaveLength(1);
    expect(appels[0].images?.map((i) => i.texteAlternatif)).toEqual(ALTS);
  });

  it("(a) Instagram : les textes du créneau partent (chaînes vides ignorées)", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 3 });
    await creneau("instagram", { textesAlternatifs: ["Page un", "", "Page deux", 7, "Page trois"] });
    await envoyer("instagram");
    expect(appels).toHaveLength(1);
    expect(appels[0].images?.map((i) => i.texteAlternatif)).toEqual(ALTS);
  });

  it("(b) visuel non importé : textes inchangés (toujours ceux du visuel, jamais ceux du créneau)", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 2 });
    const v = await depots().visuels.obtenir("vis_imp");
    await depots().visuels.enregistrer({ ...v, importe: undefined, spec: { alt: "Description du visuel" } } as never);
    await creneau("instagram", { textesAlternatifs: ["Texte du créneau un", "Texte du créneau deux"] });
    await envoyer("instagram").catch(() => undefined);
    for (const a of appels) for (const i of a.images ?? []) expect(i.texteAlternatif).not.toContain("créneau");
  });

  it("importé sans textes sur le créneau : refus TEXTE_ALTERNATIF_MANQUANT comme avant, zéro appel", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 2 });
    await creneau("linkedin");
    await expect(envoyer("linkedin")).rejects.toMatchObject({ code: "TEXTE_ALTERNATIF_MANQUANT" });
    expect(appels).toHaveLength(0);
  });

  it("(c) PDF importé sur Instagram : VISUEL_REFUSE, zéro appel", async () => {
    await ouvrirTout();
    await visuelImporte({ pdf: true });
    await creneau("instagram", { textesAlternatifs: ALTS });
    await expect(envoyer("instagram")).rejects.toMatchObject({ code: "VISUEL_REFUSE" });
    expect(appels).toHaveLength(0);
  });

  it("(d) porte fermée : zéro appel", async () => {
    await visuelImporte({ pages: 3 });
    await creneau("linkedin", { textesAlternatifs: ALTS });
    await expect(envoyer("linkedin")).rejects.toBeDefined();
    expect(appels).toHaveLength(0);
  });
});
