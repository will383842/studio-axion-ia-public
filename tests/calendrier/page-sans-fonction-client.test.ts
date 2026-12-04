/**
 * Garde : la page serveur du calendrier n'importe d'un module "use client" que des composants (nom en Majuscule).
 * Une fonction ou une constante venue d'un module client n'est, côté serveur, qu'une référence : l'appeler au rendu
 * casse tout l'écran (incident du 04/12 : suiteFiltres importée de Filtres.tsx après l'ajout de "use client").
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = process.cwd();
const PAGES = ["src/app/(studio)/calendrier/page.tsx"];

function fichierDuModule(specifiant: string, depuis: string): string | null {
  const base = specifiant.startsWith("@/") ? join(RACINE, "src", specifiant.slice(2)) : specifiant.startsWith(".") ? join(RACINE, depuis, "..", specifiant) : null;
  if (!base) return null;
  for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts"]) if (existsSync(base + ext)) return base + ext;
  return null;
}

function estModuleClient(chemin: string): boolean {
  const debut = readFileSync(chemin, "utf8").replace(/^\s*(\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*/, "");
  return /^["']use client["']/.test(debut);
}

describe("page serveur du calendrier : rien d'appelable venant d'un module client", () => {
  for (const page of PAGES) {
    it(`${page} n'importe que des composants depuis un module "use client"`, () => {
      const source = readFileSync(join(RACINE, page), "utf8");
      const fautes: string[] = [];
      for (const m of source.matchAll(/^import\s+(?!type\s)\{([^}]*)\}\s+from\s+["']([^"']+)["']/gm)) {
        const fichier = fichierDuModule(m[2], page);
        if (!fichier || !estModuleClient(fichier)) continue;
        for (const brut of m[1].split(",")) {
          const nom = brut.trim();
          if (!nom || nom.startsWith("type ")) continue;
          const local = nom.split(/\s+as\s+/).pop() ?? nom;
          if (!/^[A-Z][a-z]/.test(local)) fautes.push(`${m[2]} → ${local}`);
        }
      }
      expect(fautes).toEqual([]);
    });
  }

  it("suiteFiltres vient d'un module sans \"use client\"", () => {
    const fichier = fichierDuModule("@/components/calendrier/filtres-suite", "src/x.ts");
    expect(fichier).not.toBeNull();
    expect(estModuleClient(fichier as string)).toBe(false);
  });
});
