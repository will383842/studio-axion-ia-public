/**
 * V1-D : « Importer une vidéo déjà faite » est mis en forme comme le reste (champs, case, réseaux, message), sans bleu.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync("src/components/publication/ImporterVideo.tsx", "utf8");

describe("import d'une vidéo déjà faite : mise en forme", () => {
  it("le formulaire est dans une carte aux jetons du Studio", () => {
    expect(src).toMatch(/<form[^>]*className="[^"]*rounded-carte[^"]*border-trait[^"]*bg-surface-1/);
  });
  it("les champs texte et fichier ont le style des champs du Studio", () => {
    expect(src).toMatch(/type="text"[^>]*className="[^"]*rounded-champ[^"]*border-trait/);
    expect(src).toMatch(/type="file"[^>]*className="[^"]*(rounded-champ|file:)/);
  });
  it("les réseaux sont des pastilles et non du texte brut", () => {
    expect(src).toContain("SelecteurPastilles");
  });
  it("le message est une alerte stylée, les cases ont une taille et un espace", () => {
    expect(src).toMatch(/role="alert"[^>]*className="[^"]*bg-brique-doux/);
    expect(src).toMatch(/type="checkbox"[^>]*className="[^"]*size-5/);
  });
  it("aucune couleur bleue", () => {
    expect(src).not.toMatch(/\b(blue|sky|indigo|azur|bleu)\b/i);
  });
});
