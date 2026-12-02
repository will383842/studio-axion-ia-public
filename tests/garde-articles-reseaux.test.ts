import { describe, expect, it } from "vitest";
import { estOrigineArticle, reseauAutoriseAuContenu } from "@/domaine/garde-articles-reseaux";

describe("reseauAutoriseAuContenu", () => {
  it.each(["instagram", "linkedin", "LinkedIn", " Instagram "])("refuse un article sur %s", (r) => {
    for (const o of ["article", "generateur", "article/generateur", "Article"]) expect(reseauAutoriseAuContenu(r, o)).toBe(false);
  });
  it.each(["facebook", "tiktok", "youtube-shorts", "pinterest"])("laisse passer un article sur %s", (r) => {
    expect(reseauAutoriseAuContenu(r, "article")).toBe(true);
  });
  it("laisse passer les autres origines sur instagram et linkedin", () => {
    for (const o of ["video", "carrousel", "usine", "", undefined, null]) {
      expect(reseauAutoriseAuContenu("instagram", o)).toBe(true);
      expect(reseauAutoriseAuContenu("linkedin", o)).toBe(true);
    }
  });
  it("reconnaît l'origine article", () => {
    expect(estOrigineArticle("article")).toBe(true);
    expect(estOrigineArticle("video")).toBe(false);
    expect(estOrigineArticle(undefined)).toBe(false);
  });
});
