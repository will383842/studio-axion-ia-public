/**
 * Logo Axion-IA sur l'épingle d'article (fiche L1, « OK LOGO » du 29/11) : le plan pose un logo de 210 px de large,
 * 89 px de haut, centré horizontalement et dans la marge du bas (sous la zone 120..1380), sans chevaucher le pied,
 * les lignes ni les traits. Le reste du plan (lignes, traits, pied, taille) ne bouge pas. Le logo vient de
 * `logo-axion.ts` (donnée PNG intégrée, aucun fichier externe ni réseau).
 */
import { createElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EPINGLE_ARTICLE_EXEMPLE } from "../../studio-rendu/compositions/commune/epingle-article/exemple";
import { LOGO_AXION_EPINGLE } from "../../studio-rendu/compositions/commune/epingle-article/logo-axion";
import { DIMENSIONS_EPINGLE_ARTICLE, planifierEpingleArticle, zoneEpingleArticle, type ProprietesEpingleArticle } from "../../studio-rendu/compositions/commune/epingle-article/plan";

// Sans les dépendances de studio-rendu, « remotion » est simulé : AbsoluteFill est un simple div, Img une vraie balise img
// (c'est justement le balisage que le rendu Remotion produit). Le logo doit apparaître dans ce balisage.
vi.mock("remotion", async () => {
  const { createElement } = await import("react");
  return {
    AbsoluteFill: (p: { children?: ReactNode; style?: CSSProperties }) => createElement("div", { style: p.style }, p.children),
    Img: (p: { src?: string; alt?: string; style?: CSSProperties }) => createElement("img", p),
    delayRender: () => 0,
    continueRender: () => undefined,
    cancelRender: () => undefined,
  };
});

type ComposantEpingleArticle = (p: ProprietesEpingleArticle) => ReactElement;
let EpingleArticle: ComposantEpingleArticle;
beforeAll(async () => {
  // Chemin composé : TypeScript ne suit pas studio-rendu (dépendances Remotion absentes), Vite résout au moment du test.
  const base = ["..", "..", "studio-rendu", "compositions", "commune", "epingle-article", "EpingleArticle"].join("/");
  EpingleArticle = ((await import(/* @vite-ignore */ base)) as { EpingleArticle: ComposantEpingleArticle }).EpingleArticle;
});

type Rect = { x: number; y: number; largeur: number; hauteur: number };

/** Deux rectangles se chevauchent si leurs surfaces se recouvrent strictement (bords mitoyens acceptés). */
function chevauche(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;
}

/** Valeurs connues du plan de l'exemple, relevées avant l'ajout du logo : elles ne doivent pas changer. */
const PLAN_SANS_LOGO_ATTENDU = {
  taille: 113,
  lignes: [
    {
      texte: "Gagner une",
      px: { x: 80, y: 512, largeur: 679, hauteur: 120 },
      mots: [
        { texte: "Gagner", x: 80, largeur: 425.33200000000005, cle: false },
        { texte: "une", x: 535.9550000000002, largeur: 222.60999999999999, cle: false },
      ],
    },
    {
      texte: "heure par jour",
      px: { x: 80, y: 632, largeur: 826, hauteur: 120 },
      mots: [
        { texte: "heure", x: 80, largeur: 340.695, cle: true },
        { texte: "par", x: 451.318, largeur: 192.778, cle: false },
        { texte: "jour", x: 674.7189999999999, largeur: 230.63299999999998, cle: false },
      ],
    },
    {
      texte: "sur vos devis",
      px: { x: 80, y: 752, largeur: 753, hauteur: 120 },
      mots: [
        { texte: "sur", x: 80, largeur: 183.286, cle: false },
        { texte: "vos", x: 293.909, largeur: 200.34900000000002, cle: false },
        { texte: "devis", x: 524.8810000000001, largeur: 307.36, cle: false },
      ],
    },
  ],
  traits: [{ x: 80, y: 752, largeur: 341, hauteur: 9 }],
  pied: { texte: "axion-ia.com", px: { x: 80, y: 1324, largeur: 840, hauteur: 56 }, taille: 45 },
};

const base: ProprietesEpingleArticle = EPINGLE_ARTICLE_EXEMPLE;

