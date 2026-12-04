/**
 * Stories : branchement de `story` jusqu'à l'envoi, derrière l'interrupteur `zernio.stories` (éteint par défaut).
 * Envoi d'un visuel depuis le créneau. Faux fournisseur, dépôts en mémoire, faux stockage :
 * aucun appel réel, aucun envoi réel. Données fictives. Interrupteur éditorial (L7-08) ÉTEINT par défaut.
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
const pub = await import("@/services/publications");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO } = await import("@/services/zernio");
const { REGLAGE_ENVOI_CALENDRIER } = await import("@/domaine/outil-publication");

const DEMAIN = new Date(Date.now() + 26 * 3600_000).toISOString();
const CIBLE = "compte-1:li:42";
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;

let appels: DemandePublication[] = [];
let comportement: (d: DemandePublication) => Promise<{ idExterne: string; via: "zernio"; statut: "brouillon" }>;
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
      { id: "compte-9", organisationId: "zernio", nom: "Ancien", service: "instagram", deconnecte: true },
    ],
    envoyer: async (d: DemandePublication) => {
      appels.push(d);
      return comportement(d);
    },
  }) as unknown as FournisseurPublication;

async function ouvrirTout(): Promise<void> {
  await ecrireParametre(PARAM_EDITORIALE_ACTIVE, true);
  await ecrireParametre(PARAM_ENVOI_CALENDRIER, true);
  await ecrireParametre(PARAM_ARRET_ZERNIO, true);
}

async function creerVisuel(p: Record<string, unknown> = {}): Promise<string> {
  const le = "2026-11-10T08:00:00Z";
  await depots().visuels.enregistrer({
    id: "vis_1",
    famille: "carrousel",
    titre: "Cinq erreurs courantes",
    entree: { type: "sujet", sujet: "exemple" },
    statut: "valide",
    modeTexte: "api",
    versionSpec: 1,
    coutCentimes: 0,
    creeLe: le,
    modifieLe: le,
    rendu: {
      empreinte: "e1",
      pdfCle: "visuels/vis_1/carrousel.pdf",
      vignetteCle: "visuels/vis_1/v.png",
      pages: [1, 2, 3].map((i) => ({ index: i, x1Cle: `visuels/vis_1/p${i}.png`, x2Cle: `visuels/vis_1/p${i}@2x.png` })),
      renduLe: le,
    },
    ...p,
  } as never);
  return "vis_1";
}

const visuelles = async () => depots().publications.lister((p) => p.visuelId === "vis_1");

/** Écrit un créneau validé (date, compte et textes) puis envoie DEPUIS CE CRÉNEAU : l'appelant ne fournit que les textes alternatifs. */
async function envoyer(service: FournisseurPublication, visuelId: string, reseau: "linkedin" | "instagram" | "facebook", dateIso: string, o: Record<string, unknown>) {
  const id = `cr-${visuelId}-${reseau}-${String(o.cible)}-${dateIso}`;
  await depots().creneauxEditoriaux.enregistrer({
    id, jourVise: dateIso.slice(0, 10), heuresParReseau: { [reseau]: dateIso }, compteCible: String(o.cible), visuelId,
    textes: { [reseau]: { texte: String(o.legende), premierCommentaire: String(o.premierCommentaire ?? "") } },
    statut: "valide", decalages: 0, valideeLe: o.valideeLe as string | undefined, valideePar: "le fondateur",
  } as never);
  return pub.envoyerVisuel(service, id, reseau, { textesAlternatifs: o.textesAlternatifs as string[] | undefined, lireUrl: o.lireUrl as never });
}

const VALIDEE = "2026-11-12T10:00:00Z";
const options = (o: Record<string, unknown> = {}) => ({ cible: CIBLE, legende: "Légende d'exemple", valideeLe: VALIDEE, lireUrl, ...o });
/** Nombre TOTAL de publications du dépôt (toute source) : une écriture sous un autre identifiant se verrait. */
const total = async () => depots().publications.compter();

