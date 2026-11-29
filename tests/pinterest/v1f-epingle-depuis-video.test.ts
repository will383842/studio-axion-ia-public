/**
 * V1f : fabriquer une épingle vidéo à partir d'une sortie de rendu du Studio.
 * Faux dépôts, faux stockage, aucune écriture, aucun réseau. Données fictives (exemple.fr / axion-ia.com).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { lireLotEpingles } from "@/domaine/epingles/format-lot";
import type { Fichier } from "@/domaine/types";
import { cleEpingle } from "@/services/epingles/cle-epingle";
import {
  fabriquerEpingleDepuisVideo,
  type DepsEpingleDepuisVideo,
  type EpingleVideoAConstruire,
  type SortieVideoDuStudio,
} from "@/services/epingles/epingle-depuis-video";

const M = "2098-12-01T08:00:00.000Z";
const MO = 1024 * 1024;
const GO = 1024 * MO;
const SHA_VIDEO = "a".repeat(64);
const SHA_VIGNETTE = "b".repeat(64);
const CLE_VIDEO = "studio/dev/videos/video-1/sortie-9x16.mp4";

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
    cleStockage: "studio/dev/videos/video-1/apercu-1.png",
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
const pin = (p: Partial<EpingleVideoAConstruire> = {}): EpingleVideoAConstruire => ({ ...PIN, ...p });

interface OptionsContexte {
  video?: Partial<Fichier>;
  /** `null` : aucune fiche d'aperçu ; absent : l'aperçu standard. */
  vignette?: Partial<Fichier> | null;
  /** Vrai : la sortie ne référence aucune vignette. */
  sansVignetteId?: boolean;
  /** Taille relue dans le stockage ; absente : celle de la fiche. `null` : objet absent. */
  tailleStockage?: number | null;
  /** Vrai : le stockage ne sait pas relire une taille. */
  stockageSansTaille?: boolean;
}

function contexte(o: OptionsContexte = {}) {
  const video = ficheVideo(o.video);
  const fiches = new Map<string, Fichier>([["f-video", video]]);
  if (o.vignette !== null) fiches.set("f-vignette", ficheVignette(o.vignette));

  const tailles = new Map<string, number>();
  if (o.tailleStockage !== null) tailles.set(video.cleStockage, o.tailleStockage ?? video.taille);

  const deps: DepsEpingleDepuisVideo = {
    fichiers: { obtenir: async (id) => fiches.get(id) ?? null },
    stockage: o.stockageSansTaille ? {} : { tailleObjet: async (cle) => tailles.get(cle) ?? null },
    maintenant: () => M,
  };

  const sortie = (p: Partial<SortieVideoDuStudio> = {}): SortieVideoDuStudio => ({
    videoId: "video-1",
    fichierId: "f-video",
    ...(o.sansVignetteId ? {} : { vignetteFichierId: "f-vignette" }),
    resolution: "1080x1920",
    dureeSec: 12,
    ...p,
  });

  return { deps, sortie, video };
}

const raisonsDe = (r: Awaited<ReturnType<typeof fabriquerEpingleDepuisVideo>>): string[] => (r.ok ? [] : r.raisons);

describe("V1f · vidéo prête conforme", () => {
  it("remplit video avec sha256 et taille de la fiche, et rend une ligne de lot lisible par l'import", async () => {
    const { deps, sortie } = contexte();
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(r.video).toEqual({
      cle: CLE_VIDEO,
      mime: "video/mp4",
      largeur: 1080,
      hauteur: 1920,
      dureeSec: 12,
      taille: 4 * MO,
      sha256: SHA_VIDEO,
      videoId: "video-1",
    });
    expect(r.image).toEqual({
      cle: "studio/dev/videos/video-1/apercu-1.png",
      largeur: 1080,
      hauteur: 1920,
      mime: "image/png",
      sha256: SHA_VIGNETTE,
      taille: 200_000,
    });
    expect(r.cle).toBe(cleEpingle({ lien: PIN.url, imageSha256: SHA_VIDEO }));
    expect(r.ligne).toEqual({
      titre: PIN.titre,
      description: PIN.description,
      url: PIN.url,
      tableau: PIN.tableau,
      texteAlternatif: PIN.texteAlternatif,
      contenuIA: false,
      cle: r.cle,
      image: "apercu-1.png",
    });
    expect(r.construiteLe).toBe(M);

    // La ligne a bien la forme attendue par l'import existant (aucune erreur de lecture).
    const lu = lireLotEpingles(JSON.stringify({ version: 1, epingles: [r.ligne] }), "axion-ia.com");
    expect(lu.ok).toBe(true);
    if (lu.ok) expect(lu.lignes[0].erreurs).toEqual([]);
  });

  it("prend largeur, hauteur et durée dans la SORTIE DE RENDU, pas dans la fiche", async () => {
    const { deps, sortie } = contexte({ video: { largeur: 720, hauteur: 1280, dureeSec: 99 } });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.video.largeur).toBe(1080);
    expect(r.video.hauteur).toBe(1920);
    expect(r.video.dureeSec).toBe(12);
  });

  it("deux appels sur la même vidéo donnent la même clé d'épingle (anti-doublon K1)", async () => {
    const { deps, sortie } = contexte();
    const [a, b] = await Promise.all([
      fabriquerEpingleDepuisVideo(sortie(), pin(), deps),
      fabriquerEpingleDepuisVideo(sortie(), pin({ titre: "Un autre titre pour la même vidéo" }), deps),
    ]);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.cle).toBe(b.cle);
    expect(a.cle).toBe(cleEpingle({ lien: PIN.url, imageSha256: SHA_VIDEO }));

    const autre = contexte({ video: { sha256: "c".repeat(64) } });
    const c = await fabriquerEpingleDepuisVideo(autre.sortie(), pin(), autre.deps);
    expect(c.ok && c.cle !== a.cle).toBe(true);
  });
});