describe("épingle d'article : logo Axion-IA", () => {
  it("logo présent : 210 × 89, centré horizontalement et dans la marge du bas", () => {
    const plan = planifierEpingleArticle(base);
    expect(plan.logo).toBeDefined();
    expect(plan.logo.px.largeur).toBe(210);
    expect(plan.logo.px.hauteur).toBe(89);
    // Centré horizontalement : x + largeur / 2 = 500 (demi-largeur de l'image).
    expect(plan.logo.px.x + plan.logo.px.largeur / 2).toBe(DIMENSIONS_EPINGLE_ARTICLE.largeur / 2);
    // Centré dans la marge du bas : zone 120 + 1260 = 1380, marge 1380..1500.
    const basZone = zoneEpingleArticle().y + zoneEpingleArticle().hauteur;
    expect(plan.logo.px.y).toBeGreaterThanOrEqual(basZone);
    expect(plan.logo.px.y + plan.logo.px.hauteur).toBeLessThanOrEqual(DIMENSIONS_EPINGLE_ARTICLE.hauteur);
    // Position exacte de l'exemple : x = (1000 - 210) / 2, y = 1380 + round((120 - 89) / 2).
    expect(plan.logo.px).toEqual({ x: 395, y: 1396, largeur: 210, hauteur: 89 });
  });

  it("le logo ne chevauche ni le pied, ni les lignes, ni les traits (titre court et titre long)", () => {
    const titres: ProprietesEpingleArticle[] = [
      base,
      { ...base, titre: "Gagner une heure", motCle: "heure" },
      { ...base, titre: Array.from({ length: 14 }, () => "dolor").join(" "), motCle: "dolor" },
    ];
    for (const p of titres) {
      const plan = planifierEpingleArticle(p);
      expect(chevauche(plan.logo.px, plan.pied.px), p.titre).toBe(false);
      for (const l of plan.lignes) expect(chevauche(plan.logo.px, l.px), `${p.titre} · ${l.texte}`).toBe(false);
      for (const t of plan.traits) expect(chevauche(plan.logo.px, t), p.titre).toBe(false);
      // Et le logo reste entièrement dans l'image.
      expect(plan.logo.px.x).toBeGreaterThanOrEqual(0);
      expect(plan.logo.px.x + plan.logo.px.largeur).toBeLessThanOrEqual(DIMENSIONS_EPINGLE_ARTICLE.largeur);
      expect(plan.logo.px.y + plan.logo.px.hauteur).toBeLessThanOrEqual(DIMENSIONS_EPINGLE_ARTICLE.hauteur);
    }
  });

  it("lignes, traits, pied et taille de l'exemple sont inchangés par l'ajout du logo", () => {
    const plan = planifierEpingleArticle(base);
    expect({
      taille: plan.taille,
      lignes: plan.lignes,
      traits: plan.traits,
      pied: plan.pied,
    }).toEqual(PLAN_SANS_LOGO_ATTENDU);
  });

  it("le logo est la donnée PNG intégrée de logo-axion, jamais un fichier externe", () => {
    expect(LOGO_AXION_EPINGLE.src.startsWith("data:image/png;base64,")).toBe(true);
    expect(LOGO_AXION_EPINGLE.largeur).toBe(420);
    expect(LOGO_AXION_EPINGLE.hauteur).toBe(177);
    // La hauteur du logo posé suit les proportions du logo source.
    expect(planifierEpingleArticle(base).logo.px.hauteur).toBe(Math.round((210 * LOGO_AXION_EPINGLE.hauteur) / LOGO_AXION_EPINGLE.largeur));
  });

  it("le rendu dessine le logo : une balise <img> avec sa source, l'alt « Axion-IA » et le rectangle du plan", () => {
    const plan = planifierEpingleArticle(base);
    const html = renderToStaticMarkup(createElement(EpingleArticle, base));
    // Sans le logo, le rendu n'a plus aucune balise <img> : ce test échoue.
    const balise = html.match(/<img\b[^>]*>/)?.[0];
    expect(balise, "aucune balise <img> dans le rendu").toBeDefined();
    const attribut = (nom: string): string | undefined => new RegExp(`\\s${nom}="([^"]*)"`).exec(balise ?? "")?.[1];
    expect(attribut("src")).toBe(LOGO_AXION_EPINGLE.src);
    expect(attribut("alt")).toBe("Axion-IA");
    const style = attribut("style") ?? "";
    const propriete = (nom: string): string | undefined => new RegExp(`(?:^|;)${nom}:([^;]+)`).exec(style)?.[1];
    expect(propriete("position")).toBe("absolute");
    expect(propriete("left")).toBe(`${plan.logo.px.x}px`);
    expect(propriete("top")).toBe(`${plan.logo.px.y}px`);
    expect(propriete("width")).toBe(`${plan.logo.px.largeur}px`);
    expect(propriete("height")).toBe(`${plan.logo.px.hauteur}px`);
  });
});
