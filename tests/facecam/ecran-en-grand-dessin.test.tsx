/** X-23a · le dessin : fond, capture, légende. Aucune image réelle. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CHARTE_2027 } from "@/briques/charte/charte-2027";

const etat = { image: 12 };
const faux = () => ({
  useCurrentFrame: () => etat.image,
  AbsoluteFill: (p: { children?: unknown; style?: object }) => createElement("div", { style: p.style }, p.children as never),
  Img: (p: { src: string; style?: object }) => createElement("img", { src: p.src, style: p.style }),
});
vi.mock("remotion", () => faux());
// Avec les dépendances de `studio-rendu` installées, les compositions résolvent leur propre Remotion : simulé aussi.
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());
vi.mock("../../studio-rendu/compositions/commune/motion/polices", () => ({ chargerPolicesMotion: () => undefined }));

const { EcranEnGrand } = await import("../../studio-rendu/compositions/commune/motion/expliquer/EcranEnGrand");
const base = { ratio: "9:16", largeur: 1080, hauteur: 1920, hauteurVideo: 1920, disposition: "plein-ecran", fps: 25, images: 125, src: "https://exemple.invalid/a.png", cadre: { x: 40, y: 637, l: 1000, h: 563 }, image: { x: 0, y: 0, l: 1000, h: 563 } } as const;
const html = (p: object = {}, image = 12) => {
  etat.image = image;
  return renderToStaticMarkup(createElement(EcranEnGrand, { ...base, ...p } as never));
};

describe("X-23a · EcranEnGrand", () => {
  it("fond ivoire, filet encre, coins de 18 px ; sans légende : aucun texte", () => {
    const h = html();
    expect(h).toContain(CHARTE_2027.couleurs.ivoire);
    expect(h).toContain(`solid ${CHARTE_2027.couleurs.encre}`);
    expect(h).toContain("border-radius:18px");
    expect(h.replace(/<[^>]*>/g, "")).toBe("");
  });
  it("la légende donnée est affichée telle quelle", () => {
    const h = html({ legende: { texte: "vos devis", x: 54, y: 192, l: 608, h: 405 } });
    expect(h).toContain("vos devis");
    expect(h).toContain("font-family:Axion Manrope");
  });
  it("sans image : le composant lève (jamais un cadre vide)", () => {
    expect(() => html({ src: "" })).toThrow();
    expect(() => html({ src: "capture:a" })).toThrow();
  });
  it("aucun zoom : image 12 et dernière image identiques ; entrée en 9 images", () => {
    expect(html({}, 12)).toBe(html({}, 124));
    expect(html({}, 9)).toBe(html({}, 12));
    expect(html({}, 0)).not.toBe(html({}, 9));
  });
});

describe("X-23 · le paquet de rendu", () => {
  it("les compositions « expliquer » ne prennent que des TYPES à la brique (ses alias ne sont pas résolus au rendu)", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dossier = "studio-rendu/compositions/commune/motion/expliquer";
    for (const f of readdirSync(dossier)) {
      for (const l of readFileSync(`${dossier}/${f}`, "utf8").split("\n").filter((x) => x.includes("briques/motion/expliquer\""))) expect(l, f).toMatch(/^import type /);
    }
  });
});
