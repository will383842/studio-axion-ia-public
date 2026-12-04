/**
 * Garde : « Proposer un texte » signale ses erreurs avec le jeton du thème `brique` (src/app/globals.css).
 * `text-danger` n'existe pas dans le thème : le message d'erreur et le compteur dépassé s'affichaient sans couleur.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(process.cwd(), "src/components/calendrier/ProposerTexte.tsx"), "utf8");
const theme = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

describe("ProposerTexte : couleur d'erreur du thème", () => {
  it("n'emploie pas text-danger (absent du thème)", () => {
    expect(source).not.toMatch(/\btext-danger\b/);
  });
  it("emploie text-brique, et le thème définit --brique", () => {
    expect(source).toMatch(/\btext-brique\b/);
    expect(theme).toMatch(/--brique\s*:/);
  });
});
