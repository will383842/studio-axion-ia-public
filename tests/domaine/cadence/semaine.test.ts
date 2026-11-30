/**
 * Fiche C4 : comptage d'une semaine par compte. Décisions E6 (les stories sont comptées à part des posts) et
 * E7 (un post rapatrié de Buffer compte comme un post normal dans les objectifs de la semaine).
 */
import { describe, expect, it } from "vitest";
import { compterSemaineParCompte, genreSemaine, type EntreeSemaine } from "@/domaine/cadence/semaine";

/** Une vraie semaine : lundi 7 au dimanche 13 décembre 2026 (7 jours). */
const SEMAINE = { du: "2026-12-07", au: "2026-12-13" };
const INSTAGRAM = { cible: "acc_instagram", reseau: "instagram" } as const;
const LINKEDIN = { cible: "acc_1:li:profil", reseau: "linkedin" } as const;

let n = 0;
const entree = (jour: string, extra: Partial<EntreeSemaine> = {}): EntreeSemaine => ({ id: `e${++n}`, ...INSTAGRAM, jour, ...extra });

describe("semaine : les stories sont comptées à part des posts (décision E6)", () => {
  it("4 posts et 3 stories sur la semaine : 4 posts, 3 stories, l'objectif de posts est atteint", () => {
    const entrees = [entree("2026-12-07"), entree("2026-12-08"), entree("2026-12-10"), entree("2026-12-12")];
    for (const jour of ["2026-12-07", "2026-12-09", "2026-12-13"]) entrees.push(entree(jour, { genre: "story" }));
    const [c] = compterSemaineParCompte(entrees, SEMAINE);
    expect(c.posts).toBe(4);
    expect(c.stories).toBe(3);
    expect(c.manquants).toBe(0); // Instagram : 4 à 5 posts par semaine
    expect(c.storiesManquantes).toBe(4); // 1 story par jour × 7 jours, 3 faites
  });

  it("une story ne remplit jamais un post : 3 posts et 4 stories laissent 1 post manquant", () => {
    const entrees = [entree("2026-12-07"), entree("2026-12-08"), entree("2026-12-10")];
    for (const jour of ["2026-12-07", "2026-12-09", "2026-12-11", "2026-12-13"]) entrees.push(entree(jour, { genre: "story" }));
    const [c] = compterSemaineParCompte(entrees, SEMAINE);
    expect(c.posts).toBe(3);
    expect(c.stories).toBe(4);
    expect(c.manquants).toBe(1);
  });

  it("une story déclarée par l'usine (origineUsine.typeContenu) est une story sans autre indication", () => {
    const declaree = entree("2026-12-09", { origineUsine: { typeContenu: "story" } });
    expect(genreSemaine(declaree)).toBe("story");
    expect(genreSemaine(entree("2026-12-09", { origineUsine: { typeContenu: "video" } }))).toBe("post");
    expect(genreSemaine(entree("2026-12-09"))).toBe("post");
    const [c] = compterSemaineParCompte([entree("2026-12-07"), entree("2026-12-08"), entree("2026-12-10"), entree("2026-12-12"), declaree], SEMAINE);
    expect(c.posts).toBe(4);
    expect(c.stories).toBe(1);
  });
});

describe("semaine : un post rapatrié de Buffer compte comme un post normal (décision E7)", () => {
  it("un post repris du diffuseur remplit l'objectif de LinkedIn comme les autres", () => {
    const rapatrie: EntreeSemaine = {
      id: "rap-1",
      ...LINKEDIN,
      jour: "2026-12-13",
      via: "zernio",
      rapatrieeLe: "2026-12-13T09:00:00.000Z",
      origineDiffuseur: "import-buffer",
    };
    const entrees: EntreeSemaine[] = [rapatrie];
    for (const jour of ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]) entrees.push(entree(jour, LINKEDIN));
    // Le post rapatrié n'a ni vidéo ni visuel du Studio : aucun comptage ne doit l'écarter pour autant.
    expect(rapatrie.videoId).toBeUndefined();
    expect(rapatrie.visuelId).toBeUndefined();
    const [c] = compterSemaineParCompte(entrees, SEMAINE);
    expect(c.posts).toBe(7); // 6 posts du Studio + le rapatrié
    expect(c.rapatries).toBe(1);
    expect(c.manquants).toBe(0); // LinkedIn : 7 posts par semaine
  });

  it("un post marqué « import-buffer » à la relecture du diffuseur compte aussi", () => {
    const venuDeBuffer: EntreeSemaine = { id: "buf-1", ...INSTAGRAM, jour: "2026-12-07", via: "zernio", origineDiffuseur: "import-buffer" };
    const [c] = compterSemaineParCompte([venuDeBuffer], SEMAINE);
    expect(c.posts).toBe(1);
    expect(c.rapatries).toBe(1);
    expect(c.manquants).toBe(3); // Instagram : 4 au minimum
  });
});

describe("semaine : ce qui compte et ce qui ne compte pas", () => {
  it("compte par compte, et ignore les idées, les archives et les jours hors fenêtre", () => {
    const entrees = [
      entree("2026-12-07"),
      entree("2026-12-08", { statut: "idee" }),
      entree("2026-12-09", { statut: "archive" }),
      entree("2026-12-06"), // la veille de la fenêtre
      entree("2026-12-14"), // le lendemain de la fenêtre
      entree("2026-12-10", LINKEDIN),
    ];
    const comptes = compterSemaineParCompte(entrees, SEMAINE);
    expect(Object.fromEntries(comptes.map((c) => [c.cible, c.posts]))).toEqual({ [LINKEDIN.cible]: 1, [INSTAGRAM.cible]: 1 });
  });

  it("une fenêtre illisible ou à l'envers ne compte rien", () => {
    const entrees = [entree("2026-12-07")];
    expect(compterSemaineParCompte(entrees, { du: "07/12/2026", au: "2026-12-13" })).toEqual([]);
    expect(compterSemaineParCompte(entrees, { du: "2026-12-13", au: "2026-12-07" })).toEqual([]);
  });
});
