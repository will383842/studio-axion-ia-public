/** D-08b · le dessin des huit modèles, noir et ivoire. Textes d'exemple du catalogue, `remotion` simulé. */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { carteExemple, carteExempleEtendue, couleursDe, miseEnPage, MODELES_CLAIRS, paletteDe } from "@/briques/motion";
import { contrasteWcag, PALETTE } from "@/briques/charte/axion-2026";
import { CHARTE_2027 } from "@/briques/charte/charte-2027";
import { COULEURS } from "@/briques/motion/jetons";

// Une seule copie de React : celle du moteur de rendu quand il est installé (ses compositions la chargent), sinon celle
// du studio.
const MOTEUR = join(__dirname, "../../studio-rendu/package.json");
const requis = createRequire(existsSync(join(__dirname, "../../studio-rendu/node_modules/react")) ? MOTEUR : __filename);
const { createElement } = requis("react") as typeof import("react");
const { renderToStaticMarkup } = requis("react-dom/server") as typeof import("react-dom/server");

const etat = vi.hoisted(() => ({ image: 0 }));
const faux = vi.hoisted(() => () => ({
  useCurrentFrame: () => etat.image,
  Img: (p: { src?: string; style?: object }) => ({ $$typeof: Symbol.for("react.transitional.element"), type: "img", key: null, ref: null, props: { src: p.src, style: p.style } }),
  AbsoluteFill: (p: { children?: unknown; style?: object }) => ({ $$typeof: Symbol.for("react.transitional.element"), type: "div", key: null, ref: null, props: { style: p.style, children: p.children } }),
}));
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());
vi.mock("../../studio-rendu/compositions/commune/motion/polices", () => ({ chargerPolicesMotion: () => undefined }));

const DOSSIER = "studio-rendu/compositions/commune/motion";
const MODELES = [
  ["liste", "MotionListe"], ["chiffre", "MotionChiffre"], ["avant-apres", "MotionAvantApres"], ["ligne-de-temps", "MotionLigneDeTemps"],
  ["deux-colonnes", "MotionDeuxColonnes"], ["titre", "MotionTitre"], ["icone-mot", "MotionIconeMot"], ["probleme-solution", "MotionProblemeSolution"],
  ["graphique", "MotionGraphique"], ["check-list", "MotionCheckList"], ["capture-annotee", "MotionCaptureAnnotee"], ["titre-plein-ecran", "MotionTitrePleinEcran"], ["documentaire", "MotionDocumentaire"],
] as const;
type Modele = (typeof MODELES)[number][0];
const ETENDUS: readonly Modele[] = ["icone-mot", "probleme-solution", "graphique", "check-list", "capture-annotee", "titre-plein-ecran", "documentaire"];
const INSTANTS = [20, 60, 120];

async function html(modele: Modele, fichier: string, disposition: "moitie-haute" | "plein-ecran", image: number, extra: object = {}): Promise<string> {
  const composant = (await import(/* @vite-ignore */ ["..", "..", DOSSIER, fichier].join("/"))) as Record<string, (p: object) => ReactElement>;
  const carte = (ETENDUS as readonly string[]).includes(modele) ? carteExempleEtendue(modele as never) : carteExemple(modele as never);
  etat.image = image;
  return renderToStaticMarkup(createElement(composant[fichier], { ...miseEnPage("9:16", disposition, 6), donnees: carte.donnees, ...extra } as object));
}

async function tout(modele: Modele, fichier: string, extra: object = {}): Promise<string> {
  const pages: string[] = [];
  for (const disposition of ["moitie-haute", "plein-ecran"] as const) for (const image of INSTANTS) pages.push(await html(modele, fichier, disposition, image, extra));
  return pages.join("\n");
}

const empreinte = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Relevées sur le dessin d'AVANT la fiche : sans palette, rien ne doit bouger. */
const AVANT: Record<string, string> = {
  liste: "eaf362d4b98e93a8", chiffre: "25ec8c214df4d79e", "avant-apres": "7c8999adb8907430", "ligne-de-temps": "1d031819a803657f",
  "deux-colonnes": "48fee658d3ba8e95", titre: "1f69711c99f827d6", "icone-mot": "668a49951305c049", "probleme-solution": "384db5ac8d915da0",
  graphique: "1aeee2d84c6e9d10", "check-list": "3270d2d2d7249b70", "capture-annotee": "2a60151102d4844e", "titre-plein-ecran": "95807e8756758d23", documentaire: "55a6badbbf101b08",
};

describe("D-08b · sans palette, le dessin est celui d'avant", () => {
  it.each(MODELES)("%s", async (modele, fichier) => {
    const page = await tout(modele, fichier);
    expect(page.length).toBeGreaterThan(1000);
    expect(empreinte(page)).toBe(AVANT[modele]);
  });
});

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexDe = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** Les couleurs écrites dans le dessin, en `#RRGGBB` majuscules (opacité ignorée). */
function couleursEcrites(page: string): Set<string> {
  const trouvees = new Set((page.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((c) => c.toUpperCase()));
  for (const m of page.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)) trouvees.add(hexDe([+m[1], +m[2], +m[3]]));
  return trouvees;
}

/** Première couleur d'un fond, composée sur le fond du parent. */
function fondDe(style: string, parent: string): string {
  const fond = /(?:^|;)background(?:-color)?:([^;]+)/.exec(style)?.[1];
  if (!fond) return parent;
  const rgba = /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(fond);
  const hex = /#[0-9A-Fa-f]{6}/.exec(fond);
  if (rgba && (!hex || rgba.index < hex.index)) {
    const a = Number(rgba[4]);
    return hexDe(rgb(parent).map((v, i) => v * (1 - a) + Number(rgba[i + 1]) * a));
  }
  return hex ? hex[0].toUpperCase() : parent;
}