beforeEach(async () => {
  appels = [];
  comportement = async () => ({ idExterne: "ext-1", via: "zernio", statut: "brouillon" });
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  reinitialiserDepots();
  reinitialiserRequete();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


const { PARAM_STORIES } = await import("@/services/zernio");
const { raisonNonEligible } = await import("@/services/essai-zernio");

async function creneauEtEnvoi(story: boolean | undefined, pages: number, reseau: "instagram" | "facebook" = "instagram") {
  await ouvrirTout();
  await creerVisuel({ rendu: { empreinte: "e", pdfCle: "p.pdf", vignetteCle: "v.png", pages: Array.from({ length: pages }, (_, i) => ({ index: i + 1, x1Cle: `visuels/vis_1/p${i + 1}.png`, x2Cle: `visuels/vis_1/p${i + 1}@2x.png` })), renduLe: "2026-11-10T08:00:00Z" } });
  await depots().creneauxEditoriaux.enregistrer({
    id: "cr-s", jourVise: DEMAIN.slice(0, 10), heuresParReseau: { [reseau]: DEMAIN }, compteCible: "compte-2", visuelId: "vis_1",
    textes: { [reseau]: { texte: "Légende d'exemple", premierCommentaire: "" } },
    statut: "valide", decalages: 0, valideeLe: "2026-11-12T10:00:00Z", valideePar: "le fondateur", ...(story === undefined ? {} : { story }),
  } as never);
  return pub.envoyerVisuel(faux(), "cr-s", reseau, { textesAlternatifs: Array.from({ length: pages }, (_, i) => `page ${i + 1}`), lireUrl });
}

describe("stories : interrupteur zernio.stories", () => {
  it("le nom du réglage", () => expect(PARAM_STORIES).toBe("zernio.stories"));

  it("ÉTEINT (absent) : une story est refusée en français, aucun appel, aucune publication", async () => {
    const avant = await total();
    await expect(creneauEtEnvoi(true, 1)).rejects.toMatchObject({ code: "STORY_ETEINTE", message: expect.stringMatching(/story.*rien n'est parti/i) });
    expect(appels).toHaveLength(0);
    expect(await total()).toBe(avant);
  });

  it.each([["false", false], ["chaîne", "true"], ["un", 1]])("ÉTEINT (%s) : refusée, aucun appel", async (_n, v) => {
    await ecrireParametre(PARAM_STORIES, v);
    await expect(creneauEtEnvoi(true, 1)).rejects.toMatchObject({ code: "STORY_ETEINTE" });
    expect(appels).toHaveLength(0);
  });

  it("ALLUMÉ : story image = une demande story, brouillon, sans premier commentaire", async () => {
    await ecrireParametre(PARAM_STORIES, true);
    const r = await creneauEtEnvoi(true, 1);
    expect(r.deja).toBe(false);
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({ story: true, mode: "brouillon", reseau: "instagram" });
    expect(appels[0].premierCommentaire).toBeUndefined();
    expect(r.publication.story).toBe(true);
  });

  it("ALLUMÉ : une story de plusieurs pages est refusée avant tout appel", async () => {
    await ecrireParametre(PARAM_STORIES, true);
    await expect(creneauEtEnvoi(true, 3)).rejects.toMatchObject({ code: "VISUEL_REFUSE" });
    expect(appels).toHaveLength(0);
  });

  it.each([[undefined], [false]])("non story (%s) : demande sans champ story, interrupteur sans effet", async (s) => {
    for (const interrupteur of [false, true]) {
      reinitialiserDepots();
      appels = [];
      await ecrireParametre(PARAM_STORIES, interrupteur);
      const r = await creneauEtEnvoi(s, 3);
      expect(appels).toHaveLength(1);
      expect("story" in appels[0]).toBe(false);
      expect(r.publication.story).toBeUndefined();
    }
  });

  it("essai borné : un créneau story image reste éligible, une vidéo non", () => {
    const base = { statut: "valide", valideeLe: "2026-11-12T10:00:00Z", heuresParReseau: { instagram: new Date(Date.now() + 3 * 86400_000).toISOString() } };
    expect(raisonNonEligible({ ...base, visuelId: "v", story: true } as never, Date.now())).toBeNull();
    expect(raisonNonEligible({ ...base, videoId: "x", story: true } as never, Date.now())).toMatch(/vidéos sont exclues/);
  });
});
