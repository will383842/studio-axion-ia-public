/**
 * V1h : l'IMPORT en lot accepte une épingle VIDÉO fabriquée par V1f.
 * La ligne de lot de V1f ne porte pas `video` (le format du fichier n'en a pas) : la vidéo et la clé de stockage de la
 * vignette arrivent par le paramètre `videos` de la saisie. Faux dépôts (mémoire), aucune écriture réelle, aucun réseau.
 * Données fictives (axion-ia.com / exemple.fr).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

import type { Fichier } from "@/domaine/types";
import type { CanalPublication } from "@/fournisseurs/types";
import { cleEpingle } from "@/services/epingles/cle-epingle";
import {
  fabriquerEpingleDepuisVideo,
  type DepsEpingleDepuisVideo,
  type EpingleVideoAConstruire,
} from "@/services/epingles/epingle-depuis-video";
import {
  analyserLot,
  idVisuelEpingle,
  importerLot,
  type DepsLot,
  type ImageDeposee,
  type SaisieLot,
} from "@/services/epingles/import-lot";

const { reinitialiserDepots, depots, appliquerLot } = await import("@/donnees/memoire");
const { sousVerrou } = await import("@/services/_commun");

/* --- Images factices : en-tête PNG 1000 × 1500 (2:3) ou 1080 × 1920 (9:16) --- */
function png(l: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, l);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

const M = "2098-12-01T08:00:00.000Z";
const MO = 1024 * 1024;
const SHA_VIDEO = "a".repeat(64);
const SHA_VIGNETTE = "b".repeat(64);
const CLE_VIDEO = "studio/dev/videos/video-1/sortie-9x16.mp4";
const CLE_VIGNETTE = "studio/dev/videos/video-1/apercu-1.png";

const COMPTE = "compte-pin";
const CANAUX: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
];

function ficheVideo(p: Partial<Fichier> = {}): Fichier {
  return {
    id: "f-video",
    cleStockage: CLE_VIDEO,
    nom: "sortie-9x16.mp4",
    mime: "video/mp4",
    taille: 4 * MO,
    sha256: SHA_VIDEO,
    largeur: 1080,
    hauteur: 1920,
    dureeSec: 12,
    origine: "fabrication",
    statut: "pret",
    creeLe: M,
    modifieLe: M,
    ...p,
  };
}

function ficheVignette(p: Partial<Fichier> = {}): Fichier {
  return {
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
    ...p,
  };
}

const PIN: EpingleVideoAConstruire = {
  titre: "Une méthode simple pour vos devis",
  description: "Trois étapes concrètes, sans jargon.",
  url: "https://axion-ia.com/article/devis",
  tableau: "Idées",
  texteAlternatif: "Une méthode simple pour préparer vos devis",
  contenuIA: false,
};

type ResultatV1f = Extract<Awaited<ReturnType<typeof fabriquerEpingleDepuisVideo>>, { ok: true }>;

/** Ligne de lot telle que V1f la fabrique RÉELLEMENT (même code que #1874). */
async function ligneVideo(vignette: Partial<Fichier> = {}): Promise<ResultatV1f> {
  const video = ficheVideo();
  const vg = ficheVignette(vignette);
  const fiches = new Map<string, Fichier>([["f-video", video], ["f-vignette", vg]]);
  const depsVideo: DepsEpingleDepuisVideo = {
    fichiers: { obtenir: async (id) => fiches.get(id) ?? null },
    stockage: { tailleObjet: async (cle) => (cle === video.cleStockage ? video.taille : null) },
    maintenant: () => M,
  };
  const r = await fabriquerEpingleDepuisVideo(
    { videoId: "video-1", fichierId: "f-video", vignetteFichierId: "f-vignette", resolution: "1080x1920", dureeSec: 12 },
    PIN,
    depsVideo,
  );
  if (!r.ok) throw new Error(`V1f a refusé la ligne de test : ${r.raisons.join(" ; ")}`);
  return r;
}

