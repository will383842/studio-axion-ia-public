import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FAMILLE_CSS } from "../../src/briques/charte/axion-2026";
import { CARACTERES_ECRITURE, MANROPE_BOLD, MANROPE_EXTRABOLD, MANROPE_MEDIUM, MANROPE_SEMIBOLD } from "../../src/briques/stylo/metriques-ecriture";
import { largeurEcrite } from "../../src/briques/stylo/mesure-ecriture";
import { POLICES_V2 } from "../../src/briques/tableau-scene/v2/charte";
import { largeurNiveau } from "../../src/moteurs/montage-tableau/mise-en-page";

/**
 * P7-b (décision de Williams du 21/11 : MANROPE PARTOUT) : le tableau animé, la carte de fin et la miniature de série
 * ne dessinent plus Montserrat ni Inter, et la mise en page mesure avec les largeurs de Manrope.
 * Lecture de TEXTE seule, chemins CALCULÉS depuis ce fichier (aucun import de `studio-rendu/**` dans `tests/**`).
 */
const RACINE = new URL("../../", import.meta.url);
const lire = (rel: string) => readFileSync(new URL(rel, RACINE), "utf8");
/** Code sans commentaires (les commentaires peuvent nommer l'ancienne police). */
const sansCommentaires = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const COMPOSITIONS = [
  "studio-rendu/compositions/tableau/TableauScene.tsx",
  "studio-rendu/compositions/tableau/reference/PageReference.tsx",
  "studio-rendu/compositions/tableau/reference/PageReference3.tsx",
  "studio-rendu/compositions/tableau/v2/EcranV2.tsx",
  "studio-rendu/compositions/commune/fin/Fin.tsx",
  "studio-rendu/compositions/commune/miniature-serie/MiniatureSerie.tsx",
];
/** Sources que la fiche fait passer à Manrope : elles ne doivent plus nommer les polices d'avant. */
const SOURCES = [
  "src/briques/habillage/charte-video.ts",
  "src/briques/tableau-scene/v2/charte.ts",
  "src/briques/tableau-scene/reference/charte.ts",
  "src/briques/stylo/metriques-ecriture.ts",
  "src/briques/stylo/mesure-ecriture.ts",
];
const FICHIERS = [...COMPOSITIONS, ...SOURCES];
/** Compositions qui portent le chargement de la police (les autres sont dessinées par elles). */
const HOTES = [
  "studio-rendu/compositions/tableau/TableauScene.tsx",
  "studio-rendu/compositions/tableau/reference/PageReference3.tsx",
  "studio-rendu/compositions/commune/fin/Fin.tsx",
  "studio-rendu/compositions/commune/miniature-serie/MiniatureSerie.tsx",
];

const INDEX = new Map<string, number>();
Array.from(CARACTERES_ECRITURE).forEach((c, i) => {
  if (!INDEX.has(c)) INDEX.set(c, i);
});

/** Largeur (px) d'un texte dans une table Manrope, même règle que `mesure-ecriture.ts`. */
function largeurManrope(texte: string, table: { unitesParEm: number; largeurs: readonly number[] }, taillePx: number, approcheEm = 0): number {
  let em = 0;
  for (const c of texte) {
    const i = INDEX.get(c) ?? INDEX.get(c.normalize("NFD")[0]);
    if (i === undefined) throw new Error(`caractère absent de la table : ${c}`);
    em += table.largeurs[i] / table.unitesParEm;
  }
  return (em + Array.from(texte).length * approcheEm) * taillePx;
}

describe("P7-b : le tableau animé, la fin et la miniature de série dessinent en Manrope", () => {
  it("aucun « Montserrat » ni « Inter » dans le code des onze fichiers de la fiche (hors commentaires)", () => {
    for (const f of FICHIERS) expect(sansCommentaires(lire(f)), f).not.toMatch(/Montserrat|\bInter\b/);
  });

  it("les quatre tables Manrope sont celles des fichiers de police, à l'unité près", () => {
    expect(MANROPE_EXTRABOLD.unitesParEm).toBe(2000);
    expect(MANROPE_BOLD.unitesParEm).toBe(2000);
    expect(MANROPE_MEDIUM.unitesParEm).toBe(2000);
    expect(MANROPE_SEMIBOLD.unitesParEm).toBe(2000);
    for (const t of [MANROPE_EXTRABOLD, MANROPE_BOLD, MANROPE_MEDIUM, MANROPE_SEMIBOLD]) expect(t.largeurs.length).toBe(Array.from(CARACTERES_ECRITURE).length);
  });

  it("le titre est MESURÉ en Manrope ExtraBold, pas dans une autre police", () => {
    // `largeurNiveau` ajoute l'approche du niveau titre (-0,02 em), comme la mise en page.
    expect(largeurNiveau("Idées", "titre", 100)).toBeCloseTo(largeurManrope("Idées", MANROPE_EXTRABOLD, 100, -0.02), 9);
    // Une table plus fine donnerait une autre largeur : la preuve que c'est bien ExtraBold qui est lu.
    expect(largeurNiveau("Idées", "titre", 100)).not.toBeCloseTo(largeurManrope("Idées", MANROPE_BOLD, 100, -0.02), 6);
    expect(largeurManrope("Idées", MANROPE_EXTRABOLD, 100)).toBeGreaterThan(largeurManrope("Idées", MANROPE_MEDIUM, 100));
  });

  it("le texte est mesuré en Manrope Bold et le détail en Manrope Medium (pas la table d'à côté)", () => {
    const mot = "Contrôles";
    // Comparaison à une largeur recalculée indépendamment depuis la table : remplacer la table change le résultat.
    expect(largeurEcrite(mot, "texte", 100)).toBeCloseTo(largeurManrope(mot, MANROPE_BOLD, 100), 9);
    expect(largeurEcrite(mot, "detail", 100)).toBeCloseTo(largeurManrope(mot, MANROPE_MEDIUM, 100), 9);
    expect(largeurEcrite(mot, "texte", 100)).not.toBeCloseTo(largeurManrope(mot, MANROPE_SEMIBOLD, 100), 6);
    expect(largeurEcrite(mot, "detail", 100)).not.toBeCloseTo(largeurManrope(mot, MANROPE_BOLD, 100), 6);
  });

  it("POLICES_V2 est la charte : FAMILLE_CSS, titres 800, texte 700", () => {
    expect(POLICES_V2.titre).toEqual({ famille: FAMILLE_CSS, graisse: 800 });
    expect(POLICES_V2.texte).toEqual({ famille: FAMILLE_CSS, graisse: 700 });
  });

  it("chaque hôte APPELLE chargerPoliceMarque() (pas seulement l'import)", () => {
    for (const f of HOTES) {
      const code = sansCommentaires(lire(f)).replace(/^import .*$/gm, "");
      expect(code, f).toMatch(/(^|[^\w.])chargerPoliceMarque\(\);/m);
    }
  });

  it("graisses exigées : détail 500, nom de chapitre 600 ; jamais 900 ni 400", () => {
    const page3 = sansCommentaires(lire("studio-rendu/compositions/tableau/reference/PageReference3.tsx"));
    expect(page3).toMatch(/detail:\s*\{[^}]*poids:\s*500/);
    expect(page3).toMatch(/fontWeight:\s*600/);
    for (const f of COMPOSITIONS) expect(sansCommentaires(lire(f)), f).not.toMatch(/fontWeight:\s*(?:900|400)\b/);
  });
});
