/** Verdict SEO/GEO (pur) et pastille de la carte du calendrier. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteEntreeCalendrier, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { verdictSeoGeo } from "@/domaine/calendrier/verdict-seo-geo";

const entree: EntreeCarte = { cle: "c1", jour: "2026-12-05", reseau: "instagram", type: "image", etat: "a_valider", heure: "10:00" };
const tout = { reseau: "instagram", titre: true, motCle: true, lien: true, texteAlternatif: true, premierCommentaire: true };

describe("verdictSeoGeo", () => {
  it("complet quand tout est présent", () => {
    expect(verdictSeoGeo(tout)).toEqual({ etat: "complet", manques: [], etiquette: "SEO/GEO complet" });
  });
  it("incomplet : liste ce qui manque", () => {
    const v = verdictSeoGeo({ ...tout, lien: false, texteAlternatif: false });
    expect(v.etat).toBe("incomplet");
    expect(v.etiquette).toBe("SEO/GEO incomplet : manque lien, texte alternatif");
  });
  it("1er commentaire exigé seulement si le réseau en a un", () => {
    expect(verdictSeoGeo({ ...tout, premierCommentaire: false }).manques).toEqual(["1er commentaire"]);
    expect(verdictSeoGeo({ ...tout, reseau: "pinterest", premierCommentaire: false }).etat).toBe("complet");
    expect(verdictSeoGeo({ ...tout, story: true, premierCommentaire: undefined }).etat).toBe("complet");
  });
  it("inconnu : jamais « incomplet » par défaut", () => {
    expect(verdictSeoGeo({ reseau: "instagram" })).toEqual({ etat: "inconnu", manques: [], etiquette: "" });
    expect(verdictSeoGeo({ ...tout, texteAlternatif: undefined }).etat).toBe("inconnu");
  });
  it("un manque connu l'emporte sur un élément inconnu", () => {
    expect(verdictSeoGeo({ ...tout, titre: false, lien: undefined }).manques).toEqual(["titre"]);
  });
});

describe("CarteEntreeCalendrier · pastille SEO/GEO", () => {
  it("rien sans verdict ni si inconnu", () => {
    expect(renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} />)).not.toContain("SEO/GEO");
    expect(renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} seoGeo={verdictSeoGeo({ reseau: "instagram" })} />)).not.toContain("SEO/GEO");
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
