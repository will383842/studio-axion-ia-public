/** Câblage du calendrier : rangées de cadence, bilan par format (cibles réglables), pastilles. Fonctions pures. */
import { describe, expect, it } from "vitest";
import { CIBLES_FORMAT_DEFAUT, type CiblesFormat } from "@/domaine/cadence/cibles-format";
import { bilanSemaine, formatAutorise, formatDe, TOUS_RESEAUX } from "@/domaine/calendrier/format-editorial";
import { CIBLES_EN_ATTENTE, bilanDesEntrees, ciblesDepuisReglages, entreeCompteur, formatDeEntree, pastillesDesEntrees, rangeesDeCadence } from "@/components/calendrier/rangees-calendrier";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11"; // mercredi ; semaine du 9 au 15
type Entree = EntreeCarte & { premierCommentaire?: string };
const e = (cle: string, o: Partial<Entree> = {}): Entree => ({ cle, jour: AUJ, reseau: "instagram", type: "image", etat: "programme", ...o });
const cibles = (o: Partial<CiblesFormat> = {}): CiblesFormat => ({ ...CIBLES_FORMAT_DEFAUT, ...o });
const SEMAINE = ["linkedin", "instagram", "facebook", "tiktok", "pinterest"] as const;

describe("formats : ajouts du câblage", () => {
  it("vidéo non reel sur TikTok ou Shorts : vidéo courte ; reel et autres réseaux inchangés", () => {
    const v = { jour: AUJ, type: "video" as const };
    expect(formatDe({ ...v, reseau: "tiktok" })).toBe("video-courte");
    expect(formatDe({ ...v, reseau: "youtube-shorts" })).toBe("video-courte");
    expect(formatDe({ ...v, reseau: "tiktok", ratio: "9:16", dureeSec: 20 })).toBe("reel");
    expect(formatDe({ ...v, reseau: "youtube" })).toBe("video-longue");
    expect(formatDe({ ...v, reseau: "instagram" })).toBe("video-longue");
  });

  it("article : marque posée, après la story", () => {
    expect(formatDe({ jour: AUJ, reseau: "linkedin", type: "image", article: true })).toBe("article");
    expect(formatDe({ jour: AUJ, reseau: "instagram", type: "image", article: true, story: true })).toBe("story");
  });

  it("« tous » : permis si le format l'est quelque part", () => {
    expect(formatAutorise("carrousel", TOUS_RESEAUX)).toBe(true);
    expect(formatAutorise("inconnu", TOUS_RESEAUX)).toBe(false);
  });

  it("bilan : semaine montrée distincte du jour courant", () => {
    const c = [{ format: "epingle" as const, reseau: "pinterest", parSemaine: 7 }];
    expect(bilanSemaine([], c, AUJ, "2026-11-02").lignes[0].joursManques).toHaveLength(7);
    expect(bilanSemaine([], c, AUJ, "2026-11-23").lignes[0].joursManques).toHaveLength(0);
    expect(() => bilanSemaine([], c, AUJ, "pas-un-jour")).toThrow(RangeError);
  });
});

describe("ciblesDepuisReglages", () => {
  it("une cible par réglage suivi ; l'animée attend #2005 ; une cible à 0 est écartée", () => {
    const c = ciblesDepuisReglages(cibles());
    expect(c.find((x) => x.format === "epingle")).toMatchObject({ reseau: "pinterest", parSemaine: 28 });
    expect(c.find((x) => x.format === "carrousel")).toMatchObject({ reseau: TOUS_RESEAUX, parSemaine: 3 });
    expect(c.some((x) => x.format === "infographie-animee")).toBe(false);
    expect(CIBLES_EN_ATTENTE).toContain("infographiesAnimees");
    expect(c.some((x) => x.format === "video-courte")).toBe(false);
    expect(ciblesDepuisReglages(cibles({ videosCourtes: 2 })).some((x) => x.format === "video-courte" && x.parSemaine === 2)).toBe(true);
  });

  it("les cibles réglées changent le bilan", () => {
    const entrees = [e("p1", { reseau: "pinterest" }), e("p2", { reseau: "pinterest", jour: "2026-11-12" })];
    const ligne = (c: CiblesFormat) => bilanDesEntrees(entrees, c, AUJ).lignes.find((l) => l.format === "epingle")!;
    expect(ligne(cibles({ epinglesPinterest: 28 }))).toMatchObject({ cible: 28, programme: 2, manque: 26 });
    expect(ligne(cibles({ epinglesPinterest: 2 }))).toMatchObject({ cible: 2, programme: 2, manque: 0 });
  });
});

describe("bilanDesEntrees", () => {
  it("compte les carrousels de tous les réseaux ; ignore idées, essais et cartes manquées", () => {
    const entrees = [
      e("c1", { type: "carrousel", reseau: "linkedin" }),
      e("c2", { type: "carrousel", reseau: "instagram" }),
      e("c3", { type: "carrousel", etat: "idee" }),
      e("c4", { type: "carrousel", etat: "essai" }),
      e("c5", { type: "carrousel", etat: "manquee" }),
    ];
    const l = bilanDesEntrees(entrees, cibles(), AUJ).lignes.find((x) => x.format === "carrousel")!;
    expect(l).toMatchObject({ reseau: TOUS_RESEAUX, cible: 3, programme: 2, manque: 1, autorise: true });
  });

  it("stories, reels (marque de la carte) et vidéos longues YouTube", () => {
    const entrees = [e("s1", { story: true }), e("r1", { type: "video", reel: true }), e("y1", { type: "video", reseau: "youtube" })];
    const b = bilanDesEntrees(entrees, cibles(), AUJ);
    const ligne = (f: string, r: string) => b.lignes.find((l) => l.format === f && l.reseau === r)!;
    expect(ligne("story", "instagram").programme).toBe(1);
    expect(ligne("reel", "instagram").programme).toBe(1);
    expect(ligne("video-longue", "youtube").programme).toBe(1);
  });
});

