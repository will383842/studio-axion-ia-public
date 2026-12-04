import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/calendrier/VueAgenda.tsx", "utf8");

describe("CAL-12c : jour courant de l'agenda en terracotta (décision du 04/12)", () => {
  it("n'emploie plus les jetons accent bleu pour le jour courant", () => {
    expect(source).not.toMatch(/border-accent\b/);
    expect(source).not.toMatch(/text-accent\b/);
  });

  it("marque le jour courant par border-orange et text-orange-vif", () => {
    expect(source).toContain("border-orange bg-surface-2");
    expect(source).toContain('"text-orange-vif" : "text-texte-doux"');
  });
});
