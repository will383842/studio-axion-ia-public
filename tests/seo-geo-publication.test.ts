import { describe, expect, it } from "vitest";
import { construireSeoGeo, type ReseauSeo } from "@/services/seo-geo-publication";

const base = {
  titre: "Trois tâches que l'IA fait gagner du temps à votre équipe",
  texte: "Une TPE peut automatiser ses devis en une heure. Les collaborateurs gardent la main sur chaque réponse. L'outil reste simple à prendre en main.",
  lienCible: "https://axion-ia.com/blog/ia-tpe",
  jour: "2026-12-03",
};

describe("SEO/GEO publication", () => {
  it.each<ReseauSeo>(["pinterest", "instagram", "facebook", "linkedin"])("%s : champs communs valides", (reseau) => {
    const r = construireSeoGeo({ ...base, reseau });
    expect(r.texteAlternatif.length).toBeLessThanOrEqual(120);
    expect(r.texteAlternatif).not.toMatch(/^image de/i);
    expect(r.nomFichier).toMatch(/^[a-z0-9-]+\.(jpg|webp)$/);
    expect(r.nomFichier.length).toBeLessThanOrEqual(60);
    expect(r.utm).toMatchObject({ utm_source: reseau, utm_medium: "social" });
    expect(r.utm.utm_campaign).toContain("2026-12-03");
    expect(r.lienAvecUtm).toContain(`utm_source=${reseau}`);
    expect(r.lienAvecUtm).toContain("utm_medium=social");
    expect(r.questionsReponsesIA).toHaveLength(2);
    expect(r.jsonLd.inLanguage).toBe("fr");
    expect(r.jsonLd.contentLocation).toBeUndefined();
    expect(r.premierCommentaire).toContain(r.lienAvecUtm);
  });

  it("pinterest : court, ImageObject, .jpg", () => {
    const r = construireSeoGeo({ ...base, reseau: "pinterest" });
    expect(r.nomFichier.endsWith(".jpg")).toBe(true);
    expect(r.jsonLd["@type"]).toBe("ImageObject");
    expect(r.premierCommentaire).not.toContain("#");
  });

  it("instagram : 2 à 3 hashtags", () => {
    const r = construireSeoGeo({ ...base, reseau: "instagram" });
    const n = (r.premierCommentaire.match(/#\w+/g) ?? []).length;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(3);
    expect(r.jsonLd["@type"]).toBe("SocialMediaPosting");
  });

  it("linkedin : sans hashtag", () => {
    expect(construireSeoGeo({ ...base, reseau: "linkedin" }).premierCommentaire).not.toContain("#");
  });

  it("facebook : pose une question", () => {
    expect(construireSeoGeo({ ...base, reseau: "facebook" }).premierCommentaire).toContain("?");
  });

  it("ville : contentLocation et nom de fichier", () => {
    const r = construireSeoGeo({ ...base, reseau: "facebook", ville: "Lyon" });
    expect(r.jsonLd.contentLocation).toMatchObject({ name: "Lyon" });
    expect(r.nomFichier).toContain("lyon");
  });

  it("lien existant avec paramètres conservé", () => {
    const r = construireSeoGeo({ ...base, reseau: "linkedin", lienCible: "https://axion-ia.com/a?x=1#haut" });
    expect(r.lienAvecUtm).toContain("x=1");
    expect(r.lienAvecUtm.endsWith("#haut")).toBe(true);
  });

  it("interdits : jamais écrits, même en entrée", () => {
    for (const reseau of ["pinterest", "instagram", "facebook", "linkedin"] as ReseauSeo[]) {
      const r = construireSeoGeo({
        ...base,
        reseau,
        titre: "IA à Grenoble pour PME",
        texte: "Aucun gain garanti. Offre pour Grenoble et OÜ Estonie. Les PME gagnent du temps ensuite.",
        ville: "Grenoble",
      });
      const tout = JSON.stringify(r);
      expect(tout).not.toMatch(/grenoble/i);
      expect(tout).not.toMatch(/aucun gain garanti/i);
      expect(tout).not.toMatch(/estonie|OÜ/);
    }
  });
});
