/** Câblage du calendrier : rangées de cadence, bilan par format (cibles réglables), pastilles. Fonctions pures. */
import { describe, expect, it } from "vitest";
import { CIBLES_FORMAT_DEFAUT, type CiblesFormat } from "@/domaine/cadence/cibles-format";
import { bilanSemaine, formatAutorise, formatDe, TOUS_RESEAUX } from "@/domaine/calendrier/format-editorial";
import { CIBLES_SUIVIES_AILLEURS, annotationsAgenda, bilanDesEntrees, formatsDesEntrees, compte, compteursParCase, ciblesDepuisReglages, entreeCompteur, formatDeEntree, pastillesDesEntrees, rangeesDeCadence } from "@/components/calendrier/rangees-calendrier";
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
    expect(formatDe({ ...v, reseau: "tiktok", ratio: "9:16", dureeSec: 20 })).toBe("video-courte");
    expect(formatDe({ ...v, reseau: "youtube-shorts", ratio: "9:16", dureeSec: 20 })).toBe("video-courte");
    expect(formatDe({ ...v, reseau: "instagram", ratio: "9:16", dureeSec: 20 })).toBe("reel");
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
  it("une cible par réglage suivi ; l'animée est suivie (T8) ; une cible à 0 est écartée", () => {
    const c = ciblesDepuisReglages(cibles());
    expect(c.find((x) => x.format === "epingle")).toMatchObject({ reseau: "pinterest", parSemaine: 28 });
    expect(c.find((x) => x.format === "carrousel" && x.reseau === "instagram")).toMatchObject({ parSemaine: 1 });
    expect(c.find((x) => x.format === "infographie-animee")).toMatchObject({ reseau: "linkedin", parSemaine: CIBLES_FORMAT_DEFAUT.animeesLinkedin });
    expect(c.some((x) => x.reseau === TOUS_RESEAUX)).toBe(false);
    expect(c.some((x) => x.format === "story")).toBe(false);
    expect(CIBLES_SUIVIES_AILLEURS).toEqual(["storiesInstagram", "storiesFacebook"]);
    // Vidéos : une ligne par réseau ; l'ancienne cible « tous réseaux » n'est plus comptée (pas de double compte).
    expect(c.find((x) => x.format === "video-longue" && x.reseau === "linkedin")).toMatchObject({ parSemaine: 2 });
    expect(c.find((x) => x.format === "video-courte" && x.reseau === "tiktok")).toMatchObject({ parSemaine: 5 });
    expect(c.some((x) => x.reseau === "youtube-shorts")).toBe(false);
    expect(ciblesDepuisReglages(cibles({ videosCourtes: 2 })).some((x) => x.reseau === TOUS_RESEAUX && x.format === "video-courte")).toBe(false);
    expect(ciblesDepuisReglages(cibles({ shortsYoutube: 2 })).some((x) => x.format === "video-courte" && x.reseau === "youtube-shorts" && x.parSemaine === 2)).toBe(true);
  });

  it("les cibles réglées changent le bilan", () => {
    const entrees = [e("p1", { reseau: "pinterest" }), e("p2", { reseau: "pinterest", jour: "2026-11-12" })];
    const ligne = (c: CiblesFormat) => bilanDesEntrees(entrees, c, AUJ).lignes.find((l) => l.format === "epingle")!;
    expect(ligne(cibles({ epinglesPinterest: 28 }))).toMatchObject({ cible: 28, programme: 2, manque: 26 });
    expect(ligne(cibles({ epinglesPinterest: 2 }))).toMatchObject({ cible: 2, programme: 2, manque: 0 });
  });
});

