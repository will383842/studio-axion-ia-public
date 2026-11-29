/**
 * V1e2 : envoi Studio d'une ÉPINGLE VIDÉO depuis un créneau. Faux fournisseur, dépôts en mémoire, aucun appel réel.
 * Données fictives (exemple.test). Le tour général Pinterest est forcé ouvert ; les autres portes restent réelles.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { DemandePublication, FournisseurPublication } from "@/fournisseurs/types";
import { ErreurZernio } from "@/fournisseurs/publication/zernio-erreurs";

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
const { envoyerVisuelDuCreneau } = await import("@/services/envoi-visuel-creneau");
const { PARAM_EDITORIALE_ACTIVE, PARAM_ENVOI_CALENDRIER, PARAM_ARRET_ZERNIO } = await import("@/services/zernio");

const VALIDEE = "2026-11-12T10:00:00Z";
const DEMAIN = new Date(Date.now() + 26 * 3600_000).toISOString();
const CIBLE = "compte-pin:pin:111";
const lireUrl = async (cle: string) => `https://exemple.test/${cle}`;

const VIDEO = {
  cle: "epingles/pinterest/9x16/ep-video.mp4",
  mime: "video/mp4",
  largeur: 1080,
  hauteur: 1920,
  dureeSec: 10,
  taille: 5 * 1024 * 1024,
  sha256: "b".repeat(64),
  videoId: "vid-1",
};
const IMAGE = { cle: "epingles/pinterest/2x3/ep-1.png", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: "a".repeat(64), taille: 1234 };

const epingleVideo = ({ video, ...p }: Record<string, unknown> = {}) => ({
  titre: "Titre d'exemple",
  lien: "https://axion-ia.com/exemple",
  texteAlternatif: "Vidéo d'exemple",
  contenuIA: true,
  cle: "ep-video-1",
  video: { ...VIDEO, ...(video as Record<string, unknown> | undefined) },
  ...p,
});
const epingleImage = (p: Record<string, unknown> = {}) => ({
  titre: "Titre d'exemple",
  lien: "https://axion-ia.com/exemple",
  texteAlternatif: "Image d'exemple",
  contenuIA: true,
  cle: "ep-image-1",
  image: { ...IMAGE },
  ...p,
});

let appels: DemandePublication[] = [];
let comportement: (d: DemandePublication) => Promise<{ idExterne: string; via: "zernio"; statut?: "brouillon" | "programmee" }>;
const faux = (): FournisseurPublication =>
  ({
    id: "zernio",
    type: "publication",
    nom: "faux",
    reelPrevu: "faux",
    mode: "reel",
    capacites: { asynchrone: false, accordExige: false },
    listerCanaux: async () => [{ id: CIBLE, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false }],
    envoyer: async (d: DemandePublication) => {
      appels.push(d);
      return comportement(d);
    },
  }) as unknown as FournisseurPublication;

async function visuel(id: string, epingle: Record<string, unknown>): Promise<void> {
  const le = "2026-11-10T08:00:00Z";
  await depots().visuels.enregistrer({
    id,
    famille: "epingle",
    titre: "Titre d'exemple",
    entree: { type: "session" },
    statut: "valide",
    modeTexte: "import",
    reseaux: ["pinterest"],
    versionSpec: 1,
    coutCentimes: 0,
    creeLe: le,
    modifieLe: le,
    epingle,
  } as never);
}

async function creneau(id: string, visuelId: string, heure = DEMAIN): Promise<string> {
  await depots().creneauxEditoriaux.enregistrer({
    id,
    jourVise: heure.slice(0, 10),
    heuresParReseau: { pinterest: heure },
    compteCible: CIBLE,
    visuelId,
    textes: { pinterest: { texte: "Description d'exemple", premierCommentaire: "" } },
    statut: "valide",
    decalages: 0,
    valideeLe: VALIDEE,
    valideePar: "le fondateur",
  } as never);
  return id;
}

async function ouvrirTout(): Promise<void> {
  await ecrireParametre(PARAM_EDITORIALE_ACTIVE, true);
  await ecrireParametre(PARAM_ENVOI_CALENDRIER, true);
  await ecrireParametre(PARAM_ARRET_ZERNIO, true);
}

const total = async () => depots().publications.compter();

beforeEach(async () => {
  appels = [];
  porte.ouverte = false;
  comportement = async () => ({ idExterne: "ext-1", via: "zernio", statut: "brouillon" });
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  reinitialiserDepots();
  await ouvrirTout();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("V1e2 · vidéo conforme : la demande part comme vidéo Pinterest", () => {
  beforeEach(() => {
    porte.ouverte = true;
  });

  it("format 9:16, mesures recopiées, fichierCle vidéo, AUCUNE image", async () => {
    await visuel("vis_video", epingleVideo());
    const id = await creneau("cr-video", "vis_video");
    const r = await pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl });
    expect(r.deja).toBe(false);
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({
      reseau: "pinterest",
      cible: CIBLE,
      canalId: CIBLE,
      mode: "brouillon",
      fichierCle: "https://exemple.test/epingles/pinterest/9x16/ep-video.mp4",
      format: "9:16",
      videoEpingle: { mime: "video/mp4", largeur: 1080, hauteur: 1920, dureeSec: 10, taille: 5 * 1024 * 1024 },
      epingle: { titre: "Titre d'exemple", lien: "https://axion-ia.com/exemple" },
    });
    expect(appels[0].images).toBeUndefined();
    expect(appels[0].document).toBeUndefined();
  });

  it("l'image d'épingle garde exactement son corps d'avant (images, ni format ni videoEpingle)", async () => {
    await visuel("vis_image", epingleImage());
    const id = await creneau("cr-image", "vis_image");
    await pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl });
    expect(appels).toHaveLength(1);
    // Corps COMPLET : une régression qui retirerait un champ de la demande image serait vue ici.
    expect(appels[0]).toStrictEqual({
      reseau: "pinterest",
      texte: "Description d'exemple",
      date: DEMAIN,
      fichierCle: "https://exemple.test/epingles/pinterest/2x3/ep-1.png",
      mode: "brouillon",
      canalId: CIBLE,
      cible: CIBLE,
      cleEnvoi: expect.any(String),
      epingle: { titre: "Titre d'exemple", lien: "https://axion-ia.com/exemple" },
      contenuIA: true,
      images: [{ url: "https://exemple.test/epingles/pinterest/2x3/ep-1.png", texteAlternatif: "Image d'exemple" }],
    });
  });

  it.each([
    ["4 s (borne basse admise)", { dureeSec: 4 }],
    ["5 min (borne haute admise)", { dureeSec: 300 }],
    ["1 Go pile (taille maximale admise)", { taille: 1_073_741_824 }],
    ["ratio 9:16 dans la tolérance", { largeur: 1080, hauteur: 1903 }],
  ])("mesures à la limite admises (%s) : la vidéo part", async (_n, mesures) => {
    await visuel("vis_video", epingleVideo({ video: mesures }));
    await pub.envoyerVisuel(faux(), await creneau("cr-video", "vis_video"), "pinterest", { lireUrl });
    expect(appels).toHaveLength(1);
    expect(appels[0].format).toBe("9:16");
    expect(appels[0].videoEpingle).toBeDefined();
    expect(appels[0].images).toBeUndefined();
  });

  it("envoi par le créneau : vérifie la clé de la VIDÉO, pas celle de l'image", async () => {
    await visuel("vis_video", epingleVideo({ image: { ...IMAGE } }));
    const id = await creneau("cr-video", "vis_video");
    const verifiees: string[] = [];
    const r = await envoyerVisuelDuCreneau(faux(), id, "pinterest", {
      fichierExiste: async (cle) => {
        verifiees.push(cle);
        return true;
      },
      lireUrl,
    });
    expect(r.deja).toBe(false);
    expect(verifiees).toEqual([VIDEO.cle]);
    expect(appels).toHaveLength(1);
    expect(appels[0].videoEpingle).toBeDefined();
  });
});

describe("V1e2 · anti-double envoi : même chemin que l'image", () => {
  beforeEach(() => {
    porte.ouverte = true;
  });

  it("rejeu du même créneau : deja: true, un seul appel", async () => {
    await visuel("vis_video", epingleVideo());
    const id = await creneau("cr-video", "vis_video");
    await pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl });
    const r2 = await pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl });
    expect(r2.deja).toBe(true);
    expect(appels).toHaveLength(1);
  });

  it("double clic simultané : un seul appel", async () => {
    await visuel("vis_video", epingleVideo());
    const id = await creneau("cr-video", "vis_video");
    const [a, b] = await Promise.allSettled([
      pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl }),
      pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl }),
    ]);
    expect(appels).toHaveLength(1);
    expect([a, b].filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refus = [a, b].filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(refus).toHaveLength(1);
    expect(refus[0].reason).toMatchObject({ code: "ENVOI_EN_COURS" });
  });

  it("autre date, même visuel : DEJA_DANS_OUTIL, aucun nouvel appel", async () => {
    await visuel("vis_video", epingleVideo());
    await pub.envoyerVisuel(faux(), await creneau("cr-1", "vis_video"), "pinterest", { lireUrl });
    const autre = new Date(Date.parse(DEMAIN) + 1000).toISOString();
    await expect(pub.envoyerVisuel(faux(), await creneau("cr-2", "vis_video", autre), "pinterest", { lireUrl })).rejects.toMatchObject({ code: "DEJA_DANS_OUTIL" });
    expect(appels).toHaveLength(1);
  });
});

describe("V1e2 · fichier vidéo : absent ou hors ligne, rien ne part", () => {
  beforeEach(() => {
    porte.ouverte = true;
  });

  it("vidéo absente du stockage : refus, aucun appel", async () => {
    await visuel("vis_video", epingleVideo({ image: { ...IMAGE } }));
    const id = await creneau("cr-video", "vis_video");
    await expect(
      envoyerVisuelDuCreneau(faux(), id, "pinterest", { fichierExiste: async () => false, lireUrl }),
    ).rejects.toMatchObject({ code: "FICHIER_ABSENT" });
    expect(appels).toHaveLength(0);
  });

  it("URL non https : FICHIER_HORS_LIGNE, aucun appel", async () => {
    await visuel("vis_video", epingleVideo());
    const id = await creneau("cr-video", "vis_video");
    await expect(pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl: async () => "http://hors-ligne.test/clip.mp4" })).rejects.toMatchObject({ code: "FICHIER_HORS_LIGNE" });
    expect(appels).toHaveLength(0);
  });

  it("clé vidéo vide : FICHIER_ABSENT, jamais de repli silencieux sur l'image", async () => {
    await visuel("vis_video", epingleVideo({ video: { cle: "" }, image: { ...IMAGE } }));
    const id = await creneau("cr-video", "vis_video");
    let appelsFichier = 0;
    await expect(
      envoyerVisuelDuCreneau(faux(), id, "pinterest", {
        fichierExiste: async () => {
          appelsFichier += 1;
          return true;
        },
        lireUrl,
      }),
    ).rejects.toMatchObject({ code: "FICHIER_ABSENT" });
    expect(appelsFichier).toBe(0);
    expect(appels).toHaveLength(0);
  });

  it("visuel absent sur la branche Pinterest : FICHIER_ABSENT, aucun appel", async () => {
    const id = await creneau("cr-orphelin", "vis_absent");
    await expect(envoyerVisuelDuCreneau(faux(), id, "pinterest", { fichierExiste: async () => true, lireUrl })).rejects.toMatchObject({ code: "FICHIER_ABSENT" });
    expect(appels).toHaveLength(0);
  });
});

describe("V1e2 · mesures refusées : VISUEL_REFUSE avant toute réservation", () => {
  beforeEach(() => {
    porte.ouverte = true;
  });

  it.each([
    ["3 secondes", { dureeSec: 3 }, "la vidéo doit durer de 4 secondes à 5 minutes"],
    ["301 secondes", { dureeSec: 301 }, "la vidéo doit durer de 4 secondes à 5 minutes"],
    ["1 000 px de large", { largeur: 1000, hauteur: 1778 }, "la vidéo doit faire 1 080 px de large au moins"],
    ["un format non MP4", { mime: "video/webm" }, "la vidéo doit être au format MP4"],
    ["un ratio hors tolérance", { largeur: 1080, hauteur: 1900 }, "la vidéo doit être verticale en 9:16"],
    ["1 Go + 1 octet", { taille: 1_073_741_825 }, "la vidéo dépasse 1 Go"],
  ])("vidéo de %s : refus, aucun appel, aucune publication", async (_n, mesures, raison) => {
    await visuel("vis_video", epingleVideo({ video: mesures }));
    const id = await creneau("cr-video", "vis_video");
    const avant = await total();
    await expect(pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl })).rejects.toMatchObject({
      code: "VISUEL_REFUSE",
      message: `Cette vidéo ne peut pas partir sur Pinterest (${raison}) : rien n'est parti.`,
    });
    expect(appels).toHaveLength(0);
    expect(await total()).toBe(avant);
  });
});

describe("V1e2 · erreurs du service : même traitement que l'image", () => {
  beforeEach(() => {
    porte.ouverte = true;
  });

  it.each([
    ["5xx", { statut: 503 }],
    ["délai dépassé", {}],
  ])("%s : publication « a-verifier », jamais renvoyée seule", async (_n, details) => {
    await visuel("vis_video", epingleVideo());
    const id = await creneau("cr-video", "vis_video");
    comportement = async () => {
      throw new ErreurZernio("indisponible", "panne ou délai", details);
    };
    await expect(pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl })).rejects.toMatchObject({ code: "ENVOI_A_VERIFIER" });
    expect(appels).toHaveLength(1);
    const pubs = await depots().publications.lister((p) => p.visuelId === "vis_video");
    expect(pubs).toHaveLength(1);
    expect(pubs[0].etatEnvoi).toBe("a-verifier");
    // Un second passage ne renvoie jamais : il constate l'état incertain.
    await expect(pub.envoyerVisuel(faux(), id, "pinterest", { lireUrl })).rejects.toMatchObject({ code: "ENVOI_A_VERIFIER" });
    expect(appels).toHaveLength(1);
  });

  it("réponse « en traitement » (statut programmée) : même traitement que l'image", async () => {
    await visuel("vis_video", epingleVideo());
    comportement = async () => ({ idExterne: "ext-1", via: "zernio", statut: "programmee" });
    const r = await pub.envoyerVisuel(faux(), await creneau("cr-video", "vis_video"), "pinterest", { lireUrl });
    expect(appels).toHaveLength(1);
    expect(r.deja).toBe(false);
    expect(r.publication).toMatchObject({ etatEnvoi: "envoye", statut: "programmee" });

    appels = [];
    reinitialiserDepots();
    await ouvrirTout();
    await visuel("vis_image", epingleImage());
    const ri = await pub.envoyerVisuel(faux(), await creneau("cr-image", "vis_image"), "pinterest", { lireUrl });
    expect(appels).toHaveLength(1);
    expect(ri.publication).toMatchObject({ etatEnvoi: "envoye", statut: "programmee" });
  });
});
