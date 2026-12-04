/** D3 : les pastilles de compte (terracotta Axion IA, moka pour la personne) restent lisibles dans les deux thèmes, et aucune n'est bleue. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(join(__dirname, "../../src/components/calendrier/reperes-comptes.css"), "utf-8");
const GLOBAL = readFileSync(join(__dirname, "../../src/app/globals.css"), "utf-8");
const PAGE = readFileSync(join(__dirname, "../../src/app/(studio)/calendrier/page.tsx"), "utf-8");
function bloc(sel: string, source = CSS): string {
  const i = source.indexOf(`\n${sel} {`);
  expect(i, `bloc ${sel}`).toBeGreaterThanOrEqual(0);
  return source.slice(i, source.indexOf("\n}", i));
}
const racine = bloc(":root");
const sombre = bloc(".theme-sombre");
const racineGlobale = bloc(":root", GLOBAL);
const sombreGlobal = bloc(".theme-sombre", GLOBAL);

function valeur(b: string, nom: string, profondeur = 0): string {
  const re = new RegExp(`^\\s*--${nom}:\\s*([^;]+);`, "m");
  const globalDuTheme = b === sombre ? sombreGlobal : racineGlobale;
  const m = re.exec(b) ?? re.exec(racine) ?? re.exec(globalDuTheme) ?? re.exec(racineGlobale);
  expect(m, `jeton --${nom}`).not.toBeNull();
  const v = m![1]!.trim().replace(/\s*\/\*.*$/, "");
  const ref = /^var\(--([a-z0-9-]+)\)$/.exec(v);
  if (ref && profondeur < 5) return valeur(b, ref[1]!, profondeur + 1);
  return v;
}
function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};
const teinte = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return { r: r!, g: g!, b: b! };
};

describe.each([["clair", racine], ["sombre", sombre]])("pastilles de compte, thème %s", (_nom, b) => {
  it("marque : texte sur terracotta ≥ 4,5:1", () => {
    expect(ratio(valeur(b, "sur-compte"), valeur(b, "compte-marque"))).toBeGreaterThanOrEqual(4.5);
  });
  it("personne : texte sur moka ≥ 4,5:1", () => {
    expect(ratio(valeur(b, "sur-compte-personne"), valeur(b, "compte-personne"))).toBeGreaterThanOrEqual(4.5);
  });
  it("aucune des deux couleurs n'est bleue", () => {
    for (const nom of ["compte-marque", "compte-personne"]) {
      const { r, g, b: bleu } = teinte(valeur(b, nom));
      expect(bleu, nom).toBeLessThanOrEqual(Math.max(r, g));
    }
  });
});

describe("rangement des styles", () => {
  it("les jetons de compte vivent dans le CSS du calendrier, importé par la page, pas dans globals.css", () => {
    expect(GLOBAL).not.toMatch(/--compte-|--sur-compte/);
    expect(PAGE).toMatch(/import "@\/components\/calendrier\/reperes-comptes\.css"/);
  });
});

describe("valeurs fixées par Will", () => {
  it("clair : terracotta #b4512a et moka #2a2520 ; sombre : moka devient #e9dfd3", () => {
    expect(valeur(racine, "compte-marque").toLowerCase()).toBe("#b4512a");
    expect(valeur(racine, "compte-personne").toLowerCase()).toBe("#2a2520");
    expect(valeur(sombre, "compte-personne").toLowerCase()).toBe("#e9dfd3");
  });
});
