/** CAL-IMPORT-LOT-1 · règles pures d'import par type et réseau (tableau 2.2 de l'audit). */
import { describe, expect, it } from "vitest";
import { controlerMedias, deviner, faisabilite, formatsPossibles, premierCommentairePermis, type FormatImport, type TypeImport } from "@/domaine/calendrier/import-manuel";
import { verifierFormatImport } from "@/domaine/calendrier/formats-media";
import type { IdReseau } from "@/domaine/types";

const Mo = 1024 * 1024;
const RESEAUX: IdReseau[] = ["linkedin", "instagram", "facebook", "tiktok", "pinterest", "youtube"];
const O = true;
const N = false;

// Chaque ligne du tableau 2.2 : [type, format, LinkedIn, Instagram, Facebook, TikTok, Pinterest, YouTube]
const LIGNES: [string, TypeImport, FormatImport, ...boolean[]][] = [
  ["image seule", "image", "fil", O, O, O, N, O, N],
  ["infographie fixe", "image", "fil", O, O, O, N, O, N],
  ["infographie animée", "video", "fil", O, O, O, O, O, N], // YouTube : seulement en Short, voir plus bas
  ["carrousel en images", "carrousel", "fil", O, O, O, N, N, N],
  ["carrousel en PDF", "carrousel-pdf", "fil", O, N, N, N, N, N],
  ["vidéo", "video", "fil", O, O, O, O, O, N],
  ["reel", "video", "reel", N, O, O, N, N, N],
  ["short", "video", "short", N, N, N, N, N, O],
  ["story image", "image", "story", N, O, O, N, N, N],
  ["story vidéo", "video", "story", N, O, O, N, N, N],
];

describe("faisabilite : les 60 cases du tableau 2.2", () => {
  for (const [nom, type, format, ...attendus] of LIGNES) {
    RESEAUX.forEach((reseau, i) => {
      it(`${nom} × ${reseau} : ${attendus[i] ? "oui" : "non"}`, () => {
        const r = faisabilite(type, format, reseau);
        expect(r.ok).toBe(attendus[i]);
        if (!r.ok) expect(r.raison.length).toBeGreaterThan(10);
      });
    });
  }
  it("PDF sur Instagram et Facebook : demander les images", () => {
    for (const r of ["instagram", "facebook"] as const) {
      const f = faisabilite("carrousel-pdf", "fil", r);
      expect(f.ok).toBe(false);
      if (!f.ok) expect(f.raison).toMatch(/images.*JPG/);
    }
  });
  it("combinaison absurde refusée", () => {
    expect(faisabilite("carrousel", "story", "instagram").ok).toBe(false);
    expect(faisabilite("image", "reel", "instagram").ok).toBe(false);
  });
});

describe("deviner", () => {
  it("un fichier, plusieurs images, PDF, mélange", () => {
    expect(deviner([{ mime: "image/jpeg" }])).toBe("image");
    expect(deviner([{ mime: "image/jpeg" }, { mime: "image/png" }])).toBe("carrousel");
    expect(deviner([{ mime: "application/pdf" }])).toBe("carrousel-pdf");
    expect(deviner([{ mime: "video/mp4" }])).toBe("video");
    expect(deviner([{ mime: "video/mp4" }, { mime: "image/png" }])).toBeNull();
    expect(deviner([{ mime: "application/zip" }])).toBeNull();
    expect(deviner([])).toBeNull();
  });
});

describe("formatsPossibles", () => {
  const v = (dureeSec: number) => ({ mime: "video/mp4", taille: 1, largeur: 1080, hauteur: 1920, dureeSec });
  it("vidéo verticale : bornes exactes", () => {
    expect(formatsPossibles("video", v(2), "facebook")).toEqual(["fil", "short", "story"]);
    expect(formatsPossibles("video", v(3), "facebook")).toEqual(["fil", "reel", "short", "story"]);
    expect(formatsPossibles("video", v(60), "facebook")).toEqual(["fil", "reel", "short", "story"]);
    expect(formatsPossibles("video", v(61), "facebook")).toEqual(["fil", "short", "story"]);
    expect(formatsPossibles("video", v(120), "facebook")).toEqual(["fil", "short", "story"]);
    expect(formatsPossibles("video", v(180), "facebook")).toEqual(["fil", "short"]);
    expect(formatsPossibles("video", v(181), "facebook")).toEqual(["fil"]);
  });
  it("Reel Instagram : durée non contrôlée, 90 s accepté ; Facebook : 90 s refusé", () => {
    expect(formatsPossibles("video", v(90), "instagram")).toContain("reel");
    expect(formatsPossibles("video", v(90), "facebook")).not.toContain("reel");
  });
  it("vidéo horizontale ou sans mesure : fil seulement", () => {
    expect(formatsPossibles("video", { mime: "video/mp4", taille: 1, largeur: 1920, hauteur: 1080, dureeSec: 30 }, "facebook")).toEqual(["fil"]);
    expect(formatsPossibles("video", undefined, "facebook")).toEqual(["fil"]);
  });
  it("image verticale : story ; carrousel et PDF : fil", () => {
    expect(formatsPossibles("image", { mime: "image/jpeg", taille: 1, largeur: 1080, hauteur: 1920 }, "instagram")).toEqual(["fil", "story"]);
    expect(formatsPossibles("image", { mime: "image/jpeg", taille: 1, largeur: 1080, hauteur: 1080 }, "instagram")).toEqual(["fil"]);
    expect(formatsPossibles("carrousel", { mime: "image/jpeg", taille: 1, largeur: 1080, hauteur: 1920 }, "instagram")).toEqual(["fil"]);
  });
});

