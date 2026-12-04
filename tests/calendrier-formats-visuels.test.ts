import { describe, expect, it } from "vitest";
import { FORMATS_EDITORIAUX, formatDe, type FormatEditorial } from "@/domaine/calendrier/format-editorial";
import { formatAfficheDeEntree } from "@/components/calendrier/rangees-calendrier";
import { FORMATS_AFFICHES, ORDRE_FORMATS_AFFICHES, bouge, formatAfficheDepuisEditorial, formatAfficheSimple, nombreVisuels } from "@/components/calendrier/formats-visuels";
import { ICONES } from "@/components/ui/Icone";

describe("formats affichés : tableau", () => {
  it("onze formats, dans l'ordre du plan, avec des icônes qui existent", () => {
    expect(ORDRE_FORMATS_AFFICHES).toEqual(["image", "carrousel", "infographie", "infographie-animee", "video", "reel", "short", "video-longue", "epingle", "article", "story"]);
    for (const f of ORDRE_FORMATS_AFFICHES) expect(Object.keys(ICONES), f).toContain(FORMATS_AFFICHES[f].icone);
  });
  it("bouge : seulement vidéo, reel, short, vidéo longue, infographie animée, et story vidéo", () => {
    const qui = ORDRE_FORMATS_AFFICHES.filter((f) => bouge(f));
    expect(qui).toEqual(["infographie-animee", "video", "reel", "short", "video-longue"]);
    expect(bouge("story")).toBe(false);
    expect(bouge("story", "image")).toBe(false);
    expect(bouge("story", "video")).toBe(true);
    expect(bouge("carrousel", "video")).toBe(false);
  });
});

describe("formats affichés : du format éditorial", () => {
  const cas: [FormatEditorial, string, string | null][] = [
    ["post", "linkedin", "image"],
    ["epingle", "pinterest", "epingle"],
    ["carrousel", "instagram", "carrousel"],
    ["infographie", "pinterest", "infographie"],
    ["infographie-animee", "tiktok", "infographie-animee"],
    ["story", "instagram", "story"],
    ["reel", "instagram", "reel"],
    ["article", "linkedin", "article"],
    ["video-courte", "youtube-shorts", "short"],
    ["video-courte", "tiktok", "video"],
    ["video-longue", "youtube", "video-longue"],
    ["video-longue", "linkedin", "video"],
    ["video-longue", "facebook", "video"],
    ["inconnu", "instagram", null],
  ];
  it.each(cas)("%s sur %s : %s", (f, reseau, attendu) => {
    expect(formatAfficheDepuisEditorial(f, reseau, "video")).toBe(attendu);
  });
  it("couvre tous les formats éditoriaux", () => {
    expect(new Set(cas.map((c) => c[0]))).toEqual(new Set(FORMATS_EDITORIAUX));
  });
});

describe("formats affichés : repli simple", () => {
  const cas: [Parameters<typeof formatAfficheSimple>[0], string][] = [
    [{ reseau: "instagram", type: "video", story: true }, "story"],
    [{ reseau: "linkedin", type: "image", article: true }, "article"],
    [{ reseau: "linkedin", type: "video", animee: true }, "infographie-animee"],
    [{ reseau: "instagram", type: "video", reel: true }, "reel"],
    [{ reseau: "facebook", type: "video", reel: true }, "reel"],
    [{ reseau: "linkedin", type: "video", reel: true }, "video"],
    [{ reseau: "tiktok", type: "video", reel: true }, "video"],
    [{ reseau: "youtube-shorts", type: "video" }, "short"],
    [{ reseau: "youtube", type: "video" }, "video-longue"],
    [{ reseau: "tiktok", type: "video" }, "video"],
    [{ reseau: "instagram", type: "carrousel" }, "carrousel"],
    [{ reseau: "linkedin", type: "infographie" }, "infographie"],
    [{ reseau: "pinterest", type: "image" }, "epingle"],
    [{ reseau: "linkedin", type: "image" }, "image"],
  ];
  it.each(cas)("%j : %s", (e, attendu) => {
    expect(formatAfficheSimple(e)).toBe(attendu);
  });
});

describe("formats affichés : nombre de visuels", () => {
  it("2 pages ou plus seulement", () => {
    expect(nombreVisuels({ media: { pages: ["a"] } })).toBeNull();
    expect(nombreVisuels({ media: { pages: ["a", "b", "c", "d", "e", "f"] } })).toBe(6);
    expect(nombreVisuels({})).toBeNull();
    expect(nombreVisuels({ visuels: 4 })).toBe(4);
    expect(nombreVisuels({ visuels: 1 })).toBeNull();
  });
});

describe("formats affichés : les deux chemins s'accordent", () => {
  const reseaux = ["linkedin", "instagram", "facebook", "tiktok", "youtube", "youtube-shorts", "pinterest"] as const;
  const types = ["image", "video", "carrousel", "infographie"] as const;
  it("matrice réseau × type : même format avec ou sans marques, sauf les cas où le repli est plus fin", () => {
    for (const reseau of reseaux) {
      for (const type of types) {
        const e = { cle: "k", jour: "2026-11-11", reseau, type, etat: "programme" as const };
        const depuis = formatAfficheDeEntree(e);
        const fin = formatDe({ jour: e.jour, reseau, type });
        const attendu = formatAfficheDepuisEditorial(fin, reseau, type) ?? formatAfficheSimple(e);
        expect(depuis, `${reseau}/${type}`).toBe(attendu);
        // Concordance : le repli donne la même famille que le chemin éditorial (vidéo ≈ vidéo, etc.).
        const simple = formatAfficheSimple(e);
        expect(bouge(simple), `${reseau}/${type} bouge`).toBe(bouge(depuis));
      }
    }
  });
  it("une vidéo LinkedIn marquée reel se lit « Vidéo »", () => {
    expect(formatAfficheDeEntree({ cle: "k", jour: "2026-11-11", reseau: "linkedin", type: "video", etat: "programme", reel: true })).toBe("video");
  });
  it("un reel Instagram marqué se lit « Reel » ; une vidéo YouTube Shorts « Short »", () => {
    expect(formatAfficheDeEntree({ cle: "k", jour: "2026-11-11", reseau: "instagram", type: "video", etat: "programme", reel: true })).toBe("reel");
    expect(formatAfficheDeEntree({ cle: "k", jour: "2026-11-11", reseau: "youtube-shorts", type: "video", etat: "programme" })).toBe("short");
  });
  it("une infographie animée se lit comme telle sur LinkedIn, pas sur Pinterest", () => {
    expect(formatAfficheDeEntree({ cle: "k", jour: "2026-11-11", reseau: "linkedin", type: "video", etat: "programme", animee: true })).toBe("infographie-animee");
    expect(formatAfficheDeEntree({ cle: "k", jour: "2026-11-11", reseau: "pinterest", type: "image", etat: "programme", animee: true })).toBe("epingle");
  });
});
