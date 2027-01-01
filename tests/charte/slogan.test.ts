/** X-17 : le seul slogan autorisé, au caractère près, écrit à UN seul endroit. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MARQUE, SLOGAN } from "@/briques/charte/slogan";

const fichiers = (d: string): string[] => readdirSync(d).flatMap((n) => (n === "node_modules" ? [] : statSync(join(d, n)).isDirectory() ? fichiers(join(d, n)) : [join(d, n)]));

describe("slogan", () => {
  it("égalité stricte, apostrophe comprise", () => {
    expect(SLOGAN).toBe("Nous transformons votre entreprise. L'IA est le moyen.");
    expect(MARQUE).toBe("Axion-IA.com");
  });
  it("aucune composition du rendu ne le recopie", () => {
    // « votre entreprise » seul existe déjà dans un exemple de commentaire : la garde vise les deux phrases du slogan.
    const fautifs = fichiers("studio-rendu/compositions")
      .filter((f) => /\.(tsx?|json)$/.test(f))
      .filter((f) => /transform\w+ votre entreprise|est le moyen/i.test(readFileSync(f, "utf8")));
    expect(fautifs).toEqual([]);
  });
});
