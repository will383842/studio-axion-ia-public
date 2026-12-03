/**
 * Plafond de créations Pinterest par tour : seuls les créneaux dans la fenêtre de création comptent, les plus proches d'abord. Faux fournisseur, dépôts en mémoire, aucun appel réel.
 * Données fictives (exemple.test). Le tour général est ouvert à Pinterest (fiche PIN-R2) ; la constante est forcée dans ce fichier, l'interrupteur `zernio.pinterest_actif` reste la protection.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { DemandePublication, FournisseurPublication } from "@/fournisseurs/types";
import { creerFauxClientZernio } from "../zernio/aides/faux-zernio";

process.env.R2_ACCOUNT_ID = "compte-essai";
process.env.R2_ACCESS_KEY_ID = "ACCES-ESSAI";
process.env.R2_SECRET_ACCESS_KEY = "secret-essai";
process.env.R2_BUCKET = "seau-essai";
process.env.FOURNISSEUR_STOCKAGE = "r2";

const porte = vi.hoisted(() => ({ ouverte: false }));
vi.mock("@/domaine/reseaux-visuel-envoi", async (original) => {
  const reel = await original<typeof import("@/domaine/reseaux-visuel-envoi")>();
  const copie = { ...reel };
  Object.defineProperty(copie, "PINTEREST_TOUR_GENERAL", { get: () => porte.ouverte, enumerable: true });
  return copie;
});
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const pub = await import("@/services/publications");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO } = await import("@/services/zernio");
const { construireDepsEnvoiCalendrier, CREATIONS_PINTEREST_PAR_TOUR } = await import("@/services/branchement-envoi-calendrier");
const { envoyerDepuisCreneau } = await import("@/services/envoi-depuis-creneau");

const VALIDEE = "2026-11-12T10:00:00Z";
const DEMAIN = new Date(Date.now() + 26 * 3600_000).toISOString();
const CIBLE = "compte-pin:pin:111";
const ALT_500 = "a".repeat(500);
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;

let appels: DemandePublication[] = [];
const faux = (): FournisseurPublication =>
  ({
    id: "zernio", type: "publication", nom: "faux", reelPrevu: "faux", mode: "reel", capacites: { asynchrone: false, accordExige: false },
    listerCanaux: async () => [
      { id: CIBLE, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
      { id: "compte-2", organisationId: "zernio", nom: "Compte Instagram", service: "instagram", deconnecte: false },
    ],
    envoyer: async (d: DemandePublication) => {
      appels.push(d);
      return { idExterne: "ext-1", via: "zernio", statut: "brouillon" };
    },
  }) as unknown as FournisseurPublication;

const epingle = (p: Record<string, unknown> = {}) => ({
  titre: "Titre d'exemple", lien: "https://axion-ia.com/exemple", texteAlternatif: ALT_500, contenuIA: true, cle: "ep-1",
  image: { cle: "epingles/pinterest/2x3/ep-1.png", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: "a".repeat(64), taille: 1234 }, ...p,
});
async function visuelEpingle(id = "vis_pin", p: Record<string, unknown> = {}): Promise<void> {
  const le = "2026-11-10T08:00:00Z";
  await depots().visuels.enregistrer({
    id, famille: "epingle", titre: "Titre d'exemple", entree: { type: "session" }, statut: "valide", modeTexte: "import", reseaux: ["pinterest"],
    versionSpec: 1, coutCentimes: 0, creeLe: le, modifieLe: le, epingle: epingle(), ...p,
  } as never);
}
async function visuelCarrousel(): Promise<void> {
  const le = "2026-11-10T08:00:00Z";
  await depots().visuels.enregistrer({
    id: "vis_car", famille: "carrousel", titre: "Cinq erreurs", entree: { type: "sujet", sujet: "x" }, statut: "valide", modeTexte: "api", versionSpec: 1, coutCentimes: 0, creeLe: le, modifieLe: le,
    rendu: { empreinte: "e1", pdfCle: "v/c.pdf", vignetteCle: "v/v.png", pages: [{ index: 1, x1Cle: "v/p1.png", x2Cle: "v/p1@2x.png" }], renduLe: le },
  } as never);
}
async function creneau(id: string, visuelId: string, reseau: string, heure = DEMAIN, cible = CIBLE): Promise<string> {
  await depots().creneauxEditoriaux.enregistrer({
    id, jourVise: heure.slice(0, 10), heuresParReseau: { [reseau]: heure }, compteCible: cible, visuelId,
    textes: { [reseau]: { texte: "Description d'exemple", premierCommentaire: "" } },
    statut: "valide", decalages: 0, valideeLe: VALIDEE, valideePar: "le fondateur",
  } as never);
  return id;
}
async function ouvrirTout(): Promise<void> {
  await ecrireParametre(PARAM_EDITORIALE_ACTIVE, true);
  await ecrireParametre(PARAM_ENVOI_CALENDRIER, true);
  await ecrireParametre(PARAM_ARRET_ZERNIO, true);
}

beforeEach(async () => {
  appels = [];
  porte.ouverte = false;
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  reinitialiserDepots();
  await ouvrirTout();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


describe("Pinterest · plafond de créations limité à la fenêtre de création", () => {
  const deps = () => construireDepsEnvoiCalendrier({ service: () => faux(), lireUrl, fichierExiste: async () => true, porte: async () => true, client: creerFauxClientZernio().client });
  const dans = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
  const ids = async () => (await deps().creneaux()).filter((l) => l.reseau === "pinterest" && !l.id.startsWith("loin-")).map((l) => l.id);
  beforeEach(async () => {
    porte.ouverte = true;
    await ecrireParametre("zernio.pinterest_actif", true);
  });
  async function ajouter(id: string, h: number): Promise<void> {
    await visuelEpingle(`vis_${id}`, { epingle: epingle({ cle: `ep-${id}` }) });
    await creneau(id, `vis_${id}`, "pinterest", dans(h));
  }
  it("3 créneaux à J+7 placés avant un créneau à +5 h : le créneau proche est préparé au premier tour", async () => {
    expect(CREATIONS_PINTEREST_PAR_TOUR).toBe(3);
    for (let i = 0; i < 3; i++) await ajouter(`loin-${i}`, 7 * 24 + i);
    await ajouter("proche", 5);
    expect(await ids()).toEqual(["proche"]);
  });
  it("4 créneaux dans la fenêtre : seulement 3 créés, les plus proches d'abord", async () => {
    await ajouter("c-4", 40);
    await ajouter("c-1", 10);
    await ajouter("c-3", 30);
    await ajouter("c-2", 20);
    expect(await ids()).toEqual(["c-1", "c-2", "c-3"]);
  });
  it("un créneau Pinterest à 5 jours (plus de 3 h) crée son brouillon Zernio", async () => {
    await ajouter("cinq-jours", 5 * 24);
    const ligne = await envoyerDepuisCreneau(deps(), "cinq-jours");
    expect(ligne?.etat).toBe("brouillon-cree");
    expect(appels).toHaveLength(1);
    expect(appels[0].reseau).toBe("pinterest");
  });
  it("le plafond de 3 créations par tour s'applique aussi aux créneaux à plus de 3 h (les plus proches d'abord)", async () => {
    await ajouter("p-5j", 5 * 24);
    await ajouter("p-4j", 4 * 24);
    await ajouter("p-3j", 3 * 24);
    await ajouter("p-2j", 2 * 24);
    expect(await ids()).toEqual(["p-2j", "p-3j", "p-4j"]);
  });
});
