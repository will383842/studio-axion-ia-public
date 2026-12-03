/** St-2 · corps envoyé au site : contrat du site, mots interdits et prix sur TOUS les textes, source et crédit. */
import { describe, expect, it } from "vitest";
import { construireCorpsEpingle, construireCorpsRetrait } from "@/domaine/epingles/corps-site";
import { ALT, entree } from "./fabrique-epingle";

const URL_RELAIS = "https://studio.axion-ia.com/api/medias-publics/jeton/image.png";
const bati = (sur = {}, url = URL_RELAIS) => construireCorpsEpingle(entree(sur), url);
const motifs = (sur = {}) => {
  const r = bati(sur);
  return r.ok ? [] : r.motifs.join(" | ");
};

describe("corps d'une épingle pour le site", () => {
  it("forme du contrat : version 1, type epingle, chemin calculé, source maison", () => {
    const r = bati();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.corps).toMatchObject({ version: 1, type: "epingle", visuelId: "vis_ep-abc123", index: 0, chemin: "/fr/roi", lienZernio: "https://axion-ia.com/fr/roi?utm_source=pinterest", personne: "aucune", source: { genre: "maison" } });
    expect(r.corps.image).toEqual({ url: URL_RELAIS, sha256: "a".repeat(64), largeur: 1000, hauteur: 1500, mime: "image/png", taille: 412_345 });
    expect(Object.keys(r.corps)).not.toContain("credit");
  });
  it("photo-williams devient source maison + personne williams", () => {
    const r = bati({ source: "photo-williams", personne: "williams" });
    expect(r.ok && r.corps).toMatchObject({ source: { genre: "maison" }, personne: "williams" });
  });
  it("fond Unsplash : source tiers complète ; personne williams refusée avec", () => {
    const tiers = { genre: "tiers", photographe: "Jeanne Martin", urlPhoto: "https://unsplash.com/photos/abc", licence: "unsplash" } as const;
    const r = bati({ source: tiers });
    expect(r.ok && r.corps.source).toEqual(tiers);
    expect(motifs({ source: tiers, personne: "williams" })).toContain("williams");
  });
  it("la table des 301 : une page secteur × prestation part sur le pilier du secteur", () => {
    const r = bati({ lienZernio: "https://axion-ia.com/fr/secteurs/btp_immobilier/audit?utm_source=pinterest" });
    expect(r.ok && r.corps.chemin).toBe("/fr/secteurs/btp_immobilier");
  });
  it("page hors liste, lien hors site ou lien avec ancre : refusés", () => {
    expect(motifs({ lienZernio: "https://axion-ia.com/fr/contact" })).toContain("sans emplacement");
    expect(motifs({ lienZernio: "https://autre.com/fr/roi" })).toContain("hors du site");
    expect(motifs({ lienZernio: "https://axion-ia.com/fr/roi#haut" })).toContain("lien");
    expect(motifs({ lienZernio: "http://axion-ia.com/fr/roi" })).toContain("lien");
  });
  it("mots interdits ET prix sur l'alt, la légende, le titre et le texte de l'infographie", () => {
    for (const champ of ["texteAlternatif", "legende", "titre", "texteInfographie"] as const) {
      const base = champ === "texteAlternatif" ? ALT : "Texte sain pour la page";
      expect(motifs({ [champ]: `${base} à partir de 49 €` }), `prix ${champ}`).toContain(champ);
      expect(motifs({ [champ]: `${base}, certifié Qualiopi` }), `mot ${champ}`).toContain(champ);
      expect(motifs({ [champ]: `${base}, Axion IA OÜ` }), `OÜ ${champ}`).toContain(champ);
    }
  });
  it("Grenoble refusé partout sauf liste autorisée (vide aujourd'hui)", () => {
    expect(motifs({ legende: "Formation à Grenoble pour les artisans" })).toContain("legende");
  });
  it("bornes : alt 80-500, légende 10-160, titre 1-160, texte ≤ 2000, caractères de contrôle", () => {
    expect(motifs({ texteAlternatif: "x".repeat(79) })).toContain("texteAlternatif");
    expect(motifs({ texteAlternatif: "x".repeat(501) })).toContain("texteAlternatif");
    expect(motifs({ legende: "court" })).toContain("legende");
    expect(motifs({ legende: "l".repeat(161) })).toContain("legende");
    expect(motifs({ titre: "" })).toContain("titre");
    expect(motifs({ texteInfographie: "t".repeat(2001) })).toContain("texteInfographie");
    expect(motifs({ titre: "Titre\u0007piégé" })).toContain("titre");
    expect(bati({ texteInfographie: undefined }).ok).toBe(true);
  });
  it("nom de fichier : a-z0-9-, sans axion, sans date", () => {
    for (const n of ["Axion Pdf", "ia-axion-agent", "agent-2026-12-03", "ab"]) expect(motifs({ nomFichier: n }), n).toContain("nomFichier");
  });
  it("identifiants et image : visuelId, index, ratio 2:3, largeur 1000, sha256, mime, taille", () => {
    expect(motifs({ visuelId: "ep-abc" })).toContain("visuelId");
    expect(motifs({ index: 1 })).toContain("index");
    expect(motifs({ image: { ...entree().image, largeur: 999, hauteur: 1498 } })).toContain("largeur");
    expect(motifs({ image: { ...entree().image, hauteur: 1000 } })).toContain("ratio");
    expect(motifs({ image: { ...entree().image, sha256: "A".repeat(64) } })).toContain("sha256");
    expect(motifs({ image: { ...entree().image, mime: "image/webp" as "image/png" } })).toContain("mime");
    expect(motifs({ image: { ...entree().image, taille: 21 * 1024 * 1024 } })).toContain("taille");
  });
  it("l'URL de l'image : seulement le relais du Studio, https, sans port ni identifiants", () => {
    for (const u of ["http://studio.axion-ia.com/api/medias-publics/j/image.png", "https://evil.example/api/medias-publics/j/image.png", "https://studio.axion-ia.com:8443/api/medias-publics/j/image.png", "https://u:p@studio.axion-ia.com/api/medias-publics/j/image.png", "https://studio.axion-ia.com/autre/j/image.png"]) {
      const r = bati({}, u);
      expect(r.ok, u).toBe(false);
    }
  });
});

describe("creeLe : datetime UTC strict (Z) exigé par le site", () => {
  const creeLe = (v: string) => {
    const r = bati({ creeLe: v });
    if (!r.ok) throw new Error(r.motifs.join(" ; "));
    return r.corps.creeLe;
  };
  it("un décalage horaire est converti en UTC finissant par Z", () => {
    expect(creeLe("2026-12-03T11:00:00+01:00")).toBe("2026-12-03T10:00:00.000Z");
  });
  it("une date UTC reste en UTC avec Z", () => {
    expect(creeLe("2026-12-03T10:00:00Z")).toBe("2026-12-03T10:00:00.000Z");
  });
  it("une date illisible est toujours refusée", () => {
    expect(motifs({ creeLe: "pas une date" })).toContain("creeLe");
  });
});

describe("corps de retrait", () => {
  it("version 1, visuelId, index ; refuse un identifiant invalide", () => {
    expect(construireCorpsRetrait("vis_ep-abc123", 0)).toEqual({ ok: true, corps: { version: 1, visuelId: "vis_ep-abc123", index: 0 } });
    expect(construireCorpsRetrait("ep-abc", 0).ok).toBe(false);
    expect(construireCorpsRetrait("vis_ep-abc", 12).ok).toBe(false);
  });
});
