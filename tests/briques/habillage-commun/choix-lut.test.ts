/**
 * C6-H9 — `choisirLut` (branché par le profil du chantier 1, pas encore appelé) : pur, déterministe, écarte la
 * dernière LUT de l'historique quand une autre existe, `null` si aucune n'est validée. Fichier lu par le rendu :
 * aucun import `@/…`, aucun `Math.random`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { choisirLut } from "@/briques/motion/habillage-commun/choix-lut";

const VALIDEES = ["lut-terracotta", "lut-ivoire", "lut-encre"];

describe("choisirLut", () => {
  it("aucune LUT validée : null", () => {
    expect(choisirLut([], ["lut-encre"], 1)).toBeNull();
    expect(choisirLut([], [], 42)).toBeNull();
  });

  it("déterministe : même graine, même choix (et le choix est toujours une LUT validée)", () => {
    for (let graine = 0; graine < 100; graine++) {
      const choix = choisirLut(VALIDEES, [], graine);
      expect(VALIDEES).toContain(choix);
      expect(choisirLut(VALIDEES, [], graine)).toBe(choix);
    }
  });

  it("écarte la dernière LUT de l'historique quand une autre existe", () => {
    for (let graine = 0; graine < 300; graine++) {
      expect(choisirLut(VALIDEES, ["lut-ivoire", "lut-encre"], graine)).not.toBe("lut-encre");
      expect(choisirLut(VALIDEES, ["lut-terracotta"], graine)).not.toBe("lut-terracotta");
    }
    // Une dernière LUT qui n'est pas dans la liste ne retire rien.
    expect(VALIDEES).toContain(choisirLut(VALIDEES, ["autre"], 7));
  });

  it("une seule LUT validée revient même si c'était la dernière", () => {
    expect(choisirLut(["lut-encre"], ["lut-encre"], 3)).toBe("lut-encre");
  });

  it("la source n'importe aucun `@/…` et n'utilise pas `Math.random`", () => {
    const source = readFileSync(join("src", "briques", "motion", "habillage-commun", "choix-lut.ts"), "utf8");
    expect(source).not.toMatch(/@\//);
    expect(source).not.toMatch(/Math\.random/);
  });
});
