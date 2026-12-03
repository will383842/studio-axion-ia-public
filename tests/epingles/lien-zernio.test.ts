/** St-3 · `lienZernio` : le lien tel qu'il est réellement chez Zernio ; `chemin` : son chemin, ou la cible de la 301. */
import { describe, expect, it } from "vitest";
import { choisirLienZernio, cheminDeLEnvoi } from "@/domaine/epingles/lien-zernio";

const LIEN = "https://axion-ia.com/fr/roi?utm_source=pinterest";
describe("choisirLienZernio", () => {
  it("le lien lu chez Zernio passe avant le lien de la publication du Studio, lui-même avant celui de la fiche", () => {
    const zernio = "https://axion-ia.com/fr/implementation/agents";
    expect(choisirLienZernio({ lienChezZernio: zernio, lienPublication: "https://axion-ia.com/fr/blog/a", lienEpingle: LIEN })).toEqual({ lien: zernio, origine: "zernio" });
    expect(choisirLienZernio({ lienPublication: "https://axion-ia.com/fr/blog/a", lienEpingle: LIEN })).toEqual({ lien: "https://axion-ia.com/fr/blog/a", origine: "publication" });
    expect(choisirLienZernio({ lienEpingle: LIEN })).toEqual({ lien: LIEN, origine: "epingle" });
  });
  it("une valeur vide ou blanche est ignorée", () => {
    expect(choisirLienZernio({ lienChezZernio: "  ", lienPublication: null, lienEpingle: LIEN }).origine).toBe("epingle");
  });
  it("une épingle déjà chez Zernio garde l'ANCIEN lien même si la fiche a été corrigée ensuite", () => {
    const r = choisirLienZernio({ lienPublication: "https://axion-ia.com/fr/secteurs/btp_immobilier", lienEpingle: "https://axion-ia.com/fr/roi" });
    expect(r.lien).toBe("https://axion-ia.com/fr/secteurs/btp_immobilier");
  });
});

describe("cheminDeLEnvoi", () => {
  it("chemin simple, sans utm ni barre finale", () => {
    expect(cheminDeLEnvoi(LIEN)).toBe("/fr/roi");
    expect(cheminDeLEnvoi("https://axion-ia.com/fr/roi/")).toBe("/fr/roi");
  });
  it("cible de la 301 quand la page secteur × prestation est redirigée", () => {
    expect(cheminDeLEnvoi("https://axion-ia.com/fr/secteurs/btp_immobilier/audit?utm_source=pinterest")).toBe("/fr/secteurs/btp_immobilier");
  });
  it("lien hors du site, http, ancre ou paramètre étranger : aucun chemin", () => {
    for (const l of ["https://exemple.org/fr/roi", "http://axion-ia.com/fr/roi", "https://axion-ia.com/fr/roi#a", "https://axion-ia.com/fr/roi?x=1", "pas un lien"]) expect(cheminDeLEnvoi(l)).toBeNull();
  });
});
