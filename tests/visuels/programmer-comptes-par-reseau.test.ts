/**
 * D16 · « Programmer » un visuel multi-réseau : un compte par réseau (`comptesParReseau`), compteCible = celui du premier réseau.
 * Deux comptes sur le même réseau : refus net avant toute écriture (un visuel ne se programme que par UN créneau).
 * Dépôts en mémoire, données fictives, aucun appel réel.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { reinitialiserDepots } from "@/donnees/memoire";
import type { Visuel } from "@/domaine/visuels/visuel";
import type { DepotsPasserelle } from "@/services/plan-vers-publication";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { compteDuReseau } from "@/domaine/plan-editorial/types";
import { BoutonProgrammerVisuel, programmerEnUnClic, repartirComptes } from "@/components/visuels/BoutonProgrammerVisuel";

const T0 = "2026-12-04T10:00:00.000Z";
const JOUR = "2026-12-10";
let d: ReturnType<typeof reinitialiserDepots>;
const passerelle = (): DepotsPasserelle => ({ creneaux: d.creneauxEditoriaux as unknown as DepotsPasserelle["creneaux"], journal: d.journalDecalages, publications: d.publications, visuels: d.visuels, envoisPlanifies: d.envoisPlanifies });

beforeEach(async () => {
  d = reinitialiserDepots();
  await d.visuels.enregistrer({ id: "vis_1", titre: "Visuel fictif", statut: "valide", reseaux: ["linkedin", "facebook"] } as unknown as Visuel);
});

describe("D16 · repartirComptes (pure)", () => {
  it("un compte par réseau : un seul jeu, compteCible = compte du premier réseau", () => {
    expect(repartirComptes(["linkedin", "facebook"], { linkedin: ["axion:li:page"], facebook: ["prenom-test:fb:page"] }))
      .toEqual({ compteCible: "axion:li:page", comptesParReseau: { linkedin: "axion:li:page", facebook: "prenom-test:fb:page" }, doublons: [] });
  });
  it("aucun choix : rien n'est inventé (comptesParReseau absent)", () => {
    expect(repartirComptes(["linkedin"], {})).toEqual({ compteCible: undefined, comptesParReseau: undefined, doublons: [] });
  });
  it("réseau hors du visuel ou liste vide : ignoré", () => {
    expect(repartirComptes(["linkedin"], { facebook: ["x:fb:1"], linkedin: [] }).comptesParReseau).toBeUndefined();
  });
  it("deux comptes sur un même réseau : signalé (freres)", () => {
    expect(repartirComptes(["linkedin"], { linkedin: ["a:li:1", "b:li:2"] }).doublons).toEqual(["linkedin"]);
  });
});

describe("D16 · programmerEnUnClic avec un compte par réseau", () => {
  it("LinkedIn (Axion IA) + Facebook (page Prénom Test) : un créneau, comptesParReseau exact", async () => {
    const { creneauId } = await programmerEnUnClic(passerelle(), "vis_1", JOUR, T0, undefined, undefined, { linkedin: ["axion:li:page"], facebook: ["prenom-test:fb:page"] });
    const c = await d.creneauxEditoriaux.obtenir(creneauId);
    expect(c?.comptesParReseau).toEqual({ linkedin: "axion:li:page", facebook: "prenom-test:fb:page" });
    expect(c?.compteCible).toBe("axion:li:page");
    expect(await d.creneauxEditoriaux.compter()).toBe(1);
  });
  it("LinkedIn avec deux comptes : refus clair, 0 créneau écrit", async () => {
    await expect(programmerEnUnClic(passerelle(), "vis_1", JOUR, T0, undefined, undefined, { linkedin: ["a:li:1", "b:li:2"] })).rejects.toThrow(/deux comptes|un seul compte/i);
    expect(await d.creneauxEditoriaux.compter()).toBe(0);
  });
  it("identifiant de compte invalide : refus, 0 écriture", async () => {
    await expect(programmerEnUnClic(passerelle(), "vis_1", JOUR, T0, undefined, undefined, { linkedin: ["a b"] })).rejects.toThrow(/compte/i);
    expect(await d.creneauxEditoriaux.compter()).toBe(0);
  });
  it("sans choix : comportement d'avant (compte par défaut, pas de comptesParReseau)", async () => {
    const { creneauId } = await programmerEnUnClic(passerelle(), "vis_1", JOUR, T0);
    const c = await d.creneauxEditoriaux.obtenir(creneauId);
    expect(c?.comptesParReseau).toBeUndefined();
  });
});

describe("D16 · correctifs relecture", () => {
  it("un seul réseau a un compte : l'autre ne reçoit jamais ce compte (compteCible reste le défaut)", async () => {
    const { creneauId } = await programmerEnUnClic(passerelle(), "vis_1", JOUR, T0, undefined, undefined, { facebook: ["prenom-test:fb:page"] });
    const c = await d.creneauxEditoriaux.obtenir(creneauId);
    expect(c).toBeDefined();
    expect(compteDuReseau(c!, "linkedin")).toBe("compte-studio");
    expect(compteDuReseau(c!, "facebook")).toBe("prenom-test:fb:page");
  });
  it("repartirComptes : compteCible absent tant que tous les réseaux n'ont pas de compte", () => {
    expect(repartirComptes(["linkedin", "facebook"], { facebook: ["x:fb:1"] }).compteCible).toBeUndefined();
  });
  it("rendu : deux menus par réseau, et plus de menu unique « compte »", () => {
    const html = renderToStaticMarkup(createElement(BoutonProgrammerVisuel, { id: "vis_1", action: async () => {}, jourParDefaut: JOUR, comptes: [{ id: "a:li:1", nom: "A" }], comptesParReseau: { linkedin: [{ id: "a:li:1", nom: "A" }], facebook: [{ id: "b:fb:1", nom: "B" }] } }));
    expect(html).toContain('name="compte-linkedin"');
    expect(html).toContain('name="compte-facebook"');
    expect(html).not.toMatch(/name="compte"/);
  });
});
