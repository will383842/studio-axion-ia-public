import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const lire = (f: string) => readFileSync(join(process.cwd(), "src/components/calendrier", f), "utf-8");

describe("Calendrier : couleurs du thème seulement (CAL-GARDES-COULEURS)", () => {
  it("l'image agrandie des épingles utilise le voile du thème, pas du noir en dur", () => {
    const src = lire("PanneauRattrapageEpingles.tsx");
    expect(src).toContain("bg-voile");
    expect(src).not.toMatch(/bg-black/);
  });
  it("le jour courant, les survols et le focus du calendrier gardent l'accent terracotta (décision du 04/12)", () => {
    const grille = lire("GrilleMois.tsx");
    expect(grille).toContain("border-orange bg-orange-doux");
    expect(grille).toContain("hover:border-orange");
    expect(grille).not.toMatch(/-accent/);
    expect(lire("FicheEntree.tsx")).toContain("focus:border-orange");
    expect(lire("Vues.tsx")).toContain("hover:border-orange hover:text-orange-vif");
  });
});
