import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nomDuReseau } from "@/reseaux/hors-video";

// Pinterest n'est que dans hors-video : obtenirReseau("pinterest") lève. Ces fichiers n'ont besoin que du NOM.
const FICHIERS = ["src/services/buffer.ts", "src/services/hashtags.ts", "src/services/generateur-ecran.ts", "src/domaine/jaquettes-reseau.ts"];

describe("noms de réseau sans obtenirReseau (Pinterest)", () => {
  it("nomDuReseau ne lève pas pour pinterest", () => {
    expect(() => nomDuReseau("pinterest")).not.toThrow();
  });
  it.each(FICHIERS)("%s ne lit pas .nom via obtenirReseau", (f) => {
    expect(readFileSync(f, "utf8")).not.toMatch(/obtenirReseau\([^)]*\)\.nom/);
  });
});
