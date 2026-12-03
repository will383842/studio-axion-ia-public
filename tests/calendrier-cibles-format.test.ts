import { describe, expect, it } from "vitest";
import { CIBLES_FORMAT_DEFAUT, borneCible, CLES_CIBLES_FORMAT, ecrireCibles, ETIQUETTES_CIBLES_FORMAT, GROUPES_CIBLES, lireCibles } from "@/domaine/cadence/cibles-format";
import { ciblesDepuisReglages, CIBLES_SUIVIES_AILLEURS } from "@/components/calendrier/rangees-calendrier";
import { RESEAUX_PAR_FORMAT } from "@/domaine/calendrier/format-editorial";
import { ORDRE_RESEAUX } from "@/components/calendrier/BarreFiltres";

describe("cibles par format", () => {
  it("valeurs de départ décidées", () => {
    expect(CIBLES_FORMAT_DEFAUT).toMatchObject({
      epinglesPinterest: 28, storiesInstagram: 7, storiesFacebook: 7, reelsInstagram: 5, reelsFacebook: 3,
      videosLonguesYoutube: 1, carrousels: 0, infographies: 0, infographiesAnimees: 0, videosCourtes: 0,
      carrouselsInstagram: 1, carrouselsLinkedin: 1, carrouselsTiktok: 1, carrouselsFacebook: 0,
      infographiesLinkedin: 1, infographiesPinterest: 1, infographiesInstagram: 0, infographiesFacebook: 0,
      animeesLinkedin: 1, animeesInstagram: 0, animeesFacebook: 0, animeesTiktok: 0,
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
    expect(lireCibles({ carrouselsLinkedin: 4, infographiesLinkedin: "0" })).toMatchObject({ carrouselsLinkedin: 4, infographiesLinkedin: 0 });
    expect(lireCibles('{"epinglesPinterest":30}').epinglesPinterest).toBe(30);
  });
  it("bornes : 0 et 99 acceptés, 100, -1, NaN refusés", () => {
    expect(lireCibles({ carrouselsLinkedin: 99, infographiesLinkedin: 0 })).toMatchObject({ carrouselsLinkedin: 99, infographiesLinkedin: 0 });
    expect(lireCibles({ carrouselsLinkedin: "99", infographiesLinkedin: "0" })).toMatchObject({ carrouselsLinkedin: 99, infographiesLinkedin: 0 });
    for (const mauvais of ["100", 100, "-1", -1, NaN]) {
      expect(lireCibles({ carrouselsLinkedin: mauvais }).carrouselsLinkedin).toBe(CIBLES_FORMAT_DEFAUT.carrouselsLinkedin);
    }
  });
  it("borneCible écrête", () => {
    expect(borneCible(150)).toBe(99);
    expect(borneCible(-3)).toBe(0);
    expect(borneCible(NaN)).toBe(0);
    expect(borneCible(4.9)).toBe(4);
  });
  it("ecrireCibles normalise et écarte les clés inconnues", () => {
    const sortie = ecrireCibles({ carrouselsInstagram: 5, bidon: 9, reelsFacebook: 500 } as never);
    expect(sortie.carrouselsInstagram).toBe(5);
    expect(sortie.reelsFacebook).toBe(3);
    expect(Object.keys(sortie).sort()).toEqual([...CLES_CIBLES_FORMAT].sort());
  });

  it("ancienne donnée sans les nouvelles clés vidéo : valeurs par défaut, anciennes valeurs gardées", () => {
    const vieux = lireCibles({ epinglesPinterest: 10, videosCourtes: 3 });
    expect(vieux).toMatchObject({ epinglesPinterest: 10, videosCourtes: 3, videosLinkedin: 2, videosTiktok: 5, shortsYoutube: 0 });
    expect(lireCibles(JSON.stringify({ carrouselsLinkedin: 1 }))).toMatchObject({ videosLinkedin: 2, videosTiktok: 5, shortsYoutube: 0 });
  });
  it("les cibles vidéo par réseau s'écrivent, bornées", () => {
    expect(ecrireCibles({ videosLinkedin: 4, videosTiktok: 0, shortsYoutube: 3 })).toMatchObject({ videosLinkedin: 4, videosTiktok: 0, shortsYoutube: 3 });
    expect(ETIQUETTES_CIBLES_FORMAT.videosLinkedin).toBe("Vidéos LinkedIn");
    expect(ETIQUETTES_CIBLES_FORMAT.videosTiktok).toBe("Vidéos TikTok");
    expect(ETIQUETTES_CIBLES_FORMAT.shortsYoutube).toBe("Shorts YouTube");
  });
});

describe("T15 · cibles par réseau", () => {
  it("ancien réglage {carrousels:3, infographies:2, infographiesAnimees:1} : répartition = valeurs de départ exactes", () => {
    expect(lireCibles({ carrousels: 3, infographies: 2, infographiesAnimees: 1 })).toEqual(CIBLES_FORMAT_DEFAUT);
  });
  it("{carrousels:5} : Instagram 2, LinkedIn 1, TikTok 1, Facebook 1 (tourniquet)", () => {
    expect(lireCibles({ carrousels: 5 })).toMatchObject({ carrouselsInstagram: 2, carrouselsLinkedin: 1, carrouselsTiktok: 1, carrouselsFacebook: 1, carrousels: 0 });
    expect(lireCibles({ infographies: 3 })).toMatchObject({ infographiesLinkedin: 1, infographiesPinterest: 1, infographiesInstagram: 1, infographiesFacebook: 0 });
    expect(lireCibles({ infographiesAnimees: 5 })).toMatchObject({ animeesLinkedin: 2, animeesInstagram: 1, animeesTiktok: 1, animeesFacebook: 1 });
  });
  it("une source qui a déjà une clé par réseau de la famille ignore la cible globale", () => {
    const r = lireCibles({ carrousels: 9, carrouselsFacebook: 2 });
    expect(r).toMatchObject({ carrouselsFacebook: 2, carrouselsInstagram: CIBLES_FORMAT_DEFAUT.carrouselsInstagram, carrouselsLinkedin: CIBLES_FORMAT_DEFAUT.carrouselsLinkedin });
    expect(r.carrousels).toBe(0);
  });
  it("une globale illisible n'est pas répartie", () => {
    expect(lireCibles({ carrousels: "x" })).toEqual(CIBLES_FORMAT_DEFAUT);
  });
  it("ecrireCibles écrit dans chaque globale la somme des cibles par réseau de sa famille ; videosCourtes reste à 0", () => {
    const s = ecrireCibles({ carrousels: 7, infographies: 7, infographiesAnimees: 7, videosCourtes: 7, carrouselsTiktok: 2, carrouselsInstagram: 3, carrouselsLinkedin: 0, carrouselsFacebook: 1 });
    expect(s).toMatchObject({ carrousels: 6, videosCourtes: 0, carrouselsTiktok: 2 });
    // Familles sans cible par réseau : l'ancien total (7) est réparti en tourniquet puis resommé, donc retrouvé tel quel.
    expect(s.infographies).toBe(7);
    expect(s.infographiesAnimees).toBe(7);
  });
  it("écrire puis relire ne répartit pas deux fois et garde les cibles par réseau", () => {
    const ecrit = ecrireCibles({ carrouselsInstagram: 3, carrouselsLinkedin: 0, carrouselsTiktok: 2, carrouselsFacebook: 1, infographiesLinkedin: 4, animeesTiktok: 2 });
    expect(ecrit.carrousels).toBe(6);
    const relu = lireCibles(ecrit);
    expect(relu).toMatchObject({ carrouselsInstagram: 3, carrouselsLinkedin: 0, carrouselsTiktok: 2, carrouselsFacebook: 1, infographiesLinkedin: 4, animeesTiktok: 2 });
    // les globales ne sont pas redistribuées : relire donne les mêmes cibles par réseau, et ré-écrire est stable
    expect(ecrireCibles(relu)).toEqual(ecrit);
    expect(lireCibles(JSON.parse(JSON.stringify(ecrit)))).toEqual(relu);
    expect(relu.carrousels).toBe(0);
  });
  it("une somme au-dessus de 99 est bornée à 99", () => {
    expect(ecrireCibles({ carrouselsInstagram: 99, carrouselsLinkedin: 99, carrouselsTiktok: 99, carrouselsFacebook: 99 }).carrousels).toBe(99);
  });
  it("les anciennes cibles ont un libellé qui le dit", () => {
    for (const cle of ["carrousels", "infographies", "infographiesAnimees", "videosCourtes"] as const) expect(ETIQUETTES_CIBLES_FORMAT[cle]).toContain("ancienne cible, plus comptée");
  });
  it("GROUPES_CIBLES couvre chaque clé montrée une fois, dans l'ordre des réseaux", () => {
    const toutes = GROUPES_CIBLES.flatMap((g) => g.champs.map((c) => c.cle));
    expect(new Set(toutes).size).toBe(toutes.length);
    const cachees = new Set<string>(["carrousels", "infographies", "infographiesAnimees", "videosCourtes", ...CIBLES_SUIVIES_AILLEURS]);
    expect([...toutes].sort()).toEqual(CLES_CIBLES_FORMAT.filter((c) => !cachees.has(c)).sort());
    expect(GROUPES_CIBLES.map((g) => g.reseau)).toEqual(ORDRE_RESEAUX);
  });
  it("chaque cible par réseau respecte RESEAUX_PAR_FORMAT", () => {
    const toutes = ciblesDepuisReglages(Object.fromEntries(CLES_CIBLES_FORMAT.map((c) => [c, 1])) as never);
    expect(toutes.length).toBeGreaterThan(15);
    for (const c of toutes) expect(RESEAUX_PAR_FORMAT[c.format], `${c.format} sur ${c.reseau}`).toContain(c.reseau);
    expect(toutes.some((c) => c.reseau === "tous")).toBe(false);
  });
});
