/**
 * C11-T4-b1 · apparition au mot branchée dans `CalqueSousTitres` : chaque mot suit l'état rendu par
 * `etatMotApparition(t, debutDuMot)` — invisible avant d'être dit, flou → net en 0,2 s, puis stable. Le début du mot est
 * lu dans le segment dessiné (`el.cle`), à l'indice du mot ; un mot sans instant de début garde son style. Le rendu est lu
 * par `instantSec` (image figée à 0), jamais par l'horloge de Remotion. Rendu statique seulement, aucun réseau.
 * `remotion` n'est pas installé à la racine : le test le remplace par un double minimal (même patron que les autres tests
 * de rendu, mais sans dépendre de `studio-rendu/node_modules`).
 */
import { describe, expect, it, vi } from "vitest";
import type { SegmentRendu } from "@/briques/sous-titres/types-rendu";
import { donneesCalque } from "@/briques/sous-titres";
import { APPARITION } from "@/briques/sous-titres/apparition";
import { FLOU_MAX_PX } from "@/briques/motion/texte-effets/effets";

const noop = () => null;
vi.mock("remotion", () => ({
  AbsoluteFill: (p: { children?: unknown }) => p.children ?? null,
  Sequence: (p: { children?: unknown }) => p.children ?? null,
  Audio: noop,
  Img: noop,
  Freeze: (p: { children?: unknown }) => p.children ?? null,
  OffthreadVideo: noop,
  Composition: noop,
  useCurrentFrame: () => 0,
  useVideoConfig: () => ({ fps: 25, width: 1080, height: 1920, durationInFrames: 250, id: "essai", defaultProps: {}, props: {}, defaultCodec: null }),
  cancelRender: noop,
  continueRender: noop,
  delayRender: () => 0,
  interpolate: () => 0,
  spring: () => 0,
  staticFile: (s: string) => s,
}));

// Le branchement reste éprouvé effet allumé, même si l'interrupteur livré est éteint.
vi.mock("../../../src/briques/sous-titres/apparition", async () => {
  const vrai = await vi.importActual<typeof import("@/briques/sous-titres/apparition")>("@/briques/sous-titres/apparition");
  return { ...vrai, APPARITION_ACTIVE: true };
});

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
// Chemin calculé : tsc (projet racine, qui exclut studio-rendu) ne suit pas cet import (PIEGE-REMOTION-TSC.md).
const chemin = ["..", "..", "..", "studio-rendu", "compositions", "sous-titres", "CalqueSousTitres"].join("/");
const { CalqueSousTitres } = (await import(/* @vite-ignore */ chemin)) as { CalqueSousTitres: unknown };

// « Un » dit à 0,5 s, « contrat » à 1 s, « illégal » à 1,5 s.
const SEGMENTS: SegmentRendu[] = [
  {
    id: "a",
    debutSec: 0.5,
    finSec: 3,
    mots: [
      { mot: "Un", debutSec: 0.5, finSec: 1 },
      { mot: "contrat", debutSec: 1, finSec: 1.5 },
      { mot: "illégal", debutSec: 1.5, finSec: 3 },
    ],
  },
];
const BASE = donneesCalque({ segments: SEGMENTS, base: "karaoke", ratio: "9:16" });
const html = (d: typeof BASE, t: number) => renderToStaticMarkup(createElement(CalqueSousTitres as never, { donnees: d, instantSec: t }) as never);
const styleDuMot = (h: string, mot: string) => h.match(new RegExp(`<span style="([^"]*)">${mot}</span>`))?.[1] ?? null;
const opacite = (style: string) => Number(/opacity:([\d.]+)/.exec(style)?.[1]);
const flou = (style: string) => {
  const m = /filter:blur\(([\d.]+)px\)/.exec(style);
  return m ? Number(m[1]) : 0;
};

describe("C11-T4-b1 · apparition au mot, lue sur `instantSec`", () => {
  it("mot pas encore dit : opacité 0 et flou maximal ; mot déjà dit : net", () => {
    const h = html(BASE, 0.9);
    const dit = styleDuMot(h, "Un")!;
    expect(dit).not.toBeNull();
    expect(opacite(dit)).toBe(1);
    expect(flou(dit)).toBe(0);
    for (const mot of ["contrat", "illégal"]) {
      const style = styleDuMot(h, mot)!;
      expect(style).not.toBeNull();
      expect(opacite(style)).toBe(0);
      expect(flou(style)).toBe(FLOU_MAX_PX);
    }
  });

  it("pendant l'entrée : opacité 0 → 1 et flou maximal → 0 en 0,2 s", () => {
    // « contrat » commence à 1 s : à mi-entrée (1,1 s), opacité 0,5 et flou 3 px.
    const milieu = styleDuMot(html(BASE, 1 + APPARITION.dureeS / 2), "contrat")!;
    expect(opacite(milieu)).toBeCloseTo(0.5, 6);
    expect(flou(milieu)).toBeCloseTo(FLOU_MAX_PX / 2, 6);
    // Le rendu suit l'instant reçu : juste après le début, plus flou et plus transparent qu'à mi-entrée.
    const debut = styleDuMot(html(BASE, 1.02), "contrat")!;
    expect(opacite(debut)).toBeLessThan(opacite(milieu));
    expect(flou(debut)).toBeGreaterThan(flou(milieu));
  });

  it("après l'entrée : le mot est net et opaque", () => {
    const style = styleDuMot(html(BASE, 1 + APPARITION.dureeS + 1e-6), "contrat")!;
    expect(opacite(style)).toBe(1);
    expect(flou(style)).toBe(0);
  });

  it("mot sans instant de début dans les données : style inchangé (net, sans flou)", () => {
    const sansDebut = [{ ...SEGMENTS[0], mots: [{ mot: "contrat", finSec: 2 } as never] }] as SegmentRendu[];
    const d = donneesCalque({ segments: sansDebut, base: "karaoke", ratio: "9:16" });
    const style = styleDuMot(html(d, 0.9), "contrat")!;
    expect(style).not.toBeNull();
    expect(opacite(style)).toBe(1);
    expect(flou(style)).toBe(0);
  });

  it("éteint (APPARITION_ACTIVE faux) : aucun flou ni opacité d'apparition, rendu d'avant", async () => {
    vi.doMock("../../../src/briques/sous-titres/apparition", async () => {
      const vrai = await vi.importActual<typeof import("@/briques/sous-titres/apparition")>("@/briques/sous-titres/apparition");
      return { ...vrai, APPARITION_ACTIVE: false };
    });
    vi.resetModules();
    try {
      const { CalqueSousTitres: Eteint } = await import(/* @vite-ignore */ chemin);
      const h = renderToStaticMarkup(createElement(Eteint as never, { donnees: BASE, instantSec: 0.9 }) as never);
      const style = styleDuMot(h, "contrat")!;
      expect(flou(style)).toBe(0);
      expect(opacite(style)).toBe(1);
    } finally {
      vi.doUnmock("../../../src/briques/sous-titres/apparition");
      vi.resetModules();
    }
  });
});
