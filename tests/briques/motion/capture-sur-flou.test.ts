/**
 * FICHE 18 (effets V4) — capture d'écran (ou fiche d'avis) sur fond flou.
 *
 * Tests purs : ratios de capture 16:9, 9:16 et 1:1 dans les deux formats de vidéo (1080×1920 et 1920×1080),
 * plafonds de largeur, seconde forme d'ombre, entrée de 0,92 à 1 en 8 images, fond borné, déterminisme. Le
 * composant est monté à part (remotion simulé, chemin CALCULÉ : PIEGE-REMOTION-TSC.md) pour vérifier la capture
 * absente et la délégation à `CarteAvisClient`.
 */
import { createElement, type CSSProperties, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ASSOMBRISSEMENT_MAX,
  CAPTURE_FOND_FLOU_ACTIF,
  DECALAGE_OMBRE,
  DUREE_ENTREE_SEC,
  ECHELLE_DEPART,
  FLOU_MAX_PX,
  IMAGES_ENTREE,
  PART_LARGEUR_PAYSAGE,
  PART_LARGEUR_PORTRAIT,
  captureSurFlou,
  type RatioCapture,
} from "../../../src/briques/motion/ecrans-couverture/capture-sur-flou";
import { FOND_FLOU_DEFAUT } from "../../../src/briques/motion/habillage-commun/fond-flou-carte";
import { FPS_MOTION } from "../../../src/briques/motion/jetons";

const VIDEOS: readonly [number, number][] = [
  [1080, 1920],
  [1920, 1080],
];
const CAPTURES: readonly RatioCapture[] = ["16:9", "9:16", "1:1"];
const RATIOS: Readonly<Record<RatioCapture, number>> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

const SRC = "src/briques/motion/ecrans-couverture/capture-sur-flou.ts";
const COMPOSANT = "studio-rendu/compositions/commune/ecrans-couverture/CaptureSurFlou.tsx";

type OptionsFond = { flouPx?: number; assombrissement?: number };

const appel = (largeur: number, hauteur: number, ratioCapture: RatioCapture, t = 0, debut = 0, extra: OptionsFond = {}) =>
  captureSurFlou({ largeur, hauteur, ratioCapture, t, debut, ...extra });

/* ---------------------------------------------------------------------------------------------------------- */
/* Interrupteur et constantes                                                                                  */
/* ---------------------------------------------------------------------------------------------------------- */