/* --- Dépôts et images de l'import --- */
let imagesParNom: Record<string, ImageDeposee>;
let imagesParCle: Map<string, ImageDeposee>;

function deposerVignette(r: ResultatV1f, octets?: Uint8Array): void {
  imagesParCle.set(r.image.cle, {
    cle: r.image.cle,
    debut: octets ?? png(r.image.largeur, r.image.hauteur),
    taille: r.image.taille,
    sha256: r.image.sha256,
  });
}

const ligneImage = (p: Record<string, unknown> = {}) => ({
  titre: "Titre image",
  description: "Description image",
  url: "https://axion-ia.com/article/image",
  tableau: "Idées",
  texteAlternatif: "Texte alternatif image",
  contenuIA: false,
  image: "classique.png",
  ...p,
});
const json = (...lignes: unknown[]) => JSON.stringify({ version: 1, epingles: lignes });
const saisie = (j: string, p: Partial<SaisieLot> = {}): SaisieLot => ({
  json: j,
  compte: COMPTE,
  jourDepart: "2099-01-05",
  heures: ["08:30", "12:30", "17:30", "21:00"],
  ...p,
});

function deps(): DepsLot {
  const d = depots();
  return {
    maintenant: () => M,
    domaineSite: async () => "axion-ia.com",
    canaux: async () => CANAUX,
    heuresCadence: async () => ({ heures: ["08:30", "12:30", "17:30", "21:00"], ecartMinMinutes: 210 }),
    image: async (nom: string) => imagesParNom[nom] ?? null,
    imageParCle: async (cle: string) => imagesParCle.get(cle) ?? null,
    appliquerLot: async (lot) => appliquerLot(lot),
    verrou: sousVerrou,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

beforeEach(() => {
  reinitialiserDepots();
  imagesParNom = {};
  imagesParCle = new Map();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("V1h · ligne vidéo de V1f dans l'import", () => {
  it("analyserLot l'accepte et importerLot range epingle.video + la clé calculée sur la VIDÉO", async () => {
    const r = await ligneVideo();
    deposerVignette(r);
    const cleVideo = cleEpingle({ lien: PIN.url, imageSha256: SHA_VIDEO });
    const cleVignette = cleEpingle({ lien: PIN.url, imageSha256: SHA_VIGNETTE });
    expect(cleVideo).not.toBe(cleVignette);
    expect(r.cle).toBe(cleVideo);

    // Preuve que la vignette est lue par sa CLÉ DE STOCKAGE : par son nom, on ne trouverait qu'une vignette 2:3.
    imagesParNom["apercu-1.png"] = { cle: "decoy/apercu-1.png", debut: png(1000, 1500), taille: 4000, sha256: "e".repeat(64) };

    const s = saisie(json(r.ligne), { videos: { 1: { video: r.video, vignetteCle: r.image.cle } } });

    const rapport = await analyserLot(deps(), s);
    expect(rapport.lignes).toHaveLength(1);
    expect(rapport.lignes[0]).toMatchObject({ numero: 1, statut: "pret", raisons: [], cle: cleVideo, tableauId: `${COMPTE}:pin:111` });

    const res = await importerLot(deps(), s);
    expect(res).toMatchObject({ crees: 1, dejaLa: 0, refusees: 0, enAttente: 0 });
    const visuel = await depots().visuels.obtenir(idVisuelEpingle(cleVideo));
    expect(visuel?.epingle?.cle).toBe(cleVideo);
    expect(visuel?.epingle?.video).toEqual(r.video);
    expect(visuel?.epingle?.image).toEqual(r.image);
    expect(visuel?.epingle?.image.cle).toBe(CLE_VIGNETTE);
  });

  it("deux imports de la MÊME vidéo avec des vignettes différentes : même clé, le 2e est refusé comme doublon", async () => {
    const a = await ligneVideo({ cleStockage: "studio/dev/videos/video-1/apercu-1.png", sha256: SHA_VIGNETTE });
    const b = await ligneVideo({ cleStockage: "studio/dev/videos/video-1/apercu-2.png", sha256: "d".repeat(64) });
    deposerVignette(a);
    deposerVignette(b);
    // Même vidéo, donc même clé K1 malgré les vignettes différentes.
    expect(a.cle).toBe(b.cle);

    expect(await importerLot(deps(), saisie(json(a.ligne), { videos: { 1: { video: a.video, vignetteCle: a.image.cle } } }))).toMatchObject({ crees: 1 });

    const rapport = await analyserLot(deps(), saisie(json(b.ligne), { videos: { 1: { video: b.video, vignetteCle: b.image.cle } } }));
    expect(rapport.lignes[0]).toMatchObject({ statut: "deja-la", cle: a.cle, raisons: ["déjà importée"] });
    expect(await importerLot(deps(), saisie(json(b.ligne), { videos: { 1: { video: b.video, vignetteCle: b.image.cle } } }))).toMatchObject({ crees: 0, dejaLa: 1 });
    // Un seul visuel rangé, et ses vignettes n'ont pas été confondues.
    const vs = await depots().visuels.lister((v) => v.famille === "epingle");
    expect(vs).toHaveLength(1);
    expect(vs[0].epingle?.image.cle).toBe(a.image.cle);
  });

  it("vignette 2:3 avec video → refus (9:16 exigé)", async () => {
    const r = await ligneVideo({ largeur: 1000, hauteur: 1500 });
    deposerVignette(r);
    const rapport = await analyserLot(deps(), saisie(json(r.ligne), { videos: { 1: { video: r.video, vignetteCle: r.image.cle } } }));
    expect(rapport.lignes[0].statut).toBe("refusee");
    expect(rapport.lignes[0].raisons.join(" ")).toContain("9:16");
    expect(await importerLot(deps(), saisie(json(r.ligne), { videos: { 1: { video: r.video, vignetteCle: r.image.cle } } }))).toMatchObject({ crees: 0, refusees: 1 });
  });
});

describe("V1h · aucune régression sans vidéo", () => {
  it("ligne image classique : rapport et visuel strictement identiques (toStrictEqual)", async () => {
    imagesParNom["classique.png"] = { cle: "epingles/pinterest/2x3/classique.png", debut: png(1000, 1500), taille: 4000, sha256: "1".repeat(64) };
    const attendue = cleEpingle({ lien: "https://axion-ia.com/article/image", imageSha256: "1".repeat(64) });
    const j = json(ligneImage());

    const rapport = await analyserLot(deps(), saisie(j));
    const { placement, ...ligne } = rapport.lignes[0];
    expect(ligne).toStrictEqual({ numero: 1, cle: attendue, statut: "pret", raisons: [], tableauId: `${COMPTE}:pin:111` });
    expect(placement).toStrictEqual({ cle: attendue, tableau: `${COMPTE}:pin:111`, jour: "2099-01-05", heure: "08:30", instant: "2099-01-05T07:30:00.000Z" });

    expect(await importerLot(deps(), saisie(j))).toMatchObject({ crees: 1 });
    const visuel = await depots().visuels.obtenir(idVisuelEpingle(attendue));
    // Aucun champ `video` : l'épingle image est rangée exactement comme avant.
    expect(visuel?.epingle).toStrictEqual({
      titre: "Titre image",
      lien: "https://axion-ia.com/article/image",
      texteAlternatif: "Texte alternatif image",
      contenuIA: false,
      cle: attendue,
      image: { cle: "epingles/pinterest/2x3/classique.png", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: "1".repeat(64), taille: 4000 },
    });
  });

  it("vignette 9:16 SANS video → refus 2:3 comme avant", async () => {
    imagesParNom["classique.png"] = { cle: "epingles/pinterest/2x3/classique.png", debut: png(1080, 1920), taille: 4000, sha256: "2".repeat(64) };
    const rapport = await analyserLot(deps(), saisie(json(ligneImage())));
    expect(rapport.lignes[0].statut).toBe("refusee");
    expect(rapport.lignes[0].raisons.join(" ")).toContain("2:3");
  });
});
