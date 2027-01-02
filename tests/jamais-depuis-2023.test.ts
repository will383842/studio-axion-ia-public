/**
 * Garde « jamais dater l'expérience IA » (décision de Will, 09/12/2026).
 * Axion-IA.com est une société établie, pas un freelance : aucun texte produit
 * par le Studio ne date son expérience IA (« depuis 2023 », « since 2023 »).
 * Les dates qui appartiennent à un tiers (source, étude, événement) ne sont pas
 * visées ; la liste blanche ci-dessous les recense, et elle est vide aujourd'hui.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");
const LISTE_BLANCHE: ReadonlySet<string> = new Set<string>([]);
const MOTIF = /depuis 2023|since 2023/i;

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const chemin = join(dir, nom);
    if (statSync(chemin).isDirectory()) {
      if (nom !== "node_modules") fichiers(chemin, acc);
    } else if (/\.(tsx?|json|md|html)$/.test(nom)) {
      acc.push(chemin);
    }
  }
  return acc;
}

describe("jamais dater l'expérience IA (« depuis 2023 »)", () => {
  it("aucun « depuis 2023 » / « since 2023 » dans src/, hors liste blanche", () => {
    const fautes: string[] = [];
    for (const f of fichiers(SRC)) {
      const rel = relative(SRC, f).split("\\").join("/");
      if (LISTE_BLANCHE.has(rel)) continue;
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((ligne, i) => {
          if (MOTIF.test(ligne)) fautes.push(`${rel}:${i + 1}`);
        });
    }
    expect(fautes).toEqual([]);
  });
});
