/** D1 : filtre par famille de compte. */
import { describe, expect, it } from "vitest";
import { filtrerEntrees, nombreFiltres, RESEAUX_MULTI_COMPTES, type CriteresFiltre } from "../../src/domaine/calendrier/regroupement";
import type { FamilleCompte } from "../../src/domaine/plan-editorial/types";
import type { EntreeCarte } from "../../src/components/calendrier/CarteEntreeCalendrier";

type E = Pick<EntreeCarte, "reseau" | "type" | "etat" | "titre"> & { compteFamille?: FamilleCompte };
const e = (titre: string, reseau: EntreeCarte["reseau"], compteFamille?: FamilleCompte): E => ({ titre, reseau, type: "image", etat: "programme", compteFamille });
const liste = [
  e("li-marque", "linkedin", "marque"),
  e("fb-marque", "facebook", "marque"),
  e("li-pers", "linkedin", "personne"),
  e("fb-pers", "facebook", "personne"),
  e("li-choisir", "linkedin", "a-choisir"),
  e("fb-sans", "facebook"),
  e("ig", "instagram", "personne"),
];
const sans: CriteresFiltre = { types: [], etats: [] };
const titres = (l: E[]) => l.map((x) => x.titre);

describe("filtre par compte", () => {
  it("la constante liste LinkedIn et Facebook", () => {
    expect([...RESEAUX_MULTI_COMPTES]).toEqual(["linkedin", "facebook"]);
  });
  it("marque : garde marque, a-choisir, sans famille et Instagram ; masque personne", () => {
    expect(titres(filtrerEntrees(liste, { ...sans, comptes: ["marque"] }))).toEqual(["li-marque", "fb-marque", "li-choisir", "fb-sans", "ig"]);
  });
  it("comptes vide ou absent : aucun filtre", () => {
    expect(filtrerEntrees(liste, { ...sans, comptes: [] })).toHaveLength(liste.length);
    expect(filtrerEntrees(liste, sans)).toHaveLength(liste.length);
  });
  it("nombreFiltres compte +1 si un filtre de compte est actif", () => {
    expect(nombreFiltres(sans)).toBe(0);
    expect(nombreFiltres({ ...sans, comptes: [] })).toBe(0);
    expect(nombreFiltres({ ...sans, comptes: ["marque"] })).toBe(1);
    expect(nombreFiltres({ ...sans, etats: ["programme"], comptes: ["marque", "personne"] })).toBe(2);
  });
});
