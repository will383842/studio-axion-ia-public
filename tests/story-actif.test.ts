/** Stories : type actif à l'usine, marque `story` de la publication, comptage à part des posts (décision E6). */
import { describe, expect, it } from "vitest";
import { TYPES_CONTENU_USINE } from "@/domaine/usine";
import { TYPES_PROPOSABLES, lirePropositionCalendrier } from "@/domaine/usine-calendrier";
import { compterSemaineParCompte, entreeSemaineDepuisPublication, genreSemaine, type EntreeSemaine } from "@/domaine/cadence/semaine";
import { OBJECTIFS_SEMAINE_DEFAUT } from "@/domaine/cadence/reglages";

const entree = (jour: string, plus: Partial<EntreeSemaine> = {}): EntreeSemaine => ({ id: `${jour}-${Math.random()}`, cible: "instagram", reseau: "instagram", jour, ...plus });

describe("story actif", () => {
  it("le type story est actif et proposable", () => {
    expect(TYPES_CONTENU_USINE.find((t) => t.id === "story")?.actif).toBe(true);
    expect(TYPES_PROPOSABLES).toContain("story");
  });
  it("la marque story d'une publication fait une story, sinon un post", () => {
    expect(genreSemaine({ story: true })).toBe("story");
    expect(genreSemaine({ story: false })).toBe("post");
    expect(genreSemaine({})).toBe("post");
  });
  it("les stories marquées sont comptées à part des posts", () => {
    const entrees = [entree("2026-12-07"), entree("2026-12-08", { story: true }), entree("2026-12-09", { story: true })];
    const [c] = compterSemaineParCompte(entrees, { du: "2026-12-07", au: "2026-12-13" });
    expect(c.posts).toBe(1);
    expect(c.stories).toBe(2);
  });
  it("Instagram vise une story par jour", () => {
    expect(Object.values(OBJECTIFS_SEMAINE_DEFAUT).some((o) => o.storiesParJour >= 1)).toBe(true);
  });
  it("chemin du calendrier : une publication marquée story passe par le mapping et compte comme story", () => {
    const cle = (d: string) => d.slice(0, 10);
    const pubs = [
      { id: "a", reseau: "instagram" as const, date: "2026-12-08T09:00:00Z", statut: "programmee", story: true },
      { id: "b", reseau: "instagram" as const, date: "2026-12-09T09:00:00Z", statut: "programmee" },
    ];
    const entrees = pubs.map((p) => entreeSemaineDepuisPublication(p, cle));
    expect(genreSemaine(entrees[0])).toBe("story");
    expect(genreSemaine(entrees[1])).toBe("post");
    const [c] = compterSemaineParCompte(entrees, { du: "2026-12-07", au: "2026-12-13" });
    expect(c.stories).toBe(1);
    expect(c.posts).toBe(1);
  });
});
