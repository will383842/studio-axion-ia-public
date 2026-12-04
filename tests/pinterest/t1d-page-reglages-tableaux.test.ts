/**
 * T1d : la carte « Thèmes → tableaux » est posée dans Réglages › Pinterest, après la carte Pinterest. Lecture statique de la page
 * (modèle tests/dosage-motion/page-reglages.test.ts) : retirer le branchement fait rougir chaque test.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PAGE = readFileSync("src/app/(studio)/reglages/page.tsx", "utf8");

describe("Réglages : carte « Thèmes → tableaux »", () => {
  it('est dans le bloc id="pinterest", après CartePinterest et avant la fermeture de la CartePliante', () => {
    const debut = PAGE.indexOf('<CartePliante id="pinterest"');
    const pinterest = PAGE.indexOf("<CartePinterest vue={pinterest} />");
    const carte = PAGE.indexOf("<CarteTableauxParTheme");
    const fin = PAGE.indexOf("</CartePliante>", debut);
    expect(debut).toBeGreaterThan(0);
    expect(pinterest).toBeGreaterThan(debut);
    expect(carte).toBeGreaterThan(pinterest);
    expect(carte).toBeLessThan(fin);
    expect(PAGE).toContain("texteInitial={texteTableaux}");
    expect(PAGE).toContain("tableauxConnus={tableauxConnus}");
    expect(PAGE).toContain("erreurLecture={erreurTableaux}");
  });

  it("lit en parallèle les tableaux et les canaux enregistrés (la panne des canaux ne casse pas la page)", () => {
    expect(PAGE.match(/lireTableauxParTheme\(/g) ?? []).toHaveLength(1);
    expect(PAGE).toMatch(/canauxZernioEnregistres\(\)\s*\.catch\(/);
    expect(PAGE).toMatch(/Promise\.all\(\[\s*lireTableauxParTheme\(\)\s*,\s*canauxZernioEnregistres\(\)\s*\.catch\(/);
    expect(PAGE).toContain('tableaux.ok ? correspondanceEnTexte(tableaux.table) : ""');
    expect(PAGE).toContain('tableaux.erreurs.join(" ; ")');
    expect(PAGE).toContain("nomsTableauxPinterest(canauxZernio?.canaux ?? [])");
  });

  it("n'appelle ni fetch ni Zernio", () => {
    expect(PAGE).not.toContain("fetch(");
    expect(PAGE).not.toContain("zernio.com");
  });
});