describe("bilanDesEntrees", () => {
  it("compte les carrousels réseau par réseau (Instagram seulement chez Instagram) ; ignore idées, essais et cartes manquées", () => {
    const entrees = [
      e("c1", { type: "carrousel", reseau: "linkedin" }),
      e("c2", { type: "carrousel", reseau: "instagram" }),
      e("c3", { type: "carrousel", etat: "idee" }),
      e("c4", { type: "carrousel", etat: "essai" }),
      e("c5", { type: "carrousel", etat: "manquee" }),
    ];
    const lignes = bilanDesEntrees(entrees, cibles(), AUJ).lignes;
    const ligne = (reseau: string) => lignes.find((x) => x.format === "carrousel" && x.reseau === reseau)!;
    expect(ligne("instagram")).toMatchObject({ cible: 1, programme: 1, manque: 0, autorise: true });
    expect(ligne("linkedin")).toMatchObject({ cible: 1, programme: 1, manque: 0, autorise: true });
    expect(ligne("tiktok")).toMatchObject({ cible: 1, programme: 0, manque: 1 });
  });

  it("reels (marque de la carte) et vidéos longues YouTube ; les stories n'ont pas de ligne (section Stories)", () => {
    const entrees = [e("s1", { story: true }), e("r1", { type: "video", reel: true }), e("y1", { type: "video", reseau: "youtube" })];
    const b = bilanDesEntrees(entrees, cibles(), AUJ);
    const ligne = (f: string, r: string) => b.lignes.find((l) => l.format === f && l.reseau === r)!;
    expect(b.lignes.some((l) => l.format === "story")).toBe(false);
    expect(ligne("reel", "instagram").programme).toBe(1);
    expect(ligne("video-longue", "youtube").programme).toBe(1);
  });
});

