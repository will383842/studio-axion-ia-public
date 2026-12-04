/**
 * Import manuel, lot 4 · envoi d'un visuel IMPORTÉ depuis le créneau (par `envoyerVisuelDuCreneau`, donc `envoyerVisuel`).
 * Faux fournisseur, dépôts en mémoire, aucune lecture de fichier ni appel réseau réel. Données fictives. Interrupteurs fermés par défaut.
 * Vérifié : images sur LinkedIn (pas de PDF), PDF importé = document avec le titre saisi, story image, premier commentaire présent ou
 * absent, et porte fermée = zéro appel. Les visuels non importés gardent leur comportement (tests d'envoi existants, inchangés).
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

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO, PARAM_STORIES } = await import("@/services/zernio");
const { envoyerVisuelDuCreneau } = await import("@/services/envoi-visuel-creneau");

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

describe("import manuel · LinkedIn", () => {
  it("visuel importé fait d'images : part EN IMAGES (aucun document), textes alternatifs reçus, un appel", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 3 });
    const id = await creneau("linkedin");
    await envoyerVisuelDuCreneau(faux(), id, "linkedin", { ...OK, textesAlternatifs: ["Page un", "Page deux", "Page trois"] });
    expect(appels).toHaveLength(1);
    expect(appels[0].document).toBeUndefined();
    expect(appels[0].images).toEqual([
      { url: "https://exemple.test/entrees/imp/p1.jpg", texteAlternatif: "Page un" },
      { url: "https://exemple.test/entrees/imp/p2.jpg", texteAlternatif: "Page deux" },
      { url: "https://exemple.test/entrees/imp/p3.jpg", texteAlternatif: "Page trois" },
    ]);
    expect(appels[0]).toMatchObject({ reseau: "linkedin", mode: "brouillon", texte: "Texte linkedin" });
  });

  it("images importées sans texte alternatif : zéro appel", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 2 });
    const id = await creneau("linkedin");
    await expect(envoyerVisuelDuCreneau(faux(), id, "linkedin", { ...OK, textesAlternatifs: ["seulement un"] })).rejects.toMatchObject({ code: "TEXTE_ALTERNATIF_MANQUANT" });
    expect(appels).toHaveLength(0);
  });

  it("onze images : refusées avant tout appel (même borne que les réseaux d'images)", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 11 });
    const id = await creneau("linkedin");
    await expect(envoyerVisuelDuCreneau(faux(), id, "linkedin", { ...OK, textesAlternatifs: Array.from({ length: 11 }, (_, i) => `p${i}`) })).rejects.toMatchObject({ code: "VISUEL_REFUSE" });
    expect(appels).toHaveLength(0);
  });

  it("PDF importé : part en document avec le titre saisi, sans image", async () => {
    await ouvrirTout();
    await visuelImporte({ pdf: true, titre: "Guide de rentrée" });
    const id = await creneau("linkedin");
    await envoyerVisuelDuCreneau(faux(), id, "linkedin", OK);
    expect(appels).toHaveLength(1);
    expect(appels[0].images).toBeUndefined();
    expect(appels[0].document).toEqual({ url: "https://exemple.test/entrees/imp/guide.pdf", titre: "Guide de rentrée" });
  });

  it("premier commentaire présent : transmis ; absent : aucun champ", async () => {
    await ouvrirTout();
    await visuelImporte({ pages: 1 });
    const id = await creneau("linkedin", {}, "Le lien est en commentaire");
    await envoyerVisuelDuCreneau(faux(), id, "linkedin", { ...OK, textesAlternatifs: ["Une page"] });
    expect(appels[0].premierCommentaire).toBe("Le lien est en commentaire");
    reinitialiserDepots();
    appels = [];
    await ouvrirTout();
    await visuelImporte({ pages: 1 });
    const id2 = await creneau("linkedin");
    await envoyerVisuelDuCreneau(faux(), id2, "linkedin", { ...OK, textesAlternatifs: ["Une page"] });
    expect(appels[0]).not.toHaveProperty("premierCommentaire");
  });
});

describe("import manuel · Instagram et Facebook", () => {
  it.each(["instagram", "facebook"] as const)("%s : images dans l'ordre, textes alternatifs, premier commentaire transmis", async (reseau) => {
    await ouvrirTout();
    await visuelImporte({ pages: 2 });
    const id = await creneau(reseau, {}, "Commentaire");
    await envoyerVisuelDuCreneau(faux(), id, reseau, { ...OK, textesAlternatifs: ["A", "B"] });
    expect(appels).toHaveLength(1);
    expect(appels[0].document).toBeUndefined();
    expect(appels[0].images?.map((i) => i.texteAlternatif)).toEqual(["A", "B"]);
    expect(appels[0].premierCommentaire).toBe("Commentaire");
  });

  it("PDF importé sur Instagram : refusé avant tout appel (images demandées)", async () => {
    await ouvrirTout();
    await visuelImporte({ pdf: true });
    const id = await creneau("instagram");
    await expect(envoyerVisuelDuCreneau(faux(), id, "instagram", { ...OK, textesAlternatifs: ["a"] })).rejects.toBeTruthy();
    expect(appels).toHaveLength(0);
  });

  it("story image : une seule image, story vraie, aucun premier commentaire", async () => {
    await ouvrirTout();
    await ecrireParametre(PARAM_STORIES, true);
    await visuelImporte({ pages: 1 });
    const id = await creneau("instagram", { story: true });
    await envoyerVisuelDuCreneau(faux(), id, "instagram", { ...OK, textesAlternatifs: ["Image de la story"] });
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({ story: true, reseau: "instagram", mode: "brouillon" });
    expect(appels[0].images).toHaveLength(1);
    expect(appels[0]).not.toHaveProperty("premierCommentaire");
  });
});

describe("import manuel · porte fermée = zéro appel", () => {
  it.each(["linkedin", "instagram", "facebook"] as const)("%s, rien d'ouvert : aucune lecture, aucun appel, aucune publication", async (reseau) => {
    await visuelImporte({ pages: 2 });
    const id = await creneau(reseau);
    const lire = vi.fn(lireUrl);
    const existe = vi.fn(async () => true);
    const avant = await depots().publications.compter();
    await expect(envoyerVisuelDuCreneau(faux(), id, reseau, { lireUrl: lire, fichierExiste: existe, textesAlternatifs: ["a", "b"] })).rejects.toMatchObject({ code: "ENVOI_CALENDRIER_FERME" });
    expect(lire).not.toHaveBeenCalled();
    expect(existe).not.toHaveBeenCalled();
    expect(appels).toHaveLength(0);
    expect(await depots().publications.compter()).toBe(avant);
  });
});