describe("premierCommentairePermis", () => {
  it("oui sur LinkedIn, Instagram, Facebook ; non ailleurs et pour toute story", () => {
    for (const r of ["linkedin", "instagram", "facebook"] as const) {
      expect(premierCommentairePermis(r, "fil")).toBe(true);
      expect(premierCommentairePermis(r, "story")).toBe(false);
    }
    for (const r of ["tiktok", "pinterest", "youtube", "youtube-shorts"] as const) expect(premierCommentairePermis(r, "fil")).toBe(false);
    expect(premierCommentairePermis("instagram", "reel")).toBe(true);
    expect(premierCommentairePermis("youtube", "short")).toBe(false);
  });
});

describe("controlerMedias : bornes exactes", () => {
  const vid = (dureeSec: number, extra = {}) => ({ mime: "video/mp4", taille: 5 * Mo, largeur: 1080, hauteur: 1920, dureeSec, ...extra });
  const img = (extra = {}) => ({ mime: "image/jpeg", taille: 1 * Mo, largeur: 1080, hauteur: 1350, ...extra });
  const ok = (r: ReturnType<typeof controlerMedias>) => r.ok;

  it("Reel Facebook : 3 et 60 s acceptés, 2 et 61 refusés", () => {
    expect(ok(controlerMedias("facebook", "reel", [vid(3)]))).toBe(true);
    expect(ok(controlerMedias("facebook", "reel", [vid(60)]))).toBe(true);
    expect(ok(controlerMedias("facebook", "reel", [vid(2)]))).toBe(false);
    expect(ok(controlerMedias("facebook", "reel", [vid(61)]))).toBe(false);
  });
  it("Reel Instagram vertical 90 s accepté ; Reel Facebook 90 s refusé", () => {
    expect(ok(controlerMedias("instagram", "reel", [vid(90)]))).toBe(true);
    expect(ok(controlerMedias("facebook", "reel", [vid(90)]))).toBe(false);
  });
  it("image de story hors 9:16 refusée ; dimensions illisibles (0 ou NaN) refusées", () => {
    expect(ok(controlerMedias("instagram", "story", [img()]))).toBe(false);
    expect(ok(controlerMedias("facebook", "story", [img({ largeur: 1080, hauteur: 1920 })]))).toBe(true);
    for (const extra of [{ largeur: 0, hauteur: 0 }, { largeur: NaN, hauteur: NaN }]) {
      const r = controlerMedias("facebook", "story", [img(extra)]);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.raisons.join(" ")).toMatch(/dimensions/);
    }
  });
  it("story Instagram : 3 et 60 s acceptés, 2 et 61 refusés", () => {
    expect(ok(controlerMedias("instagram", "story", [vid(3)]))).toBe(true);
    expect(ok(controlerMedias("instagram", "story", [vid(60)]))).toBe(true);
    expect(ok(controlerMedias("instagram", "story", [vid(2)]))).toBe(false);
    expect(ok(controlerMedias("instagram", "story", [vid(61)]))).toBe(false);
  });
  it("story Facebook : 1 et 120 s acceptés, 0,5 et 121 refusés", () => {
    expect(ok(controlerMedias("facebook", "story", [vid(1)]))).toBe(true);
    expect(ok(controlerMedias("facebook", "story", [vid(120)]))).toBe(true);
    expect(ok(controlerMedias("facebook", "story", [vid(0.5)]))).toBe(false);
    expect(ok(controlerMedias("facebook", "story", [vid(121)]))).toBe(false);
  });
  it("Short : 180 s accepté, 181 refusé ; horizontal refusé", () => {
    expect(ok(controlerMedias("youtube", "short", [vid(180)]))).toBe(true);
    expect(ok(controlerMedias("youtube", "short", [vid(181)]))).toBe(false);
    expect(ok(controlerMedias("youtube", "short", [vid(30, { largeur: 1920, hauteur: 1080 })]))).toBe(false);
  });
  it("carrousel : Facebook 10 oui / 11 non, Instagram 20 oui / 21 non, LinkedIn 20 oui / 21 non", () => {
    const n = (k: number) => Array.from({ length: k }, () => img());
    expect(ok(controlerMedias("facebook", "fil", n(10)))).toBe(true);
    expect(ok(controlerMedias("facebook", "fil", n(11)))).toBe(false);
    expect(ok(controlerMedias("instagram", "fil", n(20)))).toBe(true);
    expect(ok(controlerMedias("instagram", "fil", n(21)))).toBe(false);
    expect(ok(controlerMedias("linkedin", "fil", n(20)))).toBe(true);
    expect(ok(controlerMedias("linkedin", "fil", n(21)))).toBe(false);
  });
  it("PDF LinkedIn : 100 Mo accepté, 100 Mo + 1 octet refusé", () => {
    const pdf = (taille: number) => ({ mime: "application/pdf", taille });
    expect(ok(controlerMedias("linkedin", "fil", [pdf(100 * Mo)]))).toBe(true);
    const r = controlerMedias("linkedin", "fil", [pdf(100 * Mo + 1)]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.raisons).toEqual([expect.stringMatching(/trop lourd/)]);
  });
  it("ratio Instagram image : 4:5 et 1,91:1 acceptés, hors bornes refusés", () => {
    expect(ok(controlerMedias("instagram", "fil", [img({ largeur: 800, hauteur: 1000 })]))).toBe(true);
    expect(ok(controlerMedias("instagram", "fil", [img({ largeur: 1910, hauteur: 1000 })]))).toBe(true);
    expect(ok(controlerMedias("instagram", "fil", [img({ largeur: 799, hauteur: 1000 })]))).toBe(false);
    expect(ok(controlerMedias("instagram", "fil", [img({ largeur: 1911, hauteur: 1000 })]))).toBe(false);
  });
  it("PNG sur Instagram : à convertir, pas refusé ; PNG sur Facebook : rien à convertir", () => {
    const r = controlerMedias("instagram", "fil", [img({ mime: "image/png" })]);
    expect(r).toEqual({ ok: true, aConvertir: true });
    expect(controlerMedias("facebook", "fil", [img({ mime: "image/png" })])).toEqual({ ok: true, aConvertir: false });
  });
  it("épingle vidéo Pinterest : MP4 9:16, 1 Go inclus", () => {
    expect(ok(controlerMedias("pinterest", "fil", [vid(30, { taille: 1024 * Mo })]))).toBe(true);
    expect(ok(controlerMedias("pinterest", "fil", [vid(30, { taille: 1024 * Mo + 1 })]))).toBe(false);
    expect(ok(controlerMedias("pinterest", "fil", [vid(30, { largeur: 1920, hauteur: 1080 })]))).toBe(false);
    expect(verifierFormatImport("pinterest", { mime: "video/quicktime", taille: 1 * Mo }, "fil").ok).toBe(false);
  });
  it("D10 : vidéo 16:9 + Pinterest → la phrase exacte ; les autres réseaux gardent la leur", () => {
    const r = controlerMedias("pinterest", "fil", [vid(30, { largeur: 1920, hauteur: 1080 })]);
    expect(r).toEqual({ ok: false, raisons: ["Pinterest : la vidéo doit être verticale (9:16)"] });
    const ig = controlerMedias("instagram", "reel", [vid(30, { largeur: 1920, hauteur: 1080 })]);
    expect(ig.ok === false && ig.raisons).toEqual(["Il faut un format vertical 9:16."]);
  });
  it("D12 / TC6 : TikTok vidéo seulement ; YouTube n'accepte que des vidéos (phrases exactes)", () => {
    expect(faisabilite("image", "fil", "tiktok")).toEqual({ ok: false, raison: "TikTok : vidéo seulement (ni photo ni carrousel)." });
    expect(faisabilite("carrousel", "fil", "tiktok")).toEqual({ ok: false, raison: "TikTok : vidéo seulement (ni photo ni carrousel)." });
    for (const t of ["image", "carrousel", "carrousel-pdf"] as const) expect(faisabilite(t, "fil", "youtube")).toEqual({ ok: false, raison: "YouTube n'accepte que des vidéos." });
    expect(faisabilite("image", "fil", "youtube-shorts")).toEqual({ ok: false, raison: "YouTube n'accepte que des vidéos." });
    // Une vidéo ordinaire (non Short) garde sa phrase.
    expect(faisabilite("video", "fil", "youtube")).toMatchObject({ ok: false, raison: expect.stringContaining("seulement les Shorts") });
  });
  it("MOV accepté pour une story, pas pour un Reel", () => {
    expect(ok(controlerMedias("instagram", "story", [vid(10, { mime: "video/quicktime" })]))).toBe(true);
    expect(ok(controlerMedias("instagram", "reel", [vid(10, { mime: "video/quicktime" })]))).toBe(false);
  });
  it("une raison par écart ; type refusé = raison du tableau ; rien déposé", () => {
    const r = controlerMedias("facebook", "reel", [vid(90, { largeur: 1920, hauteur: 1080 })]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.raisons).toHaveLength(2);
    const p = controlerMedias("instagram", "fil", [{ mime: "application/pdf", taille: 1 * Mo }]);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.raisons[0]).toMatch(/JPG/);
    expect(controlerMedias("linkedin", "fil", []).ok).toBe(false);
  });
});