describe("rangeesDeCadence", () => {
  it("chaque réseau a ses rangées, avec cible, programmé, manque et jours attendus", () => {
    const entrees = [e("s1", { story: true }), e("s2", { story: true }), e("p1", { reseau: "pinterest" })];
    const rangees = rangeesDeCadence(cibles(), entrees, SEMAINE);
    const par = (id: string) => rangees.find((r) => r.id === id)!;
    expect(rangees.some((r) => r.id.endsWith("-stories"))).toBe(false);
    expect(par("instagram-publications").programme).toBeUndefined();
    expect(par("pinterest-epingles")).toMatchObject({ cible: 28, programme: 1, manque: 27 });
    expect(par("instagram-publications").cible).toBeUndefined();
    expect(rangees.map((r) => r.id).filter((id) => id.startsWith("instagram"))).toEqual(["instagram-publications", "instagram-reels", "instagram-carrousels"]);
  });

  it("la rangée « Articles » n'existe que s'il y a un article (LinkedIn, Facebook) et n'accepte que les articles", () => {
    expect(rangeesDeCadence(cibles(), [], SEMAINE).some((r) => r.id.endsWith("-articles"))).toBe(false);
    const entrees = [e("a1", { reseau: "linkedin", article: true, etat: "brouillon" }), e("a2", { reseau: "facebook", article: true })];
    const rangees = rangeesDeCadence(cibles(), entrees, SEMAINE);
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
    // Une carte n'est que dans UNE rangée, même avec des rangées de plus (carrousels, infographies) : matrice réseau × type.
    for (const reseau of SEMAINE) {
      for (const type of ["image", "video", "carrousel", "infographie"] as const) {
        const x = e("m", { reseau, type });
        const toutes = rangeesDeCadence(cibles(), [x], [...SEMAINE]);
        expect(toutes.filter((r) => r.reseau === reseau && r.accepte(x)).length, `${reseau}/${type}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("une cible à 0 sans contenu : la rangée disparaît ; avec du contenu elle apparaît, sans cible ni jours attendus (pas de faux manque)", () => {
    expect(rangeesDeCadence(cibles({ reelsFacebook: 0 }), [], SEMAINE).find((x) => x.id === "facebook-reels")).toBeUndefined();
    const r = rangeesDeCadence(cibles({ reelsFacebook: 0 }), [e("r", { reseau: "facebook", type: "video", reel: true, etat: "idee" })], SEMAINE).find((x) => x.id === "facebook-reels")!;
    expect(r.cible).toBeUndefined();
    expect(r.joursAttendus).toBeUndefined();
  });
  it("ids stables par défaut", () => {
    expect(rangeesDeCadence(cibles(), [], SEMAINE).map((r) => r.id)).toEqual([
      "linkedin-publications", "linkedin-videos", "linkedin-carrousels", "linkedin-infographies",
      "instagram-publications", "instagram-reels", "instagram-carrousels",
      "facebook-publications", "facebook-reels",
      "tiktok-videos", "tiktok-carrousels",
      "pinterest-epingles", "pinterest-infographies",
    ]);
  });
  it("la rangée Infographies compte infographies et infographies animées ; sa cible est la somme", () => {
    const entrees = [e("i1", { reseau: "linkedin", type: "infographie" }), e("i2", { reseau: "linkedin", type: "video", animee: true })];
    expect(rangeesDeCadence(cibles(), entrees, SEMAINE).find((r) => r.id === "linkedin-infographies")).toMatchObject({ cible: 2, programme: 2, manque: 0 });
  });
  it("une rangée aux cible 0 apparaît s'il y a un contenu (tout état) de son format ; « Publications » ne le prend plus", () => {
    const x = e("c1", { reseau: "facebook", type: "carrousel", etat: "brouillon" });
    const rangees = rangeesDeCadence(cibles(), [x], SEMAINE).filter((r) => r.reseau === "facebook");
    expect(rangees.map((r) => r.id)).toContain("facebook-carrousels");
    expect(rangees.filter((r) => r.accepte(x)).map((r) => r.id)).toEqual(["facebook-carrousels"]);
  });
  it("un carrousel Instagram ne compte que chez Instagram", () => {
    const x = e("c1", { reseau: "instagram", type: "carrousel" });
    const rangees = rangeesDeCadence(cibles(), [x], SEMAINE);
    expect(rangees.find((r) => r.id === "instagram-carrousels")!.programme).toBe(1);
    expect(rangees.find((r) => r.id === "linkedin-carrousels")!.programme).toBe(0);
    expect(rangees.find((r) => r.id === "tiktok-carrousels")!.programme).toBe(0);
  });
  it("annotations Agenda : formats affichés par clé", () => {
    const a = annotationsAgenda([e("r", { type: "video", reel: true }), e("l", { reseau: "linkedin", type: "video", reel: true }), e("s", { reseau: "youtube-shorts", type: "video" })]);
    expect(a.formats).toEqual({ r: "reel", l: "video", s: "short" });
    expect(formatsDesEntrees([e("r", { type: "carrousel" })]).get("r")).toBe("carrousel");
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
  it("premier commentaire connu : oui ou non ; inconnu : aucune pastille", () => {
    const m = pastillesDesEntrees([e("a", { premierCommentaire: "Voici le lien" }), e("b", { premierCommentaire: "  " }), e("c")]);
    expect(m.get("a")?.commentaire.etat).toBe("oui");
    expect(m.get("b")?.commentaire.etat).toBe("non");
    expect(m.has("c")).toBe(false); // non évalué : pas de pastille « à vérifier »
  });

  it("story, TikTok et Pinterest : sans objet, aucune pastille", () => {
    expect(pastillesDesEntrees([e("s", { story: true }), e("t", { reseau: "tiktok" }), e("p", { reseau: "pinterest" }), e("y", { reseau: "youtube-shorts", premierCommentaire: "x" })]).size).toBe(0);
  });
});

describe("un reel ne se décide que par la marque de la carte", () => {
  const media = { ratio: "9:16", dureeSec: 30 };
  it("média 9:16 de 30 s sans marque reel : TikTok = vidéo courte, YouTube = vidéo longue, Instagram = vidéo longue", () => {
    const f = (reseau: string) => formatDeEntree({ ...e("v", { type: "video", reseau: reseau as never }), media });
    expect(f("tiktok")).toBe("video-courte");
    expect(f("youtube")).toBe("video-longue");
    expect(f("instagram")).toBe("video-longue");
  });
  it("avec la marque reel sur Instagram : reel", () => {
    expect(formatDeEntree({ ...e("v", { type: "video", reel: true }), media })).toBe("reel");
  });
  it("image seule LinkedIn, Instagram, Facebook : post, hors cibles", () => {
    expect(formatDeEntree(e("i", { reseau: "linkedin" }))).toBe("post");
    expect(ciblesDepuisReglages(cibles()).some((x) => x.format === ("post" as never))).toBe(false);
  });
});

describe("compte : liste blanche d'états", () => {
  it("programmée, publiée, à valider, brouillon, à corriger comptent", () => {
    for (const etat of ["programme", "publie", "a_valider", "brouillon", "a_corriger"]) expect(compte({ etat }), etat).toBe(true);
  });
  it("refusée, archivée, échec, proposée, idée, essai, manquée, inconnu ne comptent pas", () => {
    for (const etat of ["refusee", "archive", "propose", "idee", "essai", "manquee", "n-importe-quoi"]) expect(compte({ etat }), etat).toBe(false);
  });
  it("le bilan et les rangées appliquent la même liste", () => {
    const entrees = [e("ok", { reseau: "pinterest" }), e("r", { reseau: "pinterest", etat: "refusee" }), e("a", { reseau: "pinterest", etat: "archive" })];
    expect(bilanDesEntrees(entrees, cibles(), AUJ).lignes.find((l) => l.format === "epingle")!.programme).toBe(1);
    expect(rangeesDeCadence(cibles(), entrees, SEMAINE).find((r) => r.id === "pinterest-epingles")!.programme).toBe(1);
  });
});

describe("compteursParCase : toute la semaine, même liste que l'en-tête", () => {
  it("compte par rangée et par jour, sans idées ni refusées", () => {
    const entrees = [e("p1", { reseau: "pinterest" }), e("p2", { reseau: "pinterest" }), e("p3", { reseau: "pinterest", etat: "idee" }), e("p4", { reseau: "pinterest", etat: "refusee" })];
    const m = compteursParCase(rangeesDeCadence(cibles(), entrees, SEMAINE), entrees);
    expect(m.get(`pinterest-epingles|${AUJ}`)).toBe(2);
  });
});

describe("T14 · vidéos par réseau", () => {
  const v = (cle: string, reseau: EntreeCarte["reseau"], o: Partial<Entree> = {}) => e(cle, { reseau, type: "video", ...o });
  const rangee = (id: string, c = cibles(), entrees: Entree[] = []) => rangeesDeCadence(c, entrees, [...SEMAINE, "youtube-shorts"]).find((r) => r.id === id);

  it("LinkedIn : rangée « Vidéos » avec cible, toute vidéo y tombe (reel inclus), une seule fois", () => {
    const entrees = [v("l1", "linkedin"), v("l2", "linkedin", { reel: true }), e("l3", { reseau: "linkedin" })];
    const r = rangee("linkedin-videos", cibles(), entrees)!;
    expect(r).toMatchObject({ libelle: "Vidéos", cible: 2, programme: 2, manque: 0 });
    expect(rangee("linkedin-publications", cibles(), entrees)!.accepte(entrees[2])).toBe(true);
    expect(rangee("linkedin-publications", cibles(), entrees)!.accepte(entrees[0])).toBe(false);
  });
  it("TikTok : « Vidéos » est la rangée principale avec « Manque »", () => {
    const r = rangee("tiktok-videos", cibles(), [v("t1", "tiktok")])!;
    expect(r).toMatchObject({ libelle: "Vidéos", cible: 5, programme: 1, manque: 4 });
    expect(r.joursAttendus).toHaveLength(5);
    expect(rangee("tiktok-publications")).toBeUndefined();
  });
  it("Shorts YouTube : rangée seulement si la cible est > 0", () => {
    expect(rangee("youtube-shorts-shorts")).toBeUndefined();
    const r = rangee("youtube-shorts-shorts", cibles({ shortsYoutube: 2 }), [v("s1", "youtube-shorts")])!;
    expect(r).toMatchObject({ libelle: "Shorts", cible: 2, programme: 1, manque: 1 });
  });
  it("chaque vidéo compte dans une seule rangée", () => {
    const entrees = [v("a", "linkedin"), v("b", "tiktok"), v("c", "instagram", { reel: true }), v("d", "facebook", { reel: true }), v("f", "youtube-shorts")];
    const rangees = rangeesDeCadence(cibles({ shortsYoutube: 1 }), entrees, [...SEMAINE, "youtube-shorts"]);
    for (const x of entrees) expect(rangees.filter((r) => r.reseau === x.reseau && r.accepte(x))).toHaveLength(1);
  });
  it("le bilan a une ligne par réseau vidéo, sans double compte", () => {
    const entrees = [v("a", "linkedin"), v("b", "tiktok"), v("b2", "tiktok"), v("c", "instagram", { reel: true }), v("f", "youtube-shorts")];
    const lignes = bilanDesEntrees(entrees, cibles({ shortsYoutube: 1, videosLonguesYoutube: 1 }), AUJ).lignes;
    const ligne = (format: string, reseau: string) => lignes.find((l) => l.format === format && l.reseau === reseau);
    expect(ligne("reel", "instagram")).toMatchObject({ programme: 1 });
    expect(ligne("video-longue", "linkedin")).toMatchObject({ cible: 2, programme: 1, manque: 1 });
    expect(ligne("video-courte", "tiktok")).toMatchObject({ cible: 5, programme: 2, manque: 3 });
    expect(ligne("video-courte", "youtube-shorts")).toMatchObject({ cible: 1, programme: 1, manque: 0 });
    expect(ligne("reel", "facebook")).toBeDefined();
    expect(ligne("video-longue", "youtube")).toBeDefined();
  });
});

describe("rangée multi-format « Infographies » : le manque suit le bilan, format par format", () => {
  const zero = Object.fromEntries(Object.keys(CIBLES_FORMAT_DEFAUT).map((c) => [c, 0])) as CiblesFormat;
  const c = (o: Partial<CiblesFormat>): CiblesFormat => ({ ...zero, ...o });
  const info = (cle: string, jour: string, o: Partial<Entree> = {}): Entree => e(cle, { reseau: "linkedin", type: "infographie", jour, ...o });
  const manqueBilan = (cb: CiblesFormat, es: Entree[], formats: string[]): number =>
    bilanDesEntrees(es, cb, AUJ).lignes.filter((l) => l.reseau === "linkedin" && formats.includes(l.format)).reduce((n, l) => n + l.manque, 0);
  const rangeeInfo = (cb: CiblesFormat, es: Entree[]) => rangeesDeCadence(cb, es, ["linkedin"]).find((r) => r.id === "linkedin-infographies");

  it("1 infographie + 1 animée visées, deux infographies fixes : manque 1 (la rangée ne dit plus 2/2 sans manque)", () => {
    const cb = c({ infographiesLinkedin: 1, animeesLinkedin: 1 });
    const es = [info("i1", "2026-11-09"), info("i2", "2026-11-10")];
    const r = rangeeInfo(cb, es);
    expect(r).toMatchObject({ cible: 2, programme: 2, manque: 1, ciblesParFormat: { infographie: 1, "infographie-animee": 1 } });
    // cohérence rangée <-> bilan : mêmes chiffres, même format par format
    expect(manqueBilan(cb, es, ["infographie", "infographie-animee"])).toBe(1);
    expect(r?.manque).toBe(manqueBilan(cb, es, ["infographie", "infographie-animee"]));
    expect(bilanDesEntrees(es, cb, AUJ).lignes.find((l) => l.format === "infographie-animee" && l.reseau === "linkedin")).toMatchObject({ cible: 1, programme: 0, manque: 1 });
  });

  it("tout est complet : aucun manque, rangée et bilan d'accord", () => {
    const cb = c({ infographiesLinkedin: 1, animeesLinkedin: 1 });
    const es = [info("i1", "2026-11-09"), info("a1", "2026-11-10", { animee: true })];
    const r = rangeeInfo(cb, es);
    expect(r).toMatchObject({ cible: 2, programme: 2, manque: 0 });
    expect(manqueBilan(cb, es, ["infographie", "infographie-animee"])).toBe(0);
  });

  it("un format en surplus ne comble pas l'autre : 3 animées pour 1 infographie + 1 animée visées", () => {
    const cb = c({ infographiesLinkedin: 1, animeesLinkedin: 1 });
    const es = [info("a1", "2026-11-09", { animee: true }), info("a2", "2026-11-10", { animee: true }), info("a3", "2026-11-11", { animee: true })];
    expect(rangeeInfo(cb, es)?.manque).toBe(manqueBilan(cb, es, ["infographie", "infographie-animee"]));
    expect(rangeeInfo(cb, es)?.manque).toBe(1);
  });

  it("une rangée à un seul format garde le manque simple (pas de `ciblesParFormat`)", () => {
    const r = rangeesDeCadence(c({ carrouselsLinkedin: 2 }), [], ["linkedin"]).find((x) => x.id === "linkedin-carrousels");
    expect(r).toMatchObject({ cible: 2, programme: 0, manque: 2 });
    expect(r).not.toHaveProperty("ciblesParFormat");
  });
});