describe("rangeesDeCadence", () => {
  it("chaque réseau a ses rangées, avec cible, programmé, manque et jours attendus", () => {
    const entrees = [e("s1", { story: true }), e("s2", { story: true }), e("p1", { reseau: "pinterest" })];
    const rangees = rangeesDeCadence(cibles(), entrees, SEMAINE);
    const par = (id: string) => rangees.find((r) => r.id === id)!;
    expect(par("instagram-stories")).toMatchObject({ cible: 7, programme: 2, manque: 5, joursAttendus: [1, 2, 3, 4, 5, 6, 7] });
    expect(par("pinterest-epingles")).toMatchObject({ cible: 28, programme: 1, manque: 27 });
    expect(par("instagram-publications").cible).toBeUndefined();
    expect(rangees.map((r) => r.id).filter((id) => id.startsWith("instagram"))).toEqual(["instagram-publications", "instagram-stories", "instagram-reels"]);
  });

  it("la rangée « Articles » existe sur LinkedIn et Facebook et n'accepte que les articles", () => {
    const rangees = rangeesDeCadence(cibles(), [], SEMAINE);
    const articles = rangees.filter((r) => r.id.endsWith("-articles"));
    expect(articles.map((r) => r.reseau).sort()).toEqual(["facebook", "linkedin"]);
    const art = articles.find((r) => r.reseau === "linkedin")!;
    expect(art.accepte(e("a1", { reseau: "linkedin", article: true }))).toBe(true);
    expect(art.accepte(e("a2", { reseau: "linkedin" }))).toBe(false);
    expect(rangees.find((r) => r.id === "linkedin-publications")!.accepte(e("a1", { reseau: "linkedin", article: true }))).toBe(false);
  });

  it("chaque publication est acceptée par une seule rangée de son réseau ; Pinterest hors épingle va au secours de la grille", () => {
    const rangees = rangeesDeCadence(cibles(), [], SEMAINE);
    for (const entree of [e("x1", { reseau: "linkedin" }), e("x2", { story: true }), e("x3", { type: "video", reel: true, reseau: "facebook" }), e("x4", { reseau: "tiktok", type: "video" })]) {
      expect(rangees.filter((r) => r.reseau === entree.reseau && r.accepte(entree))).toHaveLength(1);
    }
    expect(rangees.filter((r) => r.reseau === "pinterest" && r.accepte(e("v", { reseau: "pinterest", type: "video" })))).toHaveLength(0);
  });

  it("une cible à 0 : la rangée n'a ni cible ni jours attendus (pas de faux manque)", () => {
    const r = rangeesDeCadence(cibles({ reelsFacebook: 0 }), [], SEMAINE).find((x) => x.id === "facebook-reels")!;
    expect(r.cible).toBeUndefined();
    expect(r.joursAttendus).toBeUndefined();
  });
});

describe("formatDeEntree et entreeCompteur", () => {
  it("la carte réduite se classe comme la carte entière", () => {
    const entrees = [e("s", { story: true }), e("r", { type: "video", reel: true }), e("p", { reseau: "pinterest" }), e("t", { reseau: "tiktok", type: "video" })];
    for (const x of entrees) expect(formatDeEntree(entreeCompteur(x))).toBe(formatDeEntree(x));
    expect(entrees.map(formatDeEntree)).toEqual(["story", "reel", "epingle", "video-courte"]);
  });

  it("la carte réduite ne garde ni titre ni média signé", () => {
    const r = entreeCompteur({ ...e("a"), titre: "secret", media: { ratio: "9:16", dureeSec: 30, url: "https://signe" } } as never);
    expect(JSON.stringify(r)).not.toContain("secret");
    expect(JSON.stringify(r)).not.toContain("signe");
    expect(r.media).toEqual({ ratio: "9:16", dureeSec: 30 });
  });
});

describe("pastillesDesEntrees", () => {
  it("premier commentaire connu : oui ou non ; inconnu : à vérifier (non évalué)", () => {
    const m = pastillesDesEntrees([e("a", { premierCommentaire: "Voici le lien" }), e("b", { premierCommentaire: "  " }), e("c")]);
    expect(m.get("a")?.commentaire.etat).toBe("oui");
    expect(m.get("b")?.commentaire.etat).toBe("non");
    expect(m.get("c")?.commentaire.etat).toBe("non-evalue");
    expect(m.get("c")?.commentaire.etiquette).toBe("1er commentaire : à vérifier");
  });

  it("story, TikTok et Pinterest : sans objet, aucune pastille", () => {
    expect(pastillesDesEntrees([e("s", { story: true }), e("t", { reseau: "tiktok" }), e("p", { reseau: "pinterest" })]).size).toBe(0);
  });
});
