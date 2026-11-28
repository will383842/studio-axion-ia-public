/**
 * V1b : règles PURES d'une épingle vidéo (amendement V1 de l'ADR-0015) — MP4, 9:16 à ± 1 %, largeur ≥ 1 080 px,
 * 4 à 300 s, 1 Go au plus, une seule vidéo. Aucun mock, aucun dépôt, aucun appel réel.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EPINGLE_VIDEO_DUREE_MAX_SEC,
  EPINGLE_VIDEO_DUREE_MIN_SEC,
  EPINGLE_VIDEO_LARGEUR_MIN,
  EPINGLE_VIDEO_MIMES,
  EPINGLE_VIDEO_TAILLE_MAX,
  EPINGLE_VIDEO_TOLERANCE_RATIO,
  exactementUnMedia,
  raisonsVideoEpingle,
  videoEpingleValide,
  type VideoEpingle,
} from "@/domaine/epingles/video";

const GO = 1024 * 1024 * 1024;
const VIDEO: VideoEpingle = { mime: "video/mp4", largeur: 1080, hauteur: 1920, dureeSec: 10, taille: 5 * 1024 * 1024 };
const video = (p: Partial<VideoEpingle> = {}): VideoEpingle => ({ ...VIDEO, ...p });

describe("V1b · constantes de l'amendement V1", () => {
  it("fixe les bornes annoncées", () => {
    expect(EPINGLE_VIDEO_MIMES).toEqual(["video/mp4"]);
    expect(EPINGLE_VIDEO_LARGEUR_MIN).toBe(1080);
    expect(EPINGLE_VIDEO_DUREE_MIN_SEC).toBe(4);
    expect(EPINGLE_VIDEO_DUREE_MAX_SEC).toBe(300);
    expect(EPINGLE_VIDEO_TAILLE_MAX).toBe(GO);
    expect(EPINGLE_VIDEO_TOLERANCE_RATIO).toBe(0.01);
  });
});

describe("V1b · cas limites acceptés (bornes incluses)", () => {
  it("a) 1080 × 1920, 4 s et 300 s, 1 Go pile, mime en majuscules → valide", () => {
    expect(raisonsVideoEpingle(video())).toEqual([]);
    expect(videoEpingleValide(video())).toBe(true);
    expect(videoEpingleValide(video({ dureeSec: 4 }))).toBe(true);
    expect(videoEpingleValide(video({ dureeSec: 300 }))).toBe(true);
    expect(videoEpingleValide(video({ taille: GO }))).toBe(true);
    expect(videoEpingleValide(video({ mime: "VIDEO/MP4" }))).toBe(true);
  });
});

describe("V1b · refus hors bornes (une raison chacun)", () => {
  it("b) durée sous 4 s, au-delà de 300 s, taille 1 Go + 1 octet, 1078 × 1916 trop étroit", () => {
    expect(raisonsVideoEpingle(video({ dureeSec: 3.99 }))).toEqual(["vidéo : 4 secondes au moins"]);
    expect(raisonsVideoEpingle(video({ dureeSec: 300.01 }))).toEqual(["vidéo : 5 minutes au plus"]);
    expect(raisonsVideoEpingle(video({ taille: GO + 1 }))).toEqual(["vidéo : 1 Go au plus"]);
    expect(raisonsVideoEpingle(video({ largeur: 1078, hauteur: 1916 }))).toEqual(["vidéo : 1 080 px de large au moins"]);
  });
});

describe("V1b · ratio 9:16 à ± 1 %", () => {
  it("c) refuse 1080 × 1940 (≈ 1,03 %) et accepte 1080 × 1925 (≈ 0,26 %)", () => {
    const raisons = raisonsVideoEpingle(video({ largeur: 1080, hauteur: 1940 }));
    expect(raisons).toContain("vidéo : format 9:16 attendu (1080 × 1940 reçu)");
    expect(raisons).toHaveLength(1);
    expect(raisonsVideoEpingle(video({ largeur: 1080, hauteur: 1925 }))).toEqual([]);
  });

  it("c) refuse 1000 × 1500 (2:3) et 1920 × 1080 (16:9)", () => {
    const deuxTiers = raisonsVideoEpingle(video({ largeur: 1000, hauteur: 1500 }));
    expect(deuxTiers.some((r) => r.includes("9:16 attendu"))).toBe(true);
    const seizeNeuf = raisonsVideoEpingle(video({ largeur: 1920, hauteur: 1080 }));
    expect(seizeNeuf).toEqual(["vidéo : format 9:16 attendu (1920 × 1080 reçu)"]);
  });
});

describe("V1b · mime et dimensions illisibles", () => {
  it("d) refuse video/quicktime avec « MP4 attendu »", () => {
    expect(raisonsVideoEpingle(video({ mime: "video/quicktime" }))).toEqual(["vidéo : format MP4 attendu"]);
  });

  it("d) hauteur 0 → dimensions illisibles, sans ratio ni largeur", () => {
    const raisons = raisonsVideoEpingle(video({ hauteur: 0 }));
    expect(raisons).toEqual(["vidéo : dimensions illisibles"]);
    expect(raisons.some((r) => r.includes("9:16"))).toBe(false);
    expect(raisons.some((r) => r.includes("1 080"))).toBe(false);
  });

  it("d) NaN partout → plusieurs raisons, aucune exception", () => {
    expect(() => raisonsVideoEpingle(video({ largeur: NaN, hauteur: NaN, dureeSec: NaN, taille: NaN }))).not.toThrow();
    const raisons = raisonsVideoEpingle(video({ largeur: NaN, hauteur: NaN, dureeSec: NaN, taille: NaN }));
    expect(raisons).toContain("vidéo : dimensions illisibles");
    expect(raisons).toContain("vidéo : durée illisible");
    expect(raisons).toContain("vidéo : fichier vide");
    expect(raisons).toHaveLength(3);
    expect(raisons.some((r) => r.includes("9:16"))).toBe(false);
    expect(raisons.some((r) => r.includes("1 080"))).toBe(false);
  });
});

describe("V1b · vidéo absente", () => {
  it("e) null et undefined → illisible ou absente", () => {
    expect(raisonsVideoEpingle(null)).toEqual(["vidéo : illisible ou absente"]);
    expect(raisonsVideoEpingle(undefined)).toEqual(["vidéo : illisible ou absente"]);
    expect(videoEpingleValide(null)).toBe(false);
    expect(videoEpingleValide(undefined)).toBe(false);
  });
});

describe("V1b · exactement un média", () => {
  it("f) une image seule ou une vidéo seule suffit", () => {
    expect(exactementUnMedia({ images: 1, videos: 0, documents: 0 })).toBeNull();
    expect(exactementUnMedia({ images: 0, videos: 1, documents: 0 })).toBeNull();
  });

  it("f) tout le reste est refusé avec le même message", () => {
    const message = "une épingle porte exactement une image ou une vidéo (ni document, ni plusieurs médias)";
    for (const m of [
      { images: 1, videos: 1, documents: 0 },
      { images: 0, videos: 2, documents: 0 },
      { images: 0, videos: 0, documents: 1 },
      { images: 0, videos: 0, documents: 0 },
      { images: 2, videos: 0, documents: 0 },
    ]) {
      expect(exactementUnMedia(m)).toBe(message);
    }
  });
});

describe("V1b · module pur, sans branchement", () => {
  it("g) le fichier source ne contient ni server-only, ni alias @/, ni Date.now, ni fetch(", () => {
    const source = readFileSync(join(process.cwd(), "src/domaine/epingles/video.ts"), "utf8");
    expect(source).not.toContain("server-only");
    expect(source).not.toContain("@/");
    expect(source).not.toContain("Date.now");
    expect(source).not.toContain("fetch(");
  });
});
