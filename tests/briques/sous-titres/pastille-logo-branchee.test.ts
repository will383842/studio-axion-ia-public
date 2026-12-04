/**
 * C8-L12 pièce C : la pastille « logo + nom » remplace l'étiquette texte quand les DONNÉES portent le logo
 * (`logosOutils`). Porte fermée partout : sans le champ, le HTML et l'empreinte sont exactement ceux d'avant.
 * Rendu statique seulement, aucun réseau ; `remotion` est remplacé par un double minimal (même patron que
 * `apparition-mot-branche.test.ts`).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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

import { APPARITION_ACTIVE, etatMotApparition } from "@/briques/sous-titres/apparition";
import { bandeauAuTemps } from "@/briques/sous-titres/bandeau-nom";
import { donneesCalque } from "@/briques/sous-titres";
import { geometriePave } from "@/briques/sous-titres/pave";
import { ETIQUETTE } from "@/briques/sous-titres/noms-outils";
import { cssEtiquetteOutil, etiquetteAuTemps, opaciteBandeFond, paveAuTemps, sceneAuTemps, type DonneesCalque } from "@/briques/sous-titres/scene";
import { encadreVisible, imagePlanAuTemps, incrustationsAuTemps, type ProprietesTexteComposition } from "@/briques/composition/scene";
import type { SegmentRendu } from "@/briques/sous-titres/types-rendu";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { empreinteTexte } from "../../../studio-rendu/src/composition/texte-instants";

// Chemin calculé : tsc (projet racine, qui exclut studio-rendu) ne suit pas cet import (PIEGE-REMOTION-TSC.md).
const chemin = ["..", "..", "..", "studio-rendu", "compositions", "sous-titres", "CalqueSousTitres"].join("/");
const { CalqueSousTitres } = (await import(/* @vite-ignore */ chemin)) as { CalqueSousTitres: unknown };

