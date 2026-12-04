/**
 * Garde : un fichier "use server" n'exporte que des fonctions asynchrones (et des types).
 * Next refuse tout le module au chargement sinon (« A "use server" file can only export async functions »),
 * et `next build` ne le voit pas : chaque action du fichier répond alors en 500 (incident du 04/12,
 * `export const CODES_REPLANIFICATION` dans actions/replanifier.ts).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = process.cwd();

function fichiers(dossier: string): string[] {
  const sortie: string[] = [];
  for (const nom of readdirSync(dossier)) {
    if (nom === "node_modules" || nom.startsWith(".")) continue;
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) sortie.push(...fichiers(chemin));
    else if (/\.(ts|tsx)$/.test(nom) && !/\.d\.ts$/.test(nom)) sortie.push(chemin);
  }
  return sortie;
}

function estUseServer(source: string): boolean {
  const debut = source.replace(/^\uFEFF/, "").replace(/^\s*(\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*/, "");
  return /^["']use server["']/.test(debut);
}

const PERMIS = [
  /^export\s+async\s+function\b/,
  /^export\s+default\s+async\s+function\b/,
  /^export\s+(declare\s+)?(type|interface)\b/,
  /^export\s+type\s*\{/,
  /^export\s+(const|let)\s+\w+\s*(:[^=]+)?=\s*async\b/,
];

describe('fichiers "use server" : seulement des fonctions asynchrones exportées', () => {
  const tous = fichiers(join(RACINE, "src")).filter((f) => estUseServer(readFileSync(f, "utf8")));

  it("trouve des fichiers d'actions serveur (la garde n'est pas vide)", () => {
    expect(tous.length).toBeGreaterThan(5);
  });

  it("aucun export de constante, d'objet, de classe ou de fonction non asynchrone", () => {
    const fautes: string[] = [];
    for (const f of tous) {
      readFileSync(f, "utf8").split("\n").forEach((ligne, i) => {
        if (!/^export\b/.test(ligne)) return;
        if (PERMIS.some((r) => r.test(ligne))) return;
        fautes.push(`${relative(RACINE, f)}:${i + 1} ${ligne.trim().slice(0, 80)}`);
      });
    }
    expect(fautes).toEqual([]);
  });
});
