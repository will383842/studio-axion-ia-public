/** Section « Stories » du calendrier (vue semaine) : comptage par la cadence et rendu serveur, données fictives. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SectionStories, lignesStories } from "@/components/calendrier/SectionStories";
import { compterSemaineParCompte, type EntreeSemaine } from "@/domaine/cadence/semaine";

const JOURS = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
const post = (id: string, reseau: "instagram" | "facebook", jour: string): EntreeSemaine => ({ id, cible: reseau, reseau, jour });
const story = (id: string, reseau: "instagram" | "facebook", jour: string): EntreeSemaine => ({ id, cible: reseau, reseau, jour, genre: "story" });

describe("lignesStories", () => {
  it("compte les stories à part des posts, par jour, avec l'objectif de la cadence", () => {
    const entrees = [post("p1", "instagram", JOURS[0]), story("s1", "instagram", JOURS[0]), story("s2", "instagram", JOURS[2])];
    const [insta, fb] = lignesStories(entrees, JOURS);
    expect(insta.reseau).toBe("instagram");
    expect(insta.jours[0]).toMatchObject({ prevues: 1, objectif: 1 });
    expect(insta.jours[1]).toMatchObject({ prevues: 0, objectif: 1 });
    expect(insta.prevues).toBe(2);
    expect(insta.objectif).toBe(7);
    expect(fb.prevues).toBe(0);
    expect(fb.objectif).toBe(0);
  });

  it("ne change pas le comptage des posts : une story n'entre jamais dans le total des posts", () => {
    const entrees = [post("p1", "instagram", JOURS[0]), story("s1", "instagram", JOURS[0])];
    const [c] = compterSemaineParCompte(entrees, { du: JOURS[0], au: JOURS[6] });
    expect(c.posts).toBe(1);
    expect(c.stories).toBe(1);
  });

  it("ignore les stories d'un autre jour de la semaine ou au statut archive", () => {
    const entrees = [story("s1", "instagram", "2026-11-20"), { ...story("s2", "instagram", JOURS[1]), statut: "archive" }];
    expect(lignesStories(entrees, JOURS)[0].prevues).toBe(0);
  });
});

describe("SectionStories", () => {
  it("affiche une section Stories séparée, en français, avec prévues sur objectif", () => {
    const html = renderToStaticMarkup(<SectionStories entrees={[story("s1", "instagram", JOURS[0])]} jours={JOURS} />);
    expect(html).toContain("data-section-stories");
    expect(html).toContain(">Stories<");
    expect(html).toContain("Instagram");
    expect(html).toContain("Facebook");
    expect(html).toContain("1 sur 7 stories prévues cette semaine");
    expect(html).toContain("lun. 1 sur 1");
    expect(html).toContain("aucun objectif");
    expect(html).not.toContain("Grenoble");
  });

  it("ne rend rien sans jour", () => {
    expect(renderToStaticMarkup(<SectionStories entrees={[]} jours={[]} />)).toBe("");
  });
});