describe("V1f · fiche Fichier du Studio", () => {
  it("fiche hors « pret » → refus", async () => {
    const { deps, sortie } = contexte({ video: { statut: "en_attente" } });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("pas encore prête");
  });

  it("fiche sans sha256 → refus", async () => {
    const { deps, sortie } = contexte({ video: { sha256: undefined } });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("sha256");
  });

  it("fiche introuvable → refus", async () => {
    const { deps: d, sortie } = contexte();
    const deps: DepsEpingleDepuisVideo = { ...d, fichiers: { obtenir: async () => null } };
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("introuvable");
  });
});

describe("V1f · taille relue dans le stockage", () => {
  it("relit la taille à la clé de stockage de la fiche", async () => {
    const { deps, sortie, video } = contexte();
    const cles: string[] = [];
    const avecEspion: DepsEpingleDepuisVideo = {
      ...deps,
      stockage: {
        tailleObjet: async (cle) => {
          cles.push(cle);
          return video.taille;
        },
      },
    };
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), avecEspion);
    expect(r.ok).toBe(true);
    expect(cles).toEqual([CLE_VIDEO]);
  });

  it("taille du stockage différente de celle de la fiche → refus", async () => {
    const { deps, sortie } = contexte({ tailleStockage: 4 * MO + 1 });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("taille du stockage");
  });

  it("objet absent du stockage → refus", async () => {
    const { deps, sortie } = contexte({ tailleStockage: null });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("absent du stockage");
  });

  it("stockage qui ne relit pas la taille → refus, jamais un passage en force", async () => {
    const { deps, sortie } = contexte({ stockageSansTaille: true });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("ne relit pas la taille");
  });
});

describe("V1f · mime et extension de la clé", () => {
  it("clé « .mov » → refus même avec un mime MP4", async () => {
    const { deps, sortie } = contexte({ video: { cleStockage: "studio/dev/videos/video-1/sortie.mov" } });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("finir par .mp4");
  });

  it("mime autre que « video/mp4 » → refus", async () => {
    const { deps, sortie } = contexte({ video: { mime: "video/quicktime" } });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r).join(" ")).toContain("video/mp4");
  });
});

describe("V1f · règles de la vidéo (raisonsVideoEpingle)", () => {
  it("3 s → refus « 4 secondes au moins »", async () => {
    const { deps, sortie } = contexte();
    const r = await fabriquerEpingleDepuisVideo(sortie({ dureeSec: 3 }), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r)).toContain("vidéo : 4 secondes au moins");
  });

  it("301 s → refus « 5 minutes au plus »", async () => {
    const { deps, sortie } = contexte();
    const r = await fabriquerEpingleDepuisVideo(sortie({ dureeSec: 301 }), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r)).toContain("vidéo : 5 minutes au plus");
  });

  it("1 000 px de large (1000 × 1500) → refus avec la raison de largeur", async () => {
    const { deps, sortie } = contexte();
    const r = await fabriquerEpingleDepuisVideo(sortie({ resolution: "1000x1500" }), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r)).toContain("vidéo : 1 080 px de large au moins");
  });

  it("16:9 (1920 × 1080) → refus avec la raison de format", async () => {
    const { deps, sortie } = contexte();
    const r = await fabriquerEpingleDepuisVideo(sortie({ resolution: "1920x1080" }), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r)).toContain("vidéo : format 9:16 attendu (1920 × 1080 reçu)");
  });

  it("plus de 1 Go → refus avec la raison de taille", async () => {
    const { deps, sortie } = contexte({ video: { taille: GO + 1 } });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r)).toContain("vidéo : 1 Go au plus");
  });

  it("résolution illisible → dimensions illisibles", async () => {
    const { deps, sortie } = contexte();
    const r = await fabriquerEpingleDepuisVideo(sortie({ resolution: "plein écran" }), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r)).toContain("vidéo : dimensions illisibles");
  });
});

describe("V1f · vignette obligatoire", () => {
  it("sans vignette → refus « vignette manquante »", async () => {
    const { deps, sortie } = contexte({ sansVignetteId: true });
    const r = await fabriquerEpingleDepuisVideo(sortie(), pin(), deps);
    expect(r.ok).toBe(false);
    expect(raisonsDe(r)).toContain("vignette manquante");
  });

  it("fiche d'aperçu absente ou incomplète → refus « vignette manquante »", async () => {
    const absente = contexte({ vignette: null });
    expect(raisonsDe(await fabriquerEpingleDepuisVideo(absente.sortie(), pin(), absente.deps))).toContain("vignette manquante");

    const sansEmpreinte = contexte({ vignette: { sha256: undefined } });
    expect(raisonsDe(await fabriquerEpingleDepuisVideo(sansEmpreinte.sortie(), pin(), sansEmpreinte.deps))).toContain("vignette manquante");

    const mauvaisMime = contexte({ vignette: { mime: "application/pdf" } });
    expect(raisonsDe(await fabriquerEpingleDepuisVideo(mauvaisMime.sortie(), pin(), mauvaisMime.deps))).toContain("vignette manquante");
  });
});
