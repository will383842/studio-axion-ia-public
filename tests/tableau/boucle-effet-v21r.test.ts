import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { decisionBoucleTableau, scenesBoucleDeTableau, styleBoucleTableau } from "@/moteurs/montage-tableau/boucle-effet";
import { COULEURS_REFERENCE, COULEURS_REFERENCE_3 } from "../../../src/briques/tableau-scene/reference/charte";

/** Le rendu statique des pages : `useCurrentFrame` est piloté par le test, `AbsoluteFill` devient un simple div. */
const rendu = vi.hoisted(() => ({ image: 0 }));
vi.mock("remotion", () => ({
  AbsoluteFill: (p: { children?: unknown; style?: unknown }) => createElement("div", { style: p.style }, p.children as never),
  useCurrentFrame: () => rendu.image,
}));

// Chemin calculé : tsc (projet racine, qui exclut studio-rendu) ne suit pas ces imports.
const chemin = (f: string) => ["..", "..", "..", "studio-rendu", "compositions", "tableau", "reference", f].join("/");
const { PageReference } = await import(/* @vite-ignore */ chemin("PageReference"));
const { PageReference3 } = await import(/* @vite-ignore */ chemin("PageReference3"));

const fiche = (habillage: string, styleTableau?: string) => ({ habillage, styleTableau }) as never;
const SCENES = [
  { debutMs: 0, finMs: 3000 },
  { debutMs: 3000, finMs: 6000 },
  { debutMs: 6000, finMs: 9000 },
];
const STYLES_LISTES: [string, string | undefined, string][] = [
  ["reference/1", undefined, "reference/1"],
  ["reference/2", undefined, "reference/2"],
  ["reference/3", undefined, "reference/3"],
  ["reference/3", "ardoise", "tableau/ardoise"],
];

