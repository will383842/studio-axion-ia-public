/**
 * LOGOS-ANIMATIONS-v1 — contrôle de la base de logos lue par la composition.
 * La base est GÉNÉRÉE : on vérifie seulement qu'elle est exploitable, sans la modifier.
 */
import { describe, expect, it } from "vitest";
import { LOGOS_MARQUES, LICENCE_SOURCE_LOGOS, VERSION_SOURCE_LOGOS } from "../../src/briques/motion/logos-marques/donnees";

describe("base LOGOS_MARQUES", () => {
  it("contient les 139 marques annoncées, toutes validées par Williams", () => {
    const entrees = Object.values(LOGOS_MARQUES);
    expect(entrees.length).toBe(139);
    for (const logo of entrees) expect(logo.statut).toBe("valide");
  });

  it("les 139 entrées portent le statut « valide » (validation du 29/11/2026)", () => {
    const entrees = Object.values(LOGOS_MARQUES);
    expect(entrees).toHaveLength(139);
    expect(entrees.filter((logo) => logo.statut === "valide")).toHaveLength(139);
    expect(entrees.filter((logo) => logo.statut !== "valide")).toEqual([]);
  });

  it("chaque logo a un tracé non vide et des métadonnées valides", () => {
    for (const [cle, logo] of Object.entries(LOGOS_MARQUES)) {
      expect(logo.id, `clé ${cle}`).toBe(cle);
      expect(logo.nom.length, `nom de ${cle}`).toBeGreaterThan(0);
      expect(typeof logo.d, `tracé de ${cle}`).toBe("string");
      expect(logo.d.trim().length, `tracé vide pour ${cle}`).toBeGreaterThan(0);
      expect(logo.couleur, `couleur de ${cle}`).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(logo.vue, `vue de ${cle}`).toHaveLength(4);
      for (const valeur of logo.vue) expect(Number.isFinite(valeur), `vue de ${cle}`).toBe(true);
      expect(logo.vue[2], `largeur de vue de ${cle}`).toBeGreaterThan(0);
      expect(logo.vue[3], `hauteur de vue de ${cle}`).toBeGreaterThan(0);
    }
  });

  it("cite sa source et sa licence", () => {
    expect(VERSION_SOURCE_LOGOS).toBe("simple-icons@16.39.0");
    expect(LICENCE_SOURCE_LOGOS).toBe("CC0-1.0");
  });
});
