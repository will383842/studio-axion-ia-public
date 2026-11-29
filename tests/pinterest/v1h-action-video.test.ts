/**
 * V1h (écran) : l'action d'import en lot transmet bien la vidéo d'une épingle vidéo.
 * Sans le correctif, `lireSaisie` ne lit pas le champ `videos` et `deps` n'a pas `imageParCle` : la ligne vidéo retombe
 * sur une image introuvable (« en attente ») et la vidéo est perdue. Données fictives (axion-ia.com), faux stockage,
 * aucun réseau.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { CanalPublication } from "@/fournisseurs/types";

const hoisted = vi.hoisted(() => {
  /** En-tête PNG 1080 × 1920 (vignette 9:16 conforme). */
  const png = (l: number, h: number): Uint8Array => {
    const b = new Uint8Array(33);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(b.buffer).setUint32(16, l);
    new DataView(b.buffer).setUint32(20, h);
    return b;
  };
  return {
    stockage: {
      lireDebut: async () => png(1080, 1920),
      urlLecture: async () => "https://axion-ia.com/vignette.png",
    },
  };
});

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "ses-test" }) }));
// Aucune vérification de lien dans ce test : le vrai vérifieur ferait un appel réseau interdit.
vi.mock("@/services/epingles/verifier-lien", () => ({ creerVerifierLien: () => async () => null }));
// Seul `fournisseur("stockage")` est doublé : le vrai stockage simulé ne sait pas relire les premiers octets (`lireDebut`).
vi.mock("@/services/_commun", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/services/_commun")>();
  return { ...orig, fournisseur: async () => hoisted.stockage };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const actions = await import("@/app/(studio)/calendrier/importer-epingles/actions");

const M = "2098-12-01T08:00:00.000Z";
const MO = 1024 * 1024;
const CLE_VIDEO = "studio/dev/videos/video-1/sortie-9x16.mp4";
const CLE_VIGNETTE = "studio/dev/videos/video-1/apercu-1.png";
const SHA_VIDEO = "a".repeat(64);
const SHA_VIGNETTE = "b".repeat(64);

const CANAUX: CanalPublication[] = [
  { id: "compte-pin:pin:111", organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
];

/** La vidéo telle que `fabriquerEpingleDepuisVideo` (V1f) la fabrique, puis transmise par le formulaire. */
const VIDEO = { cle: CLE_VIDEO, mime: "video/mp4", largeur: 1080, hauteur: 1920, dureeSec: 12, taille: 4 * MO, sha256: SHA_VIDEO, videoId: "video-1" };

const ligneVideo = {
  titre: "Une méthode simple pour vos devis",
  description: "Trois étapes concrètes, sans jargon.",
  url: "https://axion-ia.com/article/devis",
  tableau: "Idées",
  texteAlternatif: "Une méthode simple pour préparer vos devis",
  contenuIA: false,
  image: "apercu-1.png",
};
const json = JSON.stringify({ version: 1, epingles: [ligneVideo] });

function formulaire(): FormData {
  const f = new FormData();
  f.set("json", json);
  f.set("compte", "compte-pin");
  f.set("jourDepart", "2099-01-05");
  f.set("heures", "08:30 12:30 17:30 21:00");
  f.set("videos", JSON.stringify({ "1": { video: VIDEO, vignetteCle: CLE_VIGNETTE } }));
  return f;
}

beforeEach(async () => {
  reinitialiserDepots();
  await ecrireParametre("zernio.canaux", { lusLe: M, canaux: CANAUX });
  // Vignette déjà en base (fabrication) : l'action la retrouve par sa CLÉ DE STOCKAGE, jamais par son nom.
  await depots().fichiers.enregistrer({
    id: "f-vignette",
    cleStockage: CLE_VIGNETTE,
    nom: "apercu-1.png",
    mime: "image/png",
    taille: 200_000,
    sha256: SHA_VIGNETTE,
    largeur: 1080,
    hauteur: 1920,
    origine: "fabrication",
    statut: "pret",
    creeLe: M,
    modifieLe: M,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("V1h · l'action d'import transmet la vidéo", () => {
  it("importerLotAction range l'épingle vidéo AVEC sa vidéo (sans correctif, la vidéo est perdue)", async () => {
    const etat = await actions.importerLotAction({}, formulaire());
    expect(etat.erreur).toBeUndefined();
    expect(etat.resultat).toMatchObject({ crees: 1, dejaLa: 0, refusees: 0, enAttente: 0 });

    const visuels = await depots().visuels.lister((v) => v.famille === "epingle");
    expect(visuels).toHaveLength(1);
    expect(visuels[0].epingle?.video).toEqual(VIDEO);
    expect(visuels[0].epingle?.image.cle).toBe(CLE_VIGNETTE);
  });

  it("analyserLotAction lit aussi la vidéo du formulaire (une seule ligne prête, sans attente d'image)", async () => {
    const etat = await actions.analyserLotAction({}, formulaire());
    expect(etat.erreur).toBeUndefined();
    expect(etat.rapport).toMatchObject({ ok: true, lus: 1, imagesAttendues: [] });
    expect(etat.rapport?.lignes[0]).toMatchObject({ numero: 1, statut: "pret", raisons: [] });
  });
});