describe("boucle du tableau (BOUCLE-TABLEAU-a)", () => {
  it("(a) jamais de visage : scènes « tableau », même fond, état d'entrée = style|page-vide", () => {
    for (const [h, st, style] of STYLES_LISTES) {
      expect(styleBoucleTableau(fiche(h, st))).toBe(style);
      const sc = scenesBoucleDeTableau(style, SCENES);
      expect(sc).toHaveLength(3);
      for (const s of sc) {
        expect(s.type).toBe("tableau");
        expect(s.fond).toBe(style);
        expect(s.etatEntree).toBe(`${style}|page-vide`);
      }
    }
  });
  it("(b) boucle possible : raccord première → dernière scène sur la page vide", () => {
    for (const [h, st, style] of STYLES_LISTES) {
      expect(decisionBoucleTableau({ fiche: fiche(h, st), scenes: SCENES, finAMontrer: false })).toEqual({
        boucle: true,
        raccord: { sceneInitiale: 0, sceneFinale: 2, etatFinal: `${style}|page-vide` },
      });
    }
  });
  it("(c) fin à montrer : refus prioritaire sur tout le reste", () => {
    for (const [h, st] of STYLES_LISTES) expect(decisionBoucleTableau({ fiche: fiche(h, st), scenes: SCENES, finAMontrer: true })).toEqual({ boucle: false, raison: "fin-a-montrer" });
    expect(decisionBoucleTableau({ fiche: fiche("blocs/2"), scenes: [], finAMontrer: true })).toEqual({ boucle: false, raison: "fin-a-montrer" });
  });
  it("(d) style non listé : blocs/2, charte-video/1, inconnu ; reference/3 à styleTableau invalide = reference/3", () => {
    for (const h of ["blocs/2", "charte-video/1", "inconnu"]) {
      expect(styleBoucleTableau(fiche(h))).toBeNull();
      expect(decisionBoucleTableau({ fiche: fiche(h), scenes: SCENES, finAMontrer: false })).toEqual({ boucle: false, raison: "style-non-liste" });
    }
    expect(styleBoucleTableau(fiche("reference/3", "n-importe-quoi"))).toBe("reference/3");
  });
  it("(e) règle commune : vide, 1 999 ms trop court, 2 000 ms boucle", () => {
    const f = fiche("reference/2");
    expect(decisionBoucleTableau({ fiche: f, scenes: [], finAMontrer: false })).toEqual({ boucle: false, raison: "vide" });
    expect(decisionBoucleTableau({ fiche: f, scenes: [{ debutMs: 0, finMs: 1999 }], finAMontrer: false })).toEqual({ boucle: false, raison: "trop-court" });
    expect(decisionBoucleTableau({ fiche: f, scenes: [{ debutMs: 0, finMs: 2000 }], finAMontrer: false })).toMatchObject({ boucle: true });
  });
  it("(f) déterminisme : même entrée, même décision, entrée non modifiée", () => {
    const e = { fiche: fiche("reference/3", "paperboard"), scenes: SCENES, finAMontrer: false };
    const copie = JSON.stringify(e);
    expect(decisionBoucleTableau(e)).toEqual(decisionBoucleTableau(e));
    expect(JSON.stringify(e)).toBe(copie);
  });
  it("(g) sans appelant : rien dans src/** ni studio-rendu/** ne cite la décision du tableau", () => {
    const lister = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        if (n === "node_modules" || n === "dist") return [];
        const c = join(d, n);
        return statSync(c).isDirectory() ? lister(c) : /\.(ts|tsx)$/.test(n) ? [c] : [];
      });
    const sources = [...lister("src"), ...lister("studio-rendu")].filter((f) => !f.replace(/\\/g, "/").endsWith("src/moteurs/montage-tableau/boucle-effet.ts"));
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.filter((f) => /montage-tableau\/boucle-effet|decisionBoucleTableau/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});

/** Les deux pages du style, leur fond de charte, et l'instant de fin de vidéo (le voile y est opaque). */
const FIN_VIDEO_MS = 10_000;
const FPS = 25;
const CADRE = { x: 0, y: 0, largeur: 1080, hauteur: 1920 };
const PAGE_VIDE = { page: 1, echelle: 1, elements: [], gestes: [] };
const PAGES = [
  { Composant: PageReference, style: "reference/1", fond: COULEURS_REFERENCE.fond },
  { Composant: PageReference3, style: "reference/3", fond: COULEURS_REFERENCE_3.fond },
] as const;

/** Propriétés d'une page vide à la fin de la vidéo ; `finEnBoucle` absent quand il n'est pas demandé. */
const proprietes = (style: string, finEnBoucle?: true) =>
  ({
    version: "tableau-scene/1",
    largeur: CADRE.largeur,
    hauteur: CADRE.hauteur,
    fps: FPS,
    stylo: "crayon/1",
    scene: { id: "s1", page: 1, debutMs: 0, finMs: FIN_VIDEO_MS, premiere: true },
    cadre: CADRE,
    zoneSure: CADRE,
    bandeSousTitres: CADRE,
    page: PAGE_VIDE,
    heures: [],
    dejaEcrits: [],
    pagePrecedente: null,
    importants: {},
    preuves: {},
    styleReference: {
      style,
      k: 1,
      signature: null,
      finVoixMs: FIN_VIDEO_MS - 400,
      finVideoMs: FIN_VIDEO_MS,
      derniere: true,
      heuresPage: {},
      scenesPage: [{ id: "s1", debutMs: 0, finMs: FIN_VIDEO_MS }],
      pageFinale: false,
      temps3: {},
      poses: [],
      parties: [],
      debutPageMs: 0,
      ...(finEnBoucle === undefined ? {} : { finEnBoucle }),
    },
  }) as never;

const rendre = (Composant: unknown, style: string, finEnBoucle?: true): string => {
  rendu.image = Math.round((FIN_VIDEO_MS / 1000) * FPS);
  return renderToStaticMarkup(createElement(Composant as never, { p: proprietes(style, finEnBoucle) }));
};

/** Couleur du voile de fin : le seul élément vide qui porte à la fois un fond et une opacité. */
const couleurDuVoile = (html: string): string => {
  const couleurs = [...html.matchAll(/<div style="([^"]*)"><\/div>/g)]
    .map((m) => m[1]!)
    .filter((style) => style.includes("background-color:") && style.includes("opacity:"))
    .map((style) => /background-color:([^;]+)/.exec(style)![1]!);
  expect(couleurs).toHaveLength(1);
  return couleurs[0]!;
};

describe("fin en boucle du tableau (BOUCLE-TABLEAU-b)", () => {
  it("le voile de fin prend le fond de la charte quand finEnBoucle est vrai, et #000000 sinon (les deux pages)", () => {
    for (const { Composant, style, fond } of PAGES) {
      expect(couleurDuVoile(rendre(Composant, style, true))).toBe(fond);
      expect(couleurDuVoile(rendre(Composant, style))).toBe("#000000");
    }
  });
});
