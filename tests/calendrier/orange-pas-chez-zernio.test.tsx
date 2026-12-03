/** Surlignage orange : une publication du calendrier qui n'est pas chez Zernio le dit, avec sa raison. Aucun réseau. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CarteEntreeCalendrier, raisonPasChezZernio, type EntreeCarte } from "../../src/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-30";
const base: EntreeCarte = { cle: "a|instagram", jour: AUJ, reseau: "instagram", type: "carrousel", etat: "programme", heure: "12:30" };

describe("raisonPasChezZernio", () => {
  it("programmée aujourd'hui, pas chez Zernio : une raison", () => {
    expect(raisonPasChezZernio(base, AUJ)).toMatch(/envoi est éteint|légende/);
  });
  it("brouillon dans la semaine : une raison", () => {
    expect(raisonPasChezZernio({ ...base, etat: "brouillon", jour: "2026-12-03" }, AUJ)).toMatch(/Brouillon/);
  });
  it("date passée non envoyée : une raison", () => {
    expect(raisonPasChezZernio({ ...base, jour: "2026-11-27" }, AUJ)).toMatch(/jamais partie/);
  });
  it("à corriger : une raison", () => {
    expect(raisonPasChezZernio({ ...base, etat: "a_corriger" }, AUJ)).toMatch(/échoué|refusé/);
  });
  it("reprise de Zernio, publiée, idée ou trop lointaine : rien", () => {
    expect(raisonPasChezZernio({ ...base, chezDiffuseur: true }, AUJ)).toBeUndefined();
    expect(raisonPasChezZernio({ ...base, etat: "publie" }, AUJ)).toBeUndefined();
    expect(raisonPasChezZernio({ ...base, etat: "idee" }, AUJ)).toBeUndefined();
    expect(raisonPasChezZernio({ ...base, jour: "2026-12-20" }, AUJ)).toBeUndefined();
  });
});

describe("carte orange", () => {
  it("montre « Pas chez Zernio » et la raison seulement quand on la fournit", () => {
    const avec = renderToStaticMarkup(createElement(CarteEntreeCalendrier, { entree: base, pasChezZernio: "Pas chez Zernio : test" }));
    const sans = renderToStaticMarkup(createElement(CarteEntreeCalendrier, { entree: base }));
    expect(avec).toContain("data-pas-chez-zernio");
    expect(avec).toContain("ring-orange");
    expect(sans).not.toContain("data-pas-chez-zernio");
  });
});
