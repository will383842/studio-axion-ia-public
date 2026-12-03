/**
 * V1d : une épingle peut porter une VIDÉO facultative. La clé de doublon se calcule alors sur `video.sha256` et non
 * sur la vignette `image.sha256` ; sans vidéo, la clé est EXACTEMENT celle d'avant (vignette). Aucun réseau.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cleEpingle, clesConnuesDuVisuel, normaliserLienEpingle } from "@/services/epingles/cle-epingle";

const LIEN = "https://exemple.fr/article";
const VIGNETTE = "a".repeat(64);
const VIDEO = "b".repeat(64);

const video = (sha256 = VIDEO) => ({
  cle: "epingles/pinterest/9x16/video.mp4",
  mime: "video/mp4" as const,
  largeur: 1080,
  hauteur: 1920,
  dureeSec: 12,
  taille: 4 * 1024 * 1024,
  sha256,
  videoId: "video-1",
});

/** Épingle telle que rangée sur le visuel : lien + vignette obligatoire, vidéo facultative. */
const epingle = (p: { video?: ReturnType<typeof video>; cle?: string } = {}) => ({
  lien: LIEN,
  image: { sha256: VIGNETTE },
  ...p,
});

/** Clé telle qu'elle était calculée AVANT la vidéo : `ep2-` + sha256(lien normalisé | sha de la vignette). */
function cleAvant(lien: string, shaImage: string): string {
  return `ep2-${createHash("sha256").update(`${normaliserLienEpingle(lien)}|${shaImage.toLowerCase()}`).digest("hex").slice(0, 16)}`;
}

describe("V1d · épingle vidéo : clé calculée sur la vidéo", () => {
  it("la clé vient de video.sha256, jamais de la vignette", () => {
    const cles = clesConnuesDuVisuel({ epingle: epingle({ video: video() }) });
    const surVideo = cleEpingle({ lien: LIEN, imageSha256: VIDEO });
    const surVignette = cleEpingle({ lien: LIEN, imageSha256: VIGNETTE });
    expect(surVideo).not.toBe(surVignette);
    expect(cles).toContain(surVideo);
    expect(cles).not.toContain(surVignette);
  });

  it("même vidéo + même lien = même clé, même si la vignette change", () => {
    const attendue = cleEpingle({ lien: LIEN, imageSha256: VIDEO });
    expect(clesConnuesDuVisuel({ epingle: epingle({ video: video() }) })).toEqual([attendue]);
    const autreVignette = clesConnuesDuVisuel({
      epingle: { lien: `${LIEN}/?utm_source=x`, image: { sha256: "c".repeat(64) }, video: video() },
    });
    expect(autreVignette).toEqual([attendue]);
  });

  it("même vidéo + lien différent → clé différente", () => {
    const autreLien = "https://exemple.fr/autre";
    expect(clesConnuesDuVisuel({ epingle: { lien: autreLien, image: { sha256: VIGNETTE }, video: video() } })).toEqual([
      cleEpingle({ lien: autreLien, imageSha256: VIDEO }),
    ]);
  });

  it("la clé déjà rangée reste reconnue, puis la clé vidéo recalculée", () => {
    const attendue = cleEpingle({ lien: LIEN, imageSha256: VIDEO });
    expect(clesConnuesDuVisuel({ epingle: epingle({ cle: "article-12-a", video: video() }) })).toEqual(["article-12-a", attendue]);
  });
});

describe("V1d · épingle image : clés exactement identiques à avant", () => {
  it("sans vidéo, la clé recalculée reste celle de la vignette", () => {
    const attendue = cleAvant(LIEN, VIGNETTE);
    expect(attendue).toBe(cleEpingle({ lien: LIEN, imageSha256: VIGNETTE }));
    expect(clesConnuesDuVisuel({ epingle: epingle() })).toEqual([attendue]);
  });

  it("clé rangée + clé unique recalculée, comme avant", () => {
    const attendue = cleAvant(LIEN, VIGNETTE);
    expect(clesConnuesDuVisuel({ epingle: { cle: "article-12-a", lien: LIEN, image: { sha256: VIGNETTE } } })).toEqual([
      "article-12-a",
      attendue,
    ]);
  });

  it("donnée mal formée : vidéo sans sha → repli sur la vignette, sans lever", () => {
    const attendue = cleAvant(LIEN, VIGNETTE);
    expect(clesConnuesDuVisuel({ epingle: { lien: LIEN, image: { sha256: VIGNETTE }, video: {} } })).toEqual([attendue]);
  });
});