/** Chaque texte du HTML avec sa couleur et le fond de ses ancêtres. */
function textes(page: string): { texte: string; couleur: string; fond: string }[] {
  const ivoire = CHARTE_2027.couleurs.ivoire;
  let pile = [{ couleur: CHARTE_2027.couleurs.encre as string, fond: ivoire as string }];
  const sortie: { texte: string; couleur: string; fond: string }[] = [];
  for (const [, ferme, nom, attributs, autoferme, texte] of page.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const haut = pile[pile.length - 1];
    if (texte !== undefined) {
      if (texte.trim()) sortie.push({ texte, ...haut });
    } else if (ferme) pile.pop();
    else if (!autoferme) {
      const style = /style="([^"]*)"/.exec(attributs)?.[1] ?? "";
      const couleur = /(?:^|;)color:(#[0-9A-Fa-f]{6})/.exec(style)?.[1]?.toUpperCase() ?? haut.couleur;
      pile = [...pile, { couleur, fond: fondDe(style, haut.fond) }];
    }
    void nom;
  }
  return sortie;
}

describe("D-08b · la palette claire", () => {
  it("sans argument, le MÊME objet COULEURS ; claire : charte 2027, sans corail", () => {
    expect(couleursDe()).toBe(COULEURS);
    const claires = Object.values(couleursDe("claire"));
    expect(claires).not.toContain(CHARTE_2027.couleurs.corail);
    for (const c of claires) expect(Object.values(CHARTE_2027.couleurs)).toContain(c);
    const p = couleursDe("claire");
    for (const [texte, fond] of [[p.creme, p.fond], [p.cremeAttenuee, p.fond], [p.cremeAttenuee, p.surface], [p.orange, p.fond], [p.orange, p.surface], [p.fond, p.orange]]) expect(contrasteWcag(texte, fond)).toBeGreaterThanOrEqual(4.5);
  });

  it("treize modèles (D-08c), et et seulement si le réglage est allumé", () => {
    expect([...MODELES_CLAIRS]).toEqual(MODELES.map(([m]) => m).sort((a, b) => MODELES_CLAIRS.indexOf(a) - MODELES_CLAIRS.indexOf(b)));
    for (const m of MODELES_CLAIRS) expect(paletteDe(m, true)).toBe("claire");
    for (const m of MODELES_CLAIRS) expect(paletteDe(m, false)).toBeUndefined();
    for (const m of ["sur-mesure", "inconnu", undefined]) expect(paletteDe(m, true)).toBeUndefined();
  });

  it.each(MODELES)("%s : aucun noir, aucune lueur, textes lisibles", async (modele, fichier) => {
    for (const style of [undefined, "spectaculaire"]) {
      const page = await tout(modele, fichier, { palette: "claire", ...(style ? { style } : {}) });
      expect(page).not.toContain("radial-gradient");
      expect(page).not.toContain("drop-shadow");
      expect(page).not.toContain("mix-blend-mode");
      const ecrites = [...couleursEcrites(page)];
      const charte2027 = Object.values(CHARTE_2027.couleurs) as string[];
      expect(ecrites.filter((c) => !charte2027.includes(c))).toEqual([]);
      const anciennes = [PALETTE.noir, PALETTE.ivoire, PALETTE.orange, PALETTE.grisSurNoir].map((c) => c.toUpperCase());
      expect(ecrites.filter((c) => anciennes.includes(c))).toEqual([]);
      expect(ecrites).not.toContain(CHARTE_2027.couleurs.corail);
      const lus = textes(page);
      expect(lus.length).toBeGreaterThan(3);
      expect(lus.filter((t) => contrasteWcag(t.couleur, t.fond) < 4.5)).toEqual([]);
    }
  });

  it("une ombre reste légère : encre à 18 % au plus", async () => {
    for (const [modele, fichier] of MODELES) {
      const page = await tout(modele, fichier, { palette: "claire" });
      for (const ombre of page.match(/box-shadow:[^;"]+/g) ?? []) {
        for (const m of ombre.matchAll(/0 [\d.]+px [\d.]+px rgba\(20, 16, 14, ([\d.]+)\)/g)) expect(Number(m[1]), `${modele} ${ombre}`).toBeLessThanOrEqual(0.18);
      }
    }
  });
});

/** D-08c : l'exemple du catalogue n'a qu'une variante de graphique ; les deux autres, ici. */
describe("D-08c · courbe et camembert", () => {
  const donnees = (variante: "courbe" | "camembert") => ({ ...(carteExempleEtendue("graphique").donnees as object), variante });
  it.each([["courbe", "250dce79164b99d9"], ["camembert", "6dfb3158769866ba"]] as const)("%s : sans palette, comme avant ; claire, sans lueur et lisible", async (variante, avant) => {
    expect(empreinte(await tout("graphique", "MotionGraphique", { donnees: donnees(variante) }))).toBe(avant);
    const page = await tout("graphique", "MotionGraphique", { donnees: donnees(variante), palette: "claire" });
    expect(page).not.toMatch(/radial-gradient|drop-shadow|mix-blend-mode/);
    const charte = Object.values(CHARTE_2027.couleurs) as string[];
    expect([...couleursEcrites(page)].filter((c) => !charte.includes(c))).toEqual([]);
    expect(textes(page).filter((t) => contrasteWcag(t.couleur, t.fond) < 4.5)).toEqual([]);
  });
});
