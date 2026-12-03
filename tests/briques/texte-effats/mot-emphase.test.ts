/**
 * À SUPPRIMER : fichier créé par erreur dans un dossier au nom mal orthographié (« texte-effats » au lieu de
 * « texte-effets »). Le test de la fiche 11 est `tests/briques/texte-effets/mot-emphase.test.ts`.
 * Les commandes autorisées de cette session n'incluent pas la suppression de fichiers : ce marqueur évite qu'un
 * fichier illisible fasse échouer toute la suite. Voir RESTE.md, à la racine.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("doublon de chemin (à supprimer)", () => {
  it("le test de la fiche 11 est bien au chemin de la fiche", () => {
    expect(existsSync("tests/briques/texte-effets/mot-emphase.test.ts")).toBe(true);
  });
});
