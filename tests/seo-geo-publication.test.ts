import { describe, expect, it } from "vitest";
import { construireSeoGeo, nettoyerInterdits, type ReseauSeo } from "@/services/seo-geo-publication";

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

  it("interdits : jamais écrits, même en entrée (variantes, NFD)", () => {
    const V = ["Gren" + "oble", "gren" + "oblois", "Es" + "tonie", "es" + "tonien", "O" + "Ü", "O" + "Ü", "lui" + "-même", "son " + "équipe", "Aucun gain " + "garanti"];
    const tout0 = `IA à ${V[0]} pour PME. Offre ${V[1]} et ${V[2]} ${V[3]} ${V[4]} ${V[5]}. ${V[6]} ${V[7]}. ${V[8]}. Les PME gagnent du temps ensuite.`;
    for (const reseau of ["pinterest", "instagram", "facebook", "linkedin"] as ReseauSeo[]) {
      const r = construireSeoGeo({ ...base, reseau, titre: `IA à ${V[0]} pour PME`, texte: tout0, ville: V[0] });
      const tout = JSON.stringify(r).normalize("NFC");
      expect(tout).not.toMatch(/gren[o0]bl/i);
      expect(tout).not.toMatch(/aucun gain garanti/i);
      expect(tout).not.toMatch(/estoni|OÜ/i);
      expect(tout).not.toMatch(/lui-m[êe]me|son [ée]quipe/i);
      expect(tout).not.toMatch(/IA à pour/);
      expect(r.jsonLd.contentLocation).toBeUndefined();
    }
    expect(nettoyerInterdits(`IA à ${V[0]} pour PME`)).toBe("IA pour PME");
  });

  it("sauts de ligne conservés : phrases distinctes", () => {
    const r = construireSeoGeo({ ...base, reseau: "facebook", texte: "Première phrase assez longue\n\nDeuxième phrase assez longue" });
    expect(r.questionsReponsesIA[0].reponse).toBe("Première phrase assez longue");
    expect(r.questionsReponsesIA[1].reponse).toBe("Deuxième phrase assez longue");
    expect(nettoyerInterdits("a\n\nb")).toBe("a\n\nb");
  });

  it("titre long : slug sans ellipse, nom de fichier et campagne valides", () => {
    const titre = "Comment automatiser progressivement la facturation de votre entreprise grâce à l'intelligence artificielle sans perdre le contrôle";
    const r = construireSeoGeo({ ...base, reseau: "pinterest", titre });
    expect(r.nomFichier).toMatch(/^[a-z0-9-]+\.jpg$/);
    expect(r.nomFichier.length).toBeLessThanOrEqual(60);
    expect(r.utm.utm_campaign).toMatch(/^[a-z0-9-]+$/);
    expect(r.utm.utm_campaign.length).toBeLessThanOrEqual(80);
    expect(r.utm.utm_campaign).not.toMatch(/-$/);
  });

  it("plafonds par réseau", () => {
    const long = "Phrase de test assez longue pour remplir. ".repeat(200);
    const titre = "Titre très long ".repeat(30);
    const lim = { pinterest: [100, 500], instagram: [110, 2200], facebook: [110, 2200], linkedin: [110, 3000] } as const;
    for (const reseau of ["pinterest", "instagram", "facebook", "linkedin"] as ReseauSeo[]) {
      const r = construireSeoGeo({ ...base, reseau, titre, texte: long });
      expect((r.jsonLd.name as string).length).toBeLessThanOrEqual(lim[reseau][0]);
      expect((r.jsonLd.description as string).length).toBeLessThanOrEqual(lim[reseau][1]);
      expect(r.premierCommentaire.length).toBeLessThanOrEqual(2200);
    }
  });

  it("lien et jour invalides rejetés ; fragment et requête conservés", () => {
    expect(() => construireSeoGeo({ ...base, reseau: "linkedin", lienCible: "pas un lien" })).toThrow();
    expect(() => construireSeoGeo({ ...base, reseau: "linkedin", lienCible: "javascript:alert(1)" })).toThrow();
    expect(() => construireSeoGeo({ ...base, reseau: "linkedin", jour: "2026-02-31" })).toThrow();
    const r = construireSeoGeo({ ...base, reseau: "linkedin", lienCible: "https://axion-ia.com/a?x=1&y=2#h?z#k" });
    expect(r.lienAvecUtm).toContain("x=1");
    expect(r.lienAvecUtm).toContain("y=2");
    expect(r.lienAvecUtm.endsWith("#h?z#k")).toBe(true);
  });

  it("JSON-LD : url propre, contentUrl image, partout en France sans ville seulement", () => {
    const r = construireSeoGeo({ ...base, reseau: "pinterest", lienCible: "https://axion-ia.com/a?utm_source=x&k=1", imageUrl: "https://axion-ia.com/img/a.jpg" });
    expect(r.jsonLd.url).toBe("https://axion-ia.com/a?k=1");
    expect(r.jsonLd.contentUrl).toBe("https://axion-ia.com/img/a.jpg");
    expect(r.texteAlternatif).toContain("partout en France");
    const v = construireSeoGeo({ ...base, reseau: "instagram", ville: "Lyon" });
    expect(v.texteAlternatif).not.toContain("partout en France");
    expect(v.premierCommentaire).not.toContain("partout en France");
    expect(JSON.stringify(v.questionsReponsesIA)).not.toContain("partout en France");
  });

  it("hashtags : accents conservés ; réponse 2 distincte de la 1", () => {
    const r = construireSeoGeo({ ...base, reseau: "instagram", titre: "Éviter les erreurs", texte: "Une seule phrase assez longue ici." });
    expect(r.premierCommentaire).toContain("#Éviter");
    expect(r.questionsReponsesIA[1].reponse).not.toBe(r.questionsReponsesIA[0].reponse);
  });
});
