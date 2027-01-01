/** D14 : le compte dans le stock de textes. Pur, données fictives. Un message ancien (sans `comptes`) se lit tel quel. */
import { describe, expect, it } from "vitest";
import { archiverMessage, comptesDe, creerEntreeStock, filtrerStock, planifierEntree, verifierSaisieStock, type MessageStock } from "@/domaine/stock-messages";

const base = { texte: "Bonjour", reseaux: ["linkedin"], priorite: "normale" };
const cree = (id: string, o: Partial<Parameters<typeof creerEntreeStock>[0]> = {}) =>
  creerEntreeStock({ id, texte: `Message ${id}`, reseaux: ["linkedin"], priorite: "normale", ...o }, "2026-12-01T08:00:00Z");

describe("D14 · validation de comptes", () => {
  it("absent, ou tableau vide : valide (comportement d'avant)", () => {
    expect(verifierSaisieStock(base)).toBeNull();
    expect(verifierSaisieStock({ ...base, comptes: undefined })).toBeNull();
    expect(verifierSaisieStock({ ...base, comptes: [] })).toBeNull();
  });
  it("identifiants Zernio bien formés : valides", () => {
    expect(verifierSaisieStock({ ...base, comptes: ["abc123:li:page", "x:fb:2", "profil_1-b"] })).toBeNull();
  });
  it("refus « Compte inconnu. » : pas un tableau, pas une chaîne, mal formé, trop long, doublon, plus de 10", () => {
    const refus = (comptes: unknown) => verifierSaisieStock({ ...base, comptes });
    expect(refus("x:li:page")).toBe("Compte inconnu.");
    expect(refus([42])).toBe("Compte inconnu.");
    expect(refus([""])).toBe("Compte inconnu.");
    expect(refus(["a b"])).toBe("Compte inconnu.");
    expect(refus(["a/../b"])).toBe("Compte inconnu.");
    expect(refus(["a".repeat(129)])).toBe("Compte inconnu.");
    expect(refus(["x", "x"])).toBe("Compte inconnu.");
    expect(refus(Array.from({ length: 11 }, (_, i) => `c${i}`))).toBe("Compte inconnu.");
    expect(refus(Array.from({ length: 10 }, (_, i) => `c${i}`))).toBeNull();
  });
});

describe("D14 · copie dans l'entrée", () => {
  it("creerEntreeStock recopie les comptes fournis", () => {
    expect(cree("a", { comptes: ["x:li:page"] }).comptes).toEqual(["x:li:page"]);
  });
  it("sans comptes (ou liste vide) : aucune clé `comptes` n'est écrite", () => {
    expect("comptes" in cree("a")).toBe(false);
    expect("comptes" in cree("b", { comptes: [] })).toBe(false);
  });
  it("planifier et archiver gardent les comptes", () => {
    const a = cree("a", { comptes: ["x:li:page"] });
    expect(planifierEntree(a, "c1").comptes).toEqual(["x:li:page"]);
    expect(archiverMessage(a, "2026-12-02T00:00:00Z").comptes).toEqual(["x:li:page"]);
  });
});

describe("D14 · lecture d'un message ancien", () => {
  const ancien = { id: "old", texte: "Texte d'avant", reseaux: ["linkedin"], priorite: "normale", etat: "en-stock", creeLe: "2026-11-01T00:00:00Z" } as MessageStock;
  it("comptesDe : absent, null ou non-tableau → liste vide, sans lever", () => {
    expect(comptesDe(ancien)).toEqual([]);
    expect(comptesDe({ ...ancien, comptes: null as never })).toEqual([]);
    expect(comptesDe({ ...ancien, comptes: "x" as never })).toEqual([]);
    expect(comptesDe({ ...ancien, comptes: ["x", 3 as never] })).toEqual(["x"]);
  });
  it("le message ancien reste dans la liste, rien n'est réécrit", () => {
    const copie = JSON.stringify(ancien);
    expect(filtrerStock([ancien], { compte: "x:li:page" })).toEqual([ancien]);
    expect(JSON.stringify(ancien)).toBe(copie);
  });
});

describe("D14 · filtre par compte", () => {
  it("garde les messages sans compte (comme « à choisir »), garde ceux du compte, masque les autres", () => {
    const sans = cree("sans");
    const axion = cree("axion", { comptes: ["x:li:page"] });
    const perso = cree("perso", { comptes: ["x:li:profil"] });
    const deux = cree("deux", { comptes: ["x:li:profil", "x:li:page"] });
    expect(filtrerStock([sans, axion, perso, deux], { compte: "x:li:page" }).map((m) => m.id).sort()).toEqual(["axion", "deux", "sans"]);
  });
  it("sans filtre de compte : tout reste", () => {
    expect(filtrerStock([cree("a", { comptes: ["x"] }), cree("b")]).length).toBe(2);
  });
});
