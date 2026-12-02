import { describe, expect, it } from "vitest";
import { CIBLES_FORMAT_DEFAUT, borneCible, CLES_CIBLES_FORMAT, ecrireCibles, ETIQUETTES_CIBLES_FORMAT, lireCibles } from "@/domaine/cadence/cibles-format";

describe("cibles par format", () => {
  it("valeurs de départ décidées", () => {
    expect(CIBLES_FORMAT_DEFAUT).toMatchObject({
      epinglesPinterest: 28, storiesInstagram: 7, storiesFacebook: 7, reelsInstagram: 5, reelsFacebook: 3,
      videosLonguesYoutube: 1, carrousels: 3, infographies: 2, infographiesAnimees: 1, videosCourtes: 0,
      videosLinkedin: 2, videosTiktok: 5, shortsYoutube: 0,
    });
  });
  it("absent ou illisible : défaut, sans exception", () => {
    for (const brut of [undefined, null, 42, "{pas du json", "[]", [], NaN, { carrousels: "x" }]) {
      expect(() => lireCibles(brut)).not.toThrow();
      expect(lireCibles(brut)).toEqual(CIBLES_FORMAT_DEFAUT);
    }
    expect(lireCibles(undefined)).toEqual(CIBLES_FORMAT_DEFAUT);
    expect(lireCibles({ carrousels: "x", infographies: -1, reelsInstagram: 100, storiesFacebook: 2.5 })).toEqual(CIBLES_FORMAT_DEFAUT);
  });
  it("garde les valeurs valides, nombre ou texte, JSON compris", () => {
    expect(lireCibles({ carrousels: 4, infographies: "0" }).carrousels).toBe(4);
    expect(lireCibles({ infographies: "0" }).infographies).toBe(0);
    expect(lireCibles('{"epinglesPinterest":30}').epinglesPinterest).toBe(30);
  });
  it("bornes : 0 et 99 acceptés, 100, -1, NaN refusés", () => {
    expect(lireCibles({ carrousels: 99, infographies: 0 })).toMatchObject({ carrousels: 99, infographies: 0 });
    expect(lireCibles({ carrousels: "99", infographies: "0" })).toMatchObject({ carrousels: 99, infographies: 0 });
    for (const mauvais of ["100", 100, "-1", -1, NaN]) {
      expect(lireCibles({ carrousels: mauvais }).carrousels).toBe(CIBLES_FORMAT_DEFAUT.carrousels);
    }
  });
  it("borneCible écrête", () => {
    expect(borneCible(150)).toBe(99);
    expect(borneCible(-3)).toBe(0);
    expect(borneCible(NaN)).toBe(0);
    expect(borneCible(4.9)).toBe(4);
  });
  it("ecrireCibles normalise et écarte les clés inconnues", () => {
    const sortie = ecrireCibles({ carrousels: 5, bidon: 9, reelsFacebook: 500 } as never);
    expect(sortie.carrousels).toBe(5);
    expect(sortie.reelsFacebook).toBe(3);
    expect(Object.keys(sortie).sort()).toEqual([...CLES_CIBLES_FORMAT].sort());
  });

  it("ancienne donnée sans les nouvelles clés vidéo : valeurs par défaut, anciennes valeurs gardées", () => {
    const vieux = lireCibles({ epinglesPinterest: 10, videosCourtes: 3 });
    expect(vieux).toMatchObject({ epinglesPinterest: 10, videosCourtes: 3, videosLinkedin: 2, videosTiktok: 5, shortsYoutube: 0 });
    expect(lireCibles(JSON.stringify({ carrousels: 1 }))).toMatchObject({ videosLinkedin: 2, videosTiktok: 5, shortsYoutube: 0 });
  });
  it("les cibles vidéo par réseau s'écrivent, bornées", () => {
    expect(ecrireCibles({ videosLinkedin: 4, videosTiktok: 0, shortsYoutube: 3 })).toMatchObject({ videosLinkedin: 4, videosTiktok: 0, shortsYoutube: 3 });
    expect(ETIQUETTES_CIBLES_FORMAT.videosLinkedin).toBe("Vidéos LinkedIn");
    expect(ETIQUETTES_CIBLES_FORMAT.videosTiktok).toBe("Vidéos TikTok");
    expect(ETIQUETTES_CIBLES_FORMAT.shortsYoutube).toBe("Shorts YouTube");
  });
});
