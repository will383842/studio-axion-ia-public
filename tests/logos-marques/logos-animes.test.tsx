/**
 * LOGOS-ANIMATIONS-v1 — composition `LogosAnimes` : tracés SVG, teinte et robustesse.
 * Rendu statique seulement (aucun navigateur, aucun réseau).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { dureeTotaleSec, valeurPreset } from "../../src/briques/motion/logos-marques/animations";
import { LogosAnimes } from "../../src/briques/motion/logos-marques/LogosAnimes";
import { LOGOS_MARQUES } from "../../src/briques/motion/logos-marques/donnees";

const FPS = 30;
const IDS = ["anthropic", "claude"] as const;
const IDS_CATALOGUE = Object.keys(LOGOS_MARQUES);
const DERNIER_ID = IDS_CATALOGUE[IDS_CATALOGUE.length - 1];
/** 1,5 s : les deux logos sont entrés et pas encore sortis. */
const IMAGE = 45;

/** Image au milieu de la fenêtre d'un logo du preset `un-par-un` (un seul logo à la fois). */
function imageMilieuFenetre(indice: number, total: number): number {
  const definition = valeurPreset("un-par-un");
  const duree = dureeTotaleSec("un-par-un", total) - (total - 1) * definition.decalageSec;
  return Math.round((indice * definition.decalageSec + duree / 2) * FPS);
}

function nombreDeTraces(html: string): number {
  return html.match(/<path /g)?.length ?? 0;
}

describe("LogosAnimes", () => {
  it("dessine le tracé `d` COMPLET de chaque marque dans sa couleur", () => {
    const html = renderToStaticMarkup(<LogosAnimes preset="apparition-fondu-zoom" image={IMAGE} fps={FPS} ids={IDS} teinte="marque" />);
    expect(nombreDeTraces(html)).toBe(IDS.length);
    expect(html).toContain(`fill="${LOGOS_MARQUES.anthropic.couleur}"`);
    expect(html).toContain(`fill="${LOGOS_MARQUES.claude.couleur}"`);
    expect(html).toContain(`d="${LOGOS_MARQUES.anthropic.d}"`);
    expect(html).toContain(`d="${LOGOS_MARQUES.claude.d}"`);
  });

  it("respecte la teinte blanc / noir (tracé complet compris)", () => {
    const blanc = renderToStaticMarkup(<LogosAnimes preset="orbite" image={IMAGE} fps={FPS} ids={IDS} teinte="blanc" />);
    const noir = renderToStaticMarkup(<LogosAnimes preset="pile-cartes" image={IMAGE} fps={FPS} ids={IDS} teinte="noir" />);
    expect(blanc).toContain('fill="#FFFFFF"');
    expect(blanc).not.toContain(LOGOS_MARQUES.claude.couleur);
    expect(blanc).toContain(`d="${LOGOS_MARQUES.anthropic.d}"`);
    expect(noir).toContain('fill="#000000"');
    expect(noir).not.toContain(LOGOS_MARQUES.claude.couleur);
    expect(noir).toContain(`d="${LOGOS_MARQUES.claude.d}"`);
  });

  it("ne lève pas avec un preset ou des ids inconnus", () => {
    expect(() => renderToStaticMarkup(<LogosAnimes preset="inconnu" image={IMAGE} fps={FPS} ids={["pas-un-logo"]} />)).not.toThrow();
    expect(() => renderToStaticMarkup(<LogosAnimes preset="vague" image={Number.NaN} fps={0} ids={IDS} />)).not.toThrow();
  });

  it("un preset inconnu rend exactement comme le preset par défaut", () => {
    const inconnu = renderToStaticMarkup(<LogosAnimes preset="pas-un-preset" image={IMAGE} fps={FPS} ids={IDS} />);
    const defaut = renderToStaticMarkup(<LogosAnimes preset="apparition-fondu-zoom" image={IMAGE} fps={FPS} ids={IDS} />);
    expect(inconnu).toBe(defaut);
  });

  it("distingue ids absent (tout) de ids vide (aucun), et borne total à 0", () => {
    expect(nombreDeTraces(renderToStaticMarkup(<LogosAnimes preset="un-par-un" image={IMAGE} fps={FPS} ids={[]} />))).toBe(0);
    expect(nombreDeTraces(renderToStaticMarkup(<LogosAnimes preset="apparition-fondu-zoom" image={IMAGE} fps={FPS} ids={IDS} total={0} />))).toBe(0);
    expect(nombreDeTraces(renderToStaticMarkup(<LogosAnimes preset="apparition-fondu-zoom" image={IMAGE} fps={FPS} ids={IDS} total={-4} />))).toBe(0);
  });

  it("sans ids, parcourt tout le catalogue : la dernière marque est atteignable", () => {
    const dernier = imageMilieuFenetre(IDS_CATALOGUE.length - 1, IDS_CATALOGUE.length);
    const html = renderToStaticMarkup(<LogosAnimes preset="un-par-un" image={dernier} fps={FPS} />);
    expect(nombreDeTraces(html)).toBe(1);
    expect(html).toContain(`d="${LOGOS_MARQUES[DERNIER_ID].d}"`);

    // total plus grand que le catalogue → borné, rendu identique.
    const depasse = renderToStaticMarkup(<LogosAnimes preset="un-par-un" image={dernier} fps={FPS} total={140} />);
    expect(depasse).toBe(html);

    // total = 1 → premier logo seulement.
    const premier = imageMilieuFenetre(0, 1);
    const unSeul = renderToStaticMarkup(<LogosAnimes preset="un-par-un" image={premier} fps={FPS} total={1} />);
    expect(nombreDeTraces(unSeul)).toBe(1);
    expect(unSeul).toContain(`d="${LOGOS_MARQUES[IDS_CATALOGUE[0]].d}"`);
  });

  it("défilement en boucle par défaut : au plus 8 logos rendus malgré 139 marques", () => {
    for (const image of [0, 50, 100, 333, 650]) {
      const html = renderToStaticMarkup(<LogosAnimes preset="defilement-bandeau" image={image} fps={FPS} />);
      expect(nombreDeTraces(html), `image ${image}`).toBeLessThanOrEqual(8);
    }
  });
});
