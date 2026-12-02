import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Fichiers où le réseau peut être pinterest (obtenirReseau lève) : seul le nom est lu, donc nomDuReseau.
const FICHIERS = ["src/components/publication/ListeAPublier.tsx", "src/components/videos/PastillesReseaux.tsx", "src/domaine/formats/controle-lancement.ts"];

describe("noms de réseau sans obtenirReseau (listes, Pinterest)", () => {
  it.each(FICHIERS)("%s ne lit pas .nom via obtenirReseau", (f) => {
    const t = readFileSync(f, "utf8");
    expect(t).not.toMatch(/obtenirReseau\([^)]*\)\.nom/);
    expect(t).toContain("nomDuReseau");
  });
});
