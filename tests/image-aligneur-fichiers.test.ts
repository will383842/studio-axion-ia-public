/**
 * La construction de l'image `studio-aligneur` lance les essais Python du dossier. Tout fichier du dépôt que ces essais
 * lisent HORS de `studio-aligneur/` doit être copié par le Dockerfile, sinon l'image ne se construit plus.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), "utf8");
const ESSAIS = "studio-aligneur/tests";

/** Suites de textes (`"..", "src", "x.ts"` ou `"NOTICE.md"`) qui désignent un élément du dépôt hors du dossier. */
function cheminsLus(source: string): string[] {
  const suites = source.match(/(["'])[\w.\-/]+\1(\s*[,/]\s*(["'])[\w.\-/]+\3)*/g) ?? [];
  return suites.flatMap((suite) => {
    const morceaux = [...suite.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
    const remonte = morceaux.some((m) => m === ".." || m.startsWith("../"));
    const chemin = posix.normalize(morceaux.join("/")).replace(/^(\.\.\/)+/, "");
    const absolu = join(process.cwd(), chemin);
    if (chemin.startsWith(".") || chemin.startsWith("/") || chemin.startsWith("studio-aligneur") || !existsSync(absolu)) return [];
    // Un dossier ne compte que si le chemin remonte (`"tests"` seul est le nom d'un dossier local).
    return statSync(absolu).isFile() || remonte ? [chemin] : [];
  });
}

const chemins = [...new Set(readdirSync(join(process.cwd(), ESSAIS)).filter((f) => f.endsWith(".py")).flatMap((f) => cheminsLus(lire(`${ESSAIS}/${f}`))))].sort();

describe("image studio-aligneur : fichiers lus hors du dossier par ses essais", () => {
  const dockerfile = lire("deploiement/studio-aligneur/Dockerfile");
  const ignore = lire("deploiement/studio-aligneur/Dockerfile.dockerignore").split("\n");

  it("repère les fichiers connus", () => {
    expect(chemins).toEqual(expect.arrayContaining(["deploiement/docker-compose.yml", "src/briques/qualite-prise/seuils.ts", "studio-rendu/src/composition/ffmpeg.ts", "tests/fixtures/banc-coupes"]));
  });

  it.each(chemins)("%s est envoyé à la construction, copié au même endroit avant les essais, puis effacé", (chemin) => {
    const avantEssais = dockerfile.split("\nRUN python -m unittest")[0];
    expect(avantEssais.split("\n")).toContain(`COPY ${chemin} /${chemin}`);
    expect(ignore).toContain(`!${chemin}`);
    const efface = /rm -rf tests (.*?)\\\n/.exec(dockerfile)?.[1].split(" ") ?? [];
    expect(efface.some((e) => `/${chemin}` === e || `/${chemin}`.startsWith(`${e}/`))).toBe(true);
  });
});