const SEGMENTS: SegmentRendu[] = [
  { id: "a", debutSec: 0.5, finSec: 5, mots: [{ mot: "je", debutSec: 0.6, finSec: 1 }, { mot: "lance", debutSec: 1.1, finSec: 1.5 }, { mot: "Notion", debutSec: 1.6, finSec: 2 }] },
];
const BASE = donneesCalque({ segments: SEGMENTS, base: "karaoke", ratio: "9:16" });
const ETIQUETTE_NOTION = { id: "notion", texte: "NOTION", debutSec: 1, finSec: 2.2 };
const DESSIN: DessinLogo = { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M2 2H22V22H2Z" }]] };

const avecEtiquette = (logosOutils?: DonneesCalque["logosOutils"]): DonneesCalque => ({
  ...BASE,
  etiquettesOutils: [ETIQUETTE_NOTION],
  ...(logosOutils ? { logosOutils } : {}),
});

const html = (d: DonneesCalque, t: number) => renderToStaticMarkup(createElement(CalqueSousTitres as never, { donnees: d, instantSec: t }) as never);

type P = Pick<ProprietesTexteComposition, "sousTitres" | "encadre" | "incrustations" | "planScenes">;

/** Empreinte d'AVANT la pièce C (même expression, sans l'entrée « logo ») : sert de témoin figé. */
function ancienneEmpreinte(p: P, t: number): string {
  const el = p.sousTitres ? sceneAuTemps(p.sousTitres, t) : null;
  const segApp = APPARITION_ACTIVE && el && p.sousTitres ? p.sousTitres.segments.find((s) => s.id === el.cle) : undefined;
  const app: [number, number, number][] = [];
  if (segApp && el) {
    for (let i = 0; i < el.mots.length; i++) {
      const d = segApp.mots[i]?.debutSec;
      if (d === undefined || !Number.isFinite(d) || t < d) continue;
      const a = etatMotApparition(t, d);
      if (a.opacite < 1) app.push([i, +a.opacite.toFixed(4), +a.flouPx.toFixed(2)]);
    }
  }
  const sous = el
    ? [el.cle, el.taillePx, +el.yPx.toFixed(2), el.rotationDeg, +el.echelle.toFixed(4), +el.opacite.toFixed(4), +el.decalageYPx.toFixed(2), el.mots.map((m) => [m.texte, m.couleur, +m.opacite.toFixed(4), +m.souligne.toFixed(4), ...(m.echelle === undefined && m.monteePx === undefined ? [] : [+(m.echelle ?? 1).toFixed(4), +(m.monteePx ?? 0).toFixed(2)]), ...(m.plaque ? [1] : []), ...(m.etiquette ? [m.etiquette] : []), ...(p.sousTitres?.poidsVariable === true && m.graisse !== undefined ? [Math.round(m.graisse / 50) * 50] : [])])]
    : null;
  const inc = incrustationsAuTemps(p.incrustations, t).map((i) => p.incrustations.indexOf(i));
  const bandeau = p.sousTitres?.bandeauNom ? bandeauAuTemps(p.sousTitres.bandeauNom, t) : null;
  const etiquette = p.sousTitres?.etiquettesOutils ? etiquetteAuTemps(p.sousTitres, t) : null;
  const bande = p.sousTitres?.bandeFond ? +opaciteBandeFond(p.sousTitres, t).toFixed(3) : null;
  const pave = p.sousTitres?.paveAnime === true ? paveAuTemps(p.sousTitres, t) : null;
  const gp = pave ? geometriePave(pave.boite, pave.taillePx, t - pave.debutS) : null;
  const imagePlan = p.planScenes ? imagePlanAuTemps(p.planScenes, t) : undefined;
  return JSON.stringify([sous, encadreVisible(p.encadre, t), inc, ...(bandeau ? [[bandeau.visible, +bandeau.opacite.toFixed(4), +bandeau.decalageXPx.toFixed(2)]] : []), ...(etiquette ? [[etiquette.id, +etiquette.opacite.toFixed(4)]] : []), ...(bande === null ? [] : [["bande", bande]]), ...(gp && pave ? [["pave", +gp.echelle.toFixed(4), +gp.opacite.toFixed(4), pave.marque ?? null]] : []), ...(imagePlan === undefined ? [] : [["plan", imagePlan]]), ...(app.length ? [["apparition", app]] : [])]);
}

const sansImage = { encadre: undefined, incrustations: [] as never[] };

describe("(a) sans `logosOutils` : rien ne change", () => {
  const d = avecEtiquette();

  it("le HTML porte l'ancien bloc texte, pas de logo", () => {
    const h = html(d, 1.5);
    const e = etiquetteAuTemps(d, 1.5)!;
    const css = cssEtiquetteOutil(e, d, `"Axion Manrope ExtraBold"`);
    const ancienBloc = renderToStaticMarkup(createElement("div", { style: css.conteneur }, createElement("div", { style: css.texte }, e.texte)));
    expect(h).toContain(ancienBloc);
    expect(h).toContain(">NOTION<");
    expect(h).toContain(`background:${ETIQUETTE.fond}`);
    expect(h).not.toContain("<path");
  });

  it("l'empreinte est identique à celle d'avant, à chaque instant", () => {
    for (let i = 0; i <= 40; i++) {
      const t = i * 0.05;
      const p: P = { sousTitres: d, ...sansImage };
      expect(empreinteTexte(p, t)).toBe(ancienneEmpreinte(p, t));
      expect(empreinteTexte(p, t)).not.toContain('"logo"');
    }
  });
});

describe("(b) `logosOutils` présent : la pastille remplace le bloc texte", () => {
  const d = avecEtiquette({ notion: DESSIN });

  it("le rendu contient un <path> et le nom, et plus l'ancien bloc texte seul", () => {
    const h = html(d, 1.5);
    expect(h).toContain("<path");
    expect(h).toContain("Notion");
    expect(h).not.toContain(">NOTION<");
    expect(h).not.toContain(`background:${ETIQUETTE.fond}`);
  });
});

describe("(c) l'empreinte suit l'entrée de la pastille (280 ms)", () => {
  const d = avecEtiquette({ notion: DESSIN });
  const p: P = { sousTitres: d, ...sansImage };

  it("change pendant l'entrée et porte l'entrée « logo »", () => {
    const debut = ETIQUETTE_NOTION.debutSec;
    expect(empreinteTexte(p, debut + 0.01)).toContain('"logo"');
    expect(empreinteTexte(p, debut + 0.01)).not.toBe(empreinteTexte(p, debut + 0.2));
    // Une fois posée (après 280 ms), l'empreinte ne bouge plus.
    expect(empreinteTexte(p, debut + 0.3)).toBe(empreinteTexte(p, debut + 0.4));
    // Sans le champ : identique à avant, aucune entrée « logo ».
    const sans = avecEtiquette();
    expect(empreinteTexte({ sousTitres: sans, ...sansImage }, debut + 0.01)).not.toContain('"logo"');
  });
});

describe("(d) outil absent de la table : le bloc texte d'avant", () => {
  const d = avecEtiquette({ slack: DESSIN });

  it("seul le texte est dessiné, aucun logo", () => {
    const h = html(d, 1.5);
    expect(h).toContain(">NOTION<");
    expect(h).toContain(`background:${ETIQUETTE.fond}`);
    expect(h).not.toContain("<path");
  });
});
