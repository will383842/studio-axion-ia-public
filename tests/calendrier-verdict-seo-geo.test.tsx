/** Verdict SEO/GEO (pur) et pastille de la carte du calendrier. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteEntreeCalendrier, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { verdictSeoGeo } from "@/domaine/calendrier/verdict-seo-geo";

const entree: EntreeCarte = { cle: "c1", jour: "2026-12-05", reseau: "instagram", type: "image", etat: "a_valider", heure: "10:00" };
const tout = { reseau: "instagram", media: "image" as const, lien: true, texteAlternatif: true, nomFichier: true };
const RESEAUX = ["pinterest", "instagram", "facebook", "linkedin"];
const AUCUNE = { etat: "inconnu", manques: [], etiquette: "" };

describe("verdictSeoGeo", () => {
  it("complet quand tout est présent", () => {
    expect(verdictSeoGeo(tout)).toEqual({ etat: "complet", manques: [], etiquette: "SEO/GEO complet" });
  });
  it.each(RESEAUX)("%s : complet, incomplet, inconnu", (reseau) => {
    expect(verdictSeoGeo({ ...tout, reseau }).etat).toBe("complet");
    const v = verdictSeoGeo({ ...tout, reseau, lien: false, texteAlternatif: false });
    expect(v.etat).toBe("incomplet");
    expect(v.etiquette).toBe("SEO/GEO incomplet : manque lien, texte alternatif");
    expect(verdictSeoGeo({ reseau, media: "image" })).toEqual(AUCUNE);
    expect(verdictSeoGeo({ ...tout, reseau, nomFichier: undefined }).etat).toBe("inconnu");
  });
  it("story, tiktok, youtube, réseau inconnu : aucune pastille", () => {
    expect(verdictSeoGeo({ ...tout, story: true, lien: false })).toEqual(AUCUNE);
    expect(verdictSeoGeo({ ...tout, reseau: "tiktok", lien: false })).toEqual(AUCUNE);
    expect(verdictSeoGeo({ ...tout, reseau: "youtube", lien: false })).toEqual(AUCUNE);
    expect(verdictSeoGeo({ ...tout, reseau: "mastodon", lien: false })).toEqual(AUCUNE);
  });
  it("vidéo ou média non précisé : aucune pastille", () => {
    expect(verdictSeoGeo({ ...tout, media: "video", texteAlternatif: false })).toEqual(AUCUNE);
    expect(verdictSeoGeo({ reseau: "instagram", lien: false })).toEqual(AUCUNE);
  });
  it("sans image : le texte alternatif n'est pas exigé", () => {
    expect(verdictSeoGeo({ reseau: "linkedin", media: "aucun", lien: true }).etat).toBe("complet");
    expect(verdictSeoGeo({ reseau: "linkedin", media: "aucun", lien: false }).manques).toEqual(["lien"]);
  });
  it("le 1er commentaire n'est jamais jugé ici", () => {
    expect(verdictSeoGeo({ ...tout, premierCommentaire: false } as never).etat).toBe("complet");
  });
  it("un manque connu l'emporte sur un élément inconnu", () => {
    expect(verdictSeoGeo({ ...tout, nomFichier: false, lien: undefined }).manques).toEqual(["nom de fichier"]);
  });
});

describe("CarteEntreeCalendrier · pastille SEO/GEO", () => {
  it("rien sans verdict ni si inconnu", () => {
    expect(renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} />)).not.toContain("SEO/GEO");
    expect(renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} seoGeo={verdictSeoGeo({ reseau: "instagram", media: "image" })} />)).not.toContain("SEO/GEO");
  });
  it("texte visible et aria-label, pas la couleur seule", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} seoGeo={verdictSeoGeo({ ...tout, lien: false })} />);
    expect(html).toContain('data-pastille-seo-geo="incomplet"');
    expect(html).toContain(">SEO/GEO incomplet : manque lien<");
    expect(/aria-label="([^"]*)"/.exec(html)?.[1]).toContain("SEO/GEO incomplet : manque lien");
  });
  it("complet", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} seoGeo={verdictSeoGeo(tout)} />);
    expect(html).toContain('data-pastille-seo-geo="complet"');
    expect(html).toContain("SEO/GEO complet");
  });
});
