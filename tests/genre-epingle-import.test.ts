/** Le genre d'une épingle importée est déduit (photo de Will, formation à <ville>, autre) et nourrit la planification. */
import { describe, expect, it } from "vitest";
import { genreDeLEpingle } from "@/domaine/epingles/genre-epingle";

describe("genreDeLEpingle", () => {
  it("photo de Will, avec accents et casse", () => {
    expect(genreDeLEpingle({ titre: "Photo de Will au bureau" })).toBe("photo-will");
    expect(genreDeLEpingle({ texteAlternatif: "Portrait du fondateur" })).toBe("photo-will");
  });
  it("formation IA à une ville", () => {
    expect(genreDeLEpingle({ titre: "Formation IA à Lyon" })).toBe("formation-ville");
  });
  it("ambigu ou sans indice : autre", () => {
    expect(genreDeLEpingle({ titre: "Formation IA pour dirigeants" })).toBe("autre");
    expect(genreDeLEpingle({ titre: "Guide des outils" })).toBe("autre");
    expect(genreDeLEpingle({})).toBe("autre");
  });
});