describe("interrupteur et constantes", () => {
  it("l'effet est ÉTEINT par défaut", () => {
    expect(CAPTURE_FOND_FLOU_ACTIF).toBe(false);
  });

  it("l'entrée dure exactement 8 images à la cadence du studio et part de 0,92", () => {
    expect(IMAGES_ENTREE).toBe(8);
    expect(FPS_MOTION).toBe(25);
    expect(DUREE_ENTREE_SEC).toBe(8 / 25);
    expect(ECHELLE_DEPART).toBe(0.92);
  });

  it("les plafonds du fond reprennent `FOND_FLOU_DEFAUT` (12 px, 0,35)", () => {
    expect(FLOU_MAX_PX).toBe(12);
    expect(FOND_FLOU_DEFAUT.flouPx).toBeLessThanOrEqual(FLOU_MAX_PX);
    const g = appel(1920, 1080, "16:9");
    expect(g.fond).toEqual({ flouPx: FOND_FLOU_DEFAUT.flouPx, assombrissement: FOND_FLOU_DEFAUT.assombrir });
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Géométrie : les trois ratios de capture dans les deux formats de vidéo                                      */
/* ---------------------------------------------------------------------------------------------------------- */

describe("carte : ratios de capture dans les deux formats de vidéo", () => {
  for (const [L, H] of VIDEOS) {
    const part = L > H ? PART_LARGEUR_PAYSAGE : PART_LARGEUR_PORTRAIT;
    it(`${L}×${H} (plafond ${part * 100} % de la largeur)`, () => {
      for (const ratio of CAPTURES) {
        const g = appel(L, H, ratio);
        // La carte garde le ratio de la capture.
        expect(g.carte.w / g.carte.h).toBeCloseTo(RATIOS[ratio], 9);
        // Jamais plus de 80 % (paysage) ni 90 % (portrait) de la largeur, ni du même plafond en hauteur.
        expect(g.carte.w).toBeLessThanOrEqual(L * part + 1e-9);
        expect(g.carte.h).toBeLessThanOrEqual(H * part + 1e-9);
        // Centrée dans le cadre, entièrement dedans.
        expect(g.carte.x * 2 + g.carte.w).toBeCloseTo(L, 9);
        expect(g.carte.y * 2 + g.carte.h).toBeCloseTo(H, 9);
        expect(g.carte.x).toBeGreaterThanOrEqual(-1e-9);
        expect(g.carte.y).toBeGreaterThanOrEqual(-1e-9);
        expect(g.carte.x + g.carte.w).toBeLessThanOrEqual(L + 1e-9);
        expect(g.carte.y + g.carte.h).toBeLessThanOrEqual(H + 1e-9);
      }
    });
  }

  it("atteint le plafond quand le ratio de la capture est celui de la vidéo", () => {
    expect(appel(1920, 1080, "16:9").carte.w).toBeCloseTo(1920 * 0.8, 9);
    expect(appel(1080, 1920, "9:16").carte.w).toBeCloseTo(1080 * 0.9, 9);
  });

  it("1:1 reste carré et dans le cadre, en portrait comme en paysage", () => {
    for (const [L, H] of VIDEOS) {
      const g = appel(L, H, "1:1");
      expect(g.carte.w).toBeCloseTo(g.carte.h, 9);
      expect(g.carte.w).toBeLessThanOrEqual(Math.min(L * (L > H ? 0.8 : 0.9), H * (L > H ? 0.8 : 0.9)) + 1e-9);
    }
  });

  it("vidéo carrée 1080×1080 : plafond portrait de 90 %, carte dans le cadre", () => {
    const L = 1080;
    const H = 1080;
    for (const ratio of CAPTURES) {
      const g = appel(L, H, ratio);
      expect(g.carte.w).toBeLessThanOrEqual(L * PART_LARGEUR_PORTRAIT + 1e-9);
      expect(g.carte.h).toBeLessThanOrEqual(H * PART_LARGEUR_PORTRAIT + 1e-9);
      expect(g.carte.x).toBeGreaterThanOrEqual(0);
      expect(g.carte.y).toBeGreaterThanOrEqual(0);
      expect(g.carte.x + g.carte.w).toBeLessThanOrEqual(L + 1e-9);
      expect(g.carte.y + g.carte.h).toBeLessThanOrEqual(H + 1e-9);
    }
    expect(appel(L, H, "1:1").carte.w).toBeCloseTo(1080 * PART_LARGEUR_PORTRAIT, 9);
  });

  it("cadre presque carré : l'orientation se décide à la comparaison stricte", () => {
    // Portrait (H > L) : plafond 90 % ; paysage (L > H) : plafond 80 %.
    expect(appel(1080, 1081, "1:1").carte.w).toBeCloseTo(1080 * PART_LARGEUR_PORTRAIT, 9);
    expect(appel(1081, 1080, "1:1").carte.w).toBeCloseTo(1080 * PART_LARGEUR_PAYSAGE, 9);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Ombre : seconde forme, décalée, sans filtre                                                                */
/* ---------------------------------------------------------------------------------------------------------- */

describe("ombre", () => {
  it("est un rectangle de la taille de la carte, décalé vers le bas et la droite", () => {
    for (const [L, H] of VIDEOS) {
      for (const ratio of CAPTURES) {
        const g = appel(L, H, ratio);
        expect(g.ombre.w).toBe(g.carte.w);
        expect(g.ombre.h).toBe(g.carte.h);
        expect(g.ombre.x - g.carte.x).toBeCloseTo(L * DECALAGE_OMBRE, 9);
        expect(g.ombre.y - g.carte.y).toBeCloseTo(H * DECALAGE_OMBRE, 9);
        // Elle reste elle aussi dans le cadre.
        expect(g.ombre.x).toBeGreaterThanOrEqual(0);
        expect(g.ombre.y).toBeGreaterThanOrEqual(0);
        expect(g.ombre.x + g.ombre.w).toBeLessThanOrEqual(L + 1e-9);
        expect(g.ombre.y + g.ombre.h).toBeLessThanOrEqual(H + 1e-9);
      }
    }
  });

  it("le décalage est non nul et vaut une valeur indépendante du code (23,04 px / 12,96 px en 1920×1080)", () => {
    const g = appel(1920, 1080, "16:9");
    expect(DECALAGE_OMBRE).toBeGreaterThan(0);
    expect(g.ombre.x - g.carte.x).toBeCloseTo(23.04, 9);
    expect(g.ombre.y - g.carte.y).toBeCloseTo(12.96, 9);
    // Refuse une ombre exactement derrière la carte (donc invisible).
    expect(g.ombre.x).not.toBe(g.carte.x);
    expect(g.ombre.y).not.toBe(g.carte.y);
    const portrait = appel(1080, 1920, "9:16");
    expect(portrait.ombre.x - portrait.carte.x).toBeCloseTo(12.96, 9);
    expect(portrait.ombre.y - portrait.carte.y).toBeCloseTo(23.04, 9);
  });

  it("le composant n'utilise aucun filtre d'ombre", () => {
    const texte = readFileSync(COMPOSANT, "utf8");
    expect(texte).not.toMatch(/boxShadow|box-shadow/);
    expect(texte).not.toMatch(/drop-shadow/);
    expect(texte).not.toMatch(/filter\s*:\s*["'`][^"'`]*shadow/);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Entrée : 0,92 → 1 en 8 images, puis stable                                                                  */
/* ---------------------------------------------------------------------------------------------------------- */

describe("entrée", () => {
  it("0,92 au début, 1 au bout de 8 images, puis stable", () => {
    const L = 1920;
    const H = 1080;
    const debut = 5;
    expect(appel(L, H, "16:9", debut, debut).echelle).toBeCloseTo(ECHELLE_DEPART, 12);
    expect(appel(L, H, "16:9", debut - 3, debut).echelle).toBeCloseTo(ECHELLE_DEPART, 12);
    expect(appel(L, H, "16:9", debut + DUREE_ENTREE_SEC, debut).echelle).toBeCloseTo(1, 12);
    expect(appel(L, H, "16:9", debut + 2, debut).echelle).toBeCloseTo(1, 12);
    expect(appel(L, H, "16:9", debut + 90, debut).echelle).toBeCloseTo(1, 12);
  });

  it("avance d'un huitième de l'écart à chaque image (0,93, 0,96, 0,99)", () => {
    const debut = 1;
    for (const [i, attendu] of [[1, 0.93], [4, 0.96], [7, 0.99]] as const) {
      expect(appel(1920, 1080, "16:9", debut + i / FPS_MOTION, debut).echelle).toBeCloseTo(attendu, 12);
    }
  });

  it("croît à chaque image pendant les 8 images, jamais au-delà de 1", () => {
    let prec = ECHELLE_DEPART - 1e-12;
    for (let i = 0; i <= IMAGES_ENTREE; i++) {
      const g = appel(1080, 1920, "9:16", i / FPS_MOTION, 0);
      expect(g.echelle).toBeGreaterThanOrEqual(prec);
      expect(g.echelle).toBeGreaterThanOrEqual(ECHELLE_DEPART - 1e-12);
      expect(g.echelle).toBeLessThanOrEqual(1 + 1e-12);
      prec = g.echelle;
    }
    expect(prec).toBeCloseTo(1, 12);
  });

  it("l'échelle ne dépend ni de la toile ni du ratio de capture", () => {
    for (const [L, H] of VIDEOS) {
      for (const ratio of CAPTURES) {
        expect(appel(L, H, ratio, 2.5, 2).echelle).toBeCloseTo(appel(1920, 1080, "16:9", 2.5, 2).echelle, 12);
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Fond borné                                                                                                  */
/* ---------------------------------------------------------------------------------------------------------- */

describe("fond", () => {
  it("flou ≤ 12 px et assombrissement ≤ 0,6, même avec des valeurs aberrantes", () => {
    const defaut = appel(1920, 1080, "16:9").fond;
    for (const flou of [0, 3, 12, 13, 999, -5]) {
      const g = appel(1920, 1080, "16:9", 0, 0, { flouPx: flou }).fond;
      expect(g.flouPx).toBeGreaterThanOrEqual(0);
      expect(g.flouPx).toBeLessThanOrEqual(FLOU_MAX_PX);
    }
    for (const a of [0, 0.2, 0.6, 2, -1]) {
      const g = appel(1920, 1080, "16:9", 0, 0, { assombrissement: a }).fond;
      expect(g.assombrissement).toBeGreaterThanOrEqual(0);
      expect(g.assombrissement).toBeLessThanOrEqual(ASSOMBRISSEMENT_MAX);
    }
    expect(appel(1920, 1080, "16:9", 0, 0, { flouPx: 999 }).fond.flouPx).toBe(12);
    expect(appel(1920, 1080, "16:9", 0, 0, { flouPx: -5 }).fond.flouPx).toBe(0);
    expect(appel(1920, 1080, "16:9", 0, 0, { flouPx: Number.NaN }).fond).toEqual(defaut);
    expect(appel(1920, 1080, "16:9", 0, 0, { assombrissement: 9 }).fond.assombrissement).toBe(ASSOMBRISSEMENT_MAX);
  });

  it("une valeur demandée à 0 reste 0 (pas de repli sur le défaut)", () => {
    const defaut = appel(1920, 1080, "16:9").fond;
    expect(appel(1920, 1080, "16:9", 0, 0, { flouPx: 0 }).fond.flouPx).toBe(0);
    expect(appel(1920, 1080, "16:9", 0, 0, { assombrissement: 0 }).fond.assombrissement).toBe(0);
    // Seule l'absence (undefined) prend le défaut.
    expect(appel(1920, 1080, "16:9", 0, 0, {}).fond).toEqual(defaut);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Entrées robustes, durées courtes et longues, déterminisme                                                   */
/* ---------------------------------------------------------------------------------------------------------- */

describe("robustesse et déterminisme", () => {
  it("dimensions absentes ou non finies : aucun NaN ne fuit", () => {
    for (const [L, H] of [
      [0, 0],
      [-10, -20],
      [Number.NaN, 1920],
      [1920, Number.POSITIVE_INFINITY],
    ]) {
      const g = appel(L, H, "16:9");
      for (const v of [g.carte.x, g.carte.y, g.carte.w, g.carte.h, g.ombre.x, g.ombre.y, g.ombre.w, g.ombre.h, g.echelle, g.fond.flouPx, g.fond.assombrissement]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }
  });

  it("ratio de capture inconnu à l'exécution : repli sur 16:9", () => {
    const inconnu = appel(1920, 1080, "4:3" as unknown as RatioCapture);
    expect(inconnu.carte).toEqual(appel(1920, 1080, "16:9").carte);
  });

  it("clé héritée à l'exécution (toString, __proto__, constructor) : repli 16:9, aucune NaN", () => {
    const reference = appel(1920, 1080, "16:9");
    for (const cle of ["toString", "__proto__", "constructor", "hasOwnProperty"]) {
      const g = appel(1920, 1080, cle as unknown as RatioCapture);
      expect(g.carte).toEqual(reference.carte);
      expect(g.ombre).toEqual(reference.ombre);
      for (const v of [g.carte.x, g.carte.y, g.carte.w, g.carte.h, g.ombre.x, g.ombre.y, g.ombre.w, g.ombre.h, g.echelle, g.fond.flouPx, g.fond.assombrissement]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }
  });

  it("durée courte (0,1 s), 2 s et longue (90 s) : même géométrie", () => {
    for (const [L, H] of VIDEOS) {
      const reference = appel(L, H, "16:9", 0);
      for (const t of [0.1, 2, 90]) {
        const g = appel(L, H, "16:9", t);
        expect(g.carte).toEqual(reference.carte);
        expect(g.ombre).toEqual(reference.ombre);
        expect(g.fond).toEqual(reference.fond);
      }
    }
  });

  it("mêmes entrées, même sortie", () => {
    expect(JSON.stringify(appel(1080, 1920, "9:16", 1.3, 0.5))).toBe(JSON.stringify(appel(1080, 1920, "9:16", 1.3, 0.5)));
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Composant : remotion simulé, chargé par un chemin CALCULÉ                                                   */
/* ---------------------------------------------------------------------------------------------------------- */

let etat = { image: 0, fps: 25, width: 1920, height: 1080 };
vi.mock("remotion", async () => {
  const react = await import("react");
  return {
    useCurrentFrame: () => etat.image,
    useVideoConfig: () => ({ fps: etat.fps, width: etat.width, height: etat.height, durationInFrames: 250 }),
    AbsoluteFill: (p: { children?: ReactNode; style?: CSSProperties }) => react.createElement("div", { style: p.style }, p.children ?? null),
    Img: (p: { src?: string; style?: CSSProperties }) => react.createElement("img", { src: p.src, style: p.style }),
  };
});

type PropsComposant = {
  src?: string;
  ratioCapture?: RatioCapture;
  avis?: Record<string, unknown> | null;
  debutImage?: number;
  fond?: "ivoire" | "noir";
};
type Composant = (p: PropsComposant) => ReactNode;
let CaptureSurFlou: Composant;

beforeAll(async () => {
  const chemin = ["..", "..", "..", "studio-rendu", "compositions", "commune", "ecrans-couverture", "CaptureSurFlou"].join("/");
  CaptureSurFlou = ((await import(/* @vite-ignore */ chemin)) as { CaptureSurFlou: Composant }).CaptureSurFlou;
});
beforeEach(() => {
  etat = { image: 0, fps: 25, width: 1920, height: 1080 };
});

const rendre = (props: PropsComposant) => renderToStaticMarkup(createElement(CaptureSurFlou, props));

/** Style d'une balise div repérée par un attribut data-* : « left:12px;top:3px;… » → dictionnaire. */
const styleDe = (html: string, marque: string): Record<string, string> => {
  const m = html.match(new RegExp(`<div ${marque}="[^"]*" style="([^"]*)"`));
  if (!m) throw new Error(`balise ${marque} absente du rendu`);
  const style: Record<string, string> = {};
  for (const declaration of m[1].split(";")) {
    const i = declaration.indexOf(":");
    if (i > 0) style[declaration.slice(0, i).trim()] = declaration.slice(i + 1).trim();
  }
  return style;
};
const nombrePx = (valeur: string | undefined): number => {
  const n = Number.parseFloat(valeur ?? "NaN");
  if (!Number.isFinite(n)) throw new Error(`valeur px illisible : ${valeur}`);
  return n;
};
const echelleRendue = (html: string): number => {
  const m = styleDe(html, "data-carte").transform?.match(/scale\(([^)]+)\)/);
  if (!m) throw new Error("aucune échelle dans le rendu");
  return Number.parseFloat(m[1]);
};

describe("composant CaptureSurFlou", () => {
  it("capture absente (et sans avis) : rien n'est dessiné", () => {
    expect(rendre({})).toBe("");
    expect(rendre({ src: "" })).toBe("");
    expect(rendre({ src: "   " })).toBe("");
    expect(rendre({ src: undefined, avis: null })).toBe("");
  });

  it("affiche exactement deux copies de la capture, aucune adresse ni texte inventés", () => {
    const html = rendre({ src: "captures/tableau.png", ratioCapture: "16:9" });
    // Deux copies : le fond flou et la carte nette (aucune adresse inventée, seulement celle de l'appelant).
    const images = html.match(/<img\b[^>]*>/g) ?? [];
    expect(images).toHaveLength(2);
    for (const img of images) expect(img).toContain('src="captures/tableau.png"');
    expect(html.match(/src="/g) ?? []).toHaveLength(2);
    expect(html).toContain("rgba(0, 0, 0, 0.35)");
    expect(html).not.toContain("http");
    expect(html).not.toContain("box-shadow");
    // Aucun libellé de remplacement : la capture seule ne rend aucun nœud texte.
    expect(html.replace(/<[^>]*>/g, "").trim()).toBe("");
  });

  it("le flou est sur la copie de fond, jamais sur la carte nette", () => {
    const html = rendre({ src: "captures/tableau.png" });
    const [fond, carte] = html.match(/<img\b[^>]*>/g) ?? [];
    expect(fond).toContain("blur(12px)");
    expect(fond).toContain("scale(1.06)");
    expect(carte).not.toContain("blur");
    expect(carte).not.toContain("scale(");
    expect(html.match(/blur\(/g) ?? []).toHaveLength(1);
  });

  it("géométrie rendue de la carte : left/top/width/height suivent captureSurFlou", () => {
    for (const [L, H] of VIDEOS) {
      etat = { image: 0, fps: 25, width: L, height: H };
      for (const ratio of ["16:9", "9:16"] as const) {
        const g = appel(L, H, ratio);
        const s = styleDe(rendre({ src: "captures/tableau.png", ratioCapture: ratio }), "data-carte");
        expect(nombrePx(s.left)).toBeCloseTo(g.carte.x, 6);
        expect(nombrePx(s.top)).toBeCloseTo(g.carte.y, 6);
        expect(nombrePx(s.width)).toBeCloseTo(g.carte.w, 6);
        expect(nombrePx(s.height)).toBeCloseTo(g.carte.h, 6);
      }
    }
  });

  it("rend l'ombre en seconde forme décalée, de la taille de la carte, sans filtre", () => {
    const g = appel(1920, 1080, "16:9");
    const s = styleDe(rendre({ src: "captures/tableau.png" }), "data-ombre");
    expect(nombrePx(s.left)).toBeCloseTo(23.04, 6);
    expect(nombrePx(s.top)).toBeCloseTo(12.96, 6);
    expect(nombrePx(s.left)).toBeGreaterThan(0);
    expect(nombrePx(s.top)).toBeGreaterThan(0);
    expect(nombrePx(s.width)).toBeCloseTo(g.carte.w, 6);
    expect(nombrePx(s.height)).toBeCloseTo(g.carte.h, 6);
    expect(s.filter).toBeUndefined();
    expect(s.boxShadow).toBeUndefined();
    expect(s["box-shadow"]).toBeUndefined();
  });

  it("cadence absente (0 ou NaN) et debutImage non fini : rendu fini, replis 25 i/s et 0", () => {
    for (const fps of [0, Number.NaN]) {
      etat = { image: 4, fps, width: 1920, height: 1080 };
      const html = rendre({ src: "captures/tableau.png", debutImage: 4 });
      expect(html).not.toContain("NaN");
      expect(echelleRendue(html)).toBeCloseTo(ECHELLE_DEPART, 12);
    }
    etat = { image: 4, fps: 25, width: 1920, height: 1080 };
    const html = rendre({ src: "captures/tableau.png", debutImage: Number.NaN });
    expect(html).not.toContain("NaN");
    // Repris à 0 : 4 images sur les 8 de l'entrée → 0,96.
    expect(echelleRendue(html)).toBeCloseTo(0.96, 12);
  });

  it("applique l'entrée de 0,92 à 1 en 8 images", () => {
    expect(rendre({ src: "captures/tableau.png" })).toContain("scale(0.92)");
    etat.image = 4;
    const milieu = rendre({ src: "captures/tableau.png" });
    expect(milieu).toContain("scale(");
    expect(milieu).not.toContain("scale(0.92)");
    etat.image = IMAGES_ENTREE;
    expect(rendre({ src: "captures/tableau.png" })).toContain("scale(1)");
  });

  it("reste identique à toile égale (déterminisme)", () => {
    const a = rendre({ src: "captures/tableau.png", ratioCapture: "9:16" });
    expect(rendre({ src: "captures/tableau.png", ratioCapture: "9:16" })).toBe(a);
  });

  it("fiche d'avis : délégation pure, aucun texte inventé", () => {
    const avis = { auteur: "Camille", note: 5, texte: "Accompagnement clair et rapide", date: "2026-11-01" };
    const html = rendre({ avis });
    expect(html).toContain("data-avis-client");
    expect(html).toContain("Accompagnement clair et rapide");
    expect(html).toContain("Camille");
    // Pas de capture : aucun <img> n'est produit.
    expect(html).not.toContain("<img");
  });

  it("un avis s'affiche même en 1080×1920 et l'échelle d'entrée s'applique", () => {
    etat = { image: 0, fps: 25, width: 1080, height: 1920 };
    const html = rendre({ avis: { auteur: "Noa", note: 4, texte: "Très bon suivi", date: "2026-11-02" } });
    expect(html).toContain("Très bon suivi");
    expect(html).toContain("scale(0.92)");
  });

  it("l'avis reçoit le ratio de la VIDÉO : boîte data-avis-client en 16:9, 9:16 et 1:1", () => {
    // Valeurs attendues de `geometrieAvis` (boîte centrée du cadre de chaque ratio), recopiées à la main
    // pour rester indépendantes du composant.
    const attendus = [
      { L: 1920, H: 1080, x: 384, y: 205, largeur: 1152, hauteur: 670 },
      { L: 1080, H: 1920, x: 87, y: 576, largeur: 907, hauteur: 768 },
      { L: 1080, H: 1080, x: 108, y: 205, largeur: 864, hauteur: 670 },
    ] as const;
    const avis = { auteur: "Camille", note: 5, texte: "Accompagnement clair et rapide", date: "2026-11-01" };
    for (const attendu of attendus) {
      etat = { image: 0, fps: 25, width: attendu.L, height: attendu.H };
      const s = styleDe(rendre({ avis }), "data-avis-client");
      expect(nombrePx(s.left)).toBe(attendu.x);
      expect(nombrePx(s.top)).toBe(attendu.y);
      expect(nombrePx(s.width)).toBe(attendu.largeur);
      expect(nombrePx(s.height)).toBe(attendu.hauteur);
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Gardes statiques                                                                                            */
/* ---------------------------------------------------------------------------------------------------------- */

describe("gardes statiques", () => {
  it("la brique est pure : ni React, ni horloge, ni hasard, ni réseau, imports relatifs", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).not.toMatch(/from\s+["']react["']/);
    expect(src).not.toMatch(/Math\s*\.\s*random/);
    expect(src).not.toMatch(/\bDate\b/);
    expect(src).not.toMatch(/\bperformance\s*\./);
    expect(src).not.toMatch(/\b(setTimeout|setInterval|requestAnimationFrame)\b/);
    expect(src).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/);
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const chemin of imports) expect(chemin.startsWith(".")).toBe(true);
    expect(src).not.toMatch(/from\s+["'](?:@|src\/)/);
    expect(src).not.toMatch(/\brequire\s*\(/);
  });

  it("le composant reste non branché et n'importe ni alias ni adresse", () => {
    const comp = readFileSync(COMPOSANT, "utf8");
    expect(comp).toMatch(/useCurrentFrame\s*\(/);
    expect(comp).toMatch(/useVideoConfig\s*\(/);
    expect(comp).toMatch(/from\s+["']remotion["']/);
    expect(comp).toMatch(/from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/briques\//);
    expect(comp).toMatch(/from\s+["']\.\.\/\.\.\/avis-client\/CarteAvisClient["']/);
    expect(comp).not.toMatch(/from\s+["']@\//);
    expect(comp).not.toMatch(/from\s+["']src\//);
    expect(comp).not.toMatch(/https?:\/\/|www\./);
    expect(readFileSync(SRC, "utf8")).toContain("CAPTURE_FOND_FLOU_ACTIF = false");
  });
});
