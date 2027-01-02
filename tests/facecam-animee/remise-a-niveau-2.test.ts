/**
 * D-08 : les cinq dessins qui cachent ou empilent (pile, carrousel, éclat de chiffre, deux fenêtres). Éteint : à l'identique
 * (empreintes relevées AVANT la fiche). Mode uni (`mouvementUni`) : immobiles une fois posés, jamais de fond encre.
 * AUCUN rendu vidéo : HTML statique. Les essais de dessin sautent sans les dépendances de `studio-rendu` ; la lecture du
 * source, elle, tourne toujours.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";

const AVEC_RENDU = existsSync("studio-rendu/node_modules/remotion/dist/esm/index.mjs");
const etat = vi.hoisted(() => ({ image: 0, uni: false, largeur: 1080, hauteur: 1920 }));
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", async (origine) => {
  const vrai = await origine<Record<string, unknown>>();
  // @ts-expect-error le react de studio-rendu n'a pas de types ici
  const { createElement: element, Fragment } = (await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react");
  return { ...vrai, Sequence: (p: { children?: React.ReactNode }) => element(Fragment, null, p.children), Audio: () => null, OffthreadVideo: () => null, getInputProps: () => (etat.uni ? { mouvementUni: true } : {}), useCurrentFrame: () => etat.image, useVideoConfig: () => ({ fps: 30, width: etat.largeur, height: etat.hauteur, durationInFrames: 90 }) };
});

// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { createElement } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react")) : ({} as typeof import("react"));
// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { renderToStaticMarkup } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react-dom/server.js")) as typeof import("react-dom/server")) : ({} as typeof import("react-dom/server"));
const { RENDUS_V4 } = AVEC_RENDU ? await import("../../studio-rendu/compositions/interface-claire/motion-v4/registre-v4") : { RENDUS_V4: {} as Record<string, never> };

const { VideoAnimeeV4 } = AVEC_RENDU ? await import("../../studio-rendu/compositions/interface-claire/VideoAnimeeV4") : ({} as { VideoAnimeeV4: never });

const DUREE = 90;
const dessin = (e: ElementV4Plan, image: number, duree = DUREE): string => {
  etat.image = image;
  const rendu = RENDUS_V4[e.id] as (e: ElementV4Plan, c: { rang: number }, d: number) => React.ReactNode;
  return renderToStaticMarkup(createElement("div", null, rendu(e, { rang: 0 }, duree)));
};
const el = (id: string, x: Partial<ElementV4Plan>): ElementV4Plan => ({ id, debut: 0, fin: DUREE / 30, ...x });
const ligne = (texte: string, a: number) => ({ texte, a });

const CINQ: Record<string, ElementV4Plan> = {
  PileNotifications: el("PileNotifications", { mots: ["à l'instant", "à l'instant"], lignes: [ligne("Relance envoyée", 0), ligne("Devis signé", 0.6)] }),
  CarrouselFeuillete: el("CarrouselFeuillete", { mots: ["UN", "DEUX", "TROIS"], instants: [0.3, 0.9, 1.5] }),
  EclatChiffre: el("EclatChiffre", { mots: ["MINUTES", "PAR DEVIS"], nombre: 45, instants: [0.6, 0.9] }),
  FenetreTelephone: el("FenetreTelephone", { mots: ["DEVIS", "SIGNÉ", "VALIDER"], instants: [0.2] }),
  FenetreDouble: el("FenetreDouble", { mots: ["LE DEVIS", "PART", "REVIENT", "SIGNÉ"], instants: [0.5, 1.0, 1.4] }),
};
const CAS = Object.entries(CINQ);
const IDS = Object.keys(CINQ);
const toutesLesImages = (e: ElementV4Plan) => Array.from({ length: DUREE }, (_, i) => dessin(e, i));
const empreinte = (e: ElementV4Plan) => createHash("sha256").update(toutesLesImages(e).join("\n")).digest("hex").slice(0, 16);

/** Relevées AVANT de coder la fiche, sur toutes les images. */
const AVANT: Record<string, string> = {
  PileNotifications: "314d8e4de34db67f",
  CarrouselFeuillete: "f2cb8eff4062e237",
  EclatChiffre: "1c56dec06726625d",
  FenetreTelephone: "f89dbcef6c54fec8",
  FenetreDouble: "729412264509f110",
};

beforeEach(() => { etat.uni = false; etat.image = 0; });

describe("D-08 · lecture du source, sans Remotion", () => {
  const SOURCES = ["lot3/PileNotifications", "lot3/CarrouselFeuillete", "lot3/EclatChiffre", "lot4/FenetreTelephone", "lot4/FenetreDouble"];
  const VOILE = /backdrop|blur\(/;

  it("les cinq dessins ne posent aucun voile flou", () => {
    const code = (f: string) => readFileSync(`studio-rendu/compositions/interface-claire/motion-v4/${f}.tsx`, "utf8").replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, "");
    expect(SOURCES.filter((f) => VOILE.test(code(f)))).toEqual([]);
    expect(VOILE.test('style={{ backdropFilter: "blur(8px)" }}')).toBe(true);
  });
});

describe.skipIf(!AVEC_RENDU)("D-08 · éteint : le dessin d'avant", () => {
  it.each(CAS)("%s", (id, e) => {
    if (process.env.RELEVER_EMPREINTES) console.log(`  ${id}: "${empreinte(e)}",`);
    expect(empreinte(e)).toBe(AVANT[id]);
  });
});

describe.skipIf(!AVEC_RENDU)("D-08 · mode uni", () => {
  beforeEach(() => { etat.uni = true; });

  it.each(CAS)("%s : immobile une fois posé", (_id, e) => {
    const pose = dessin(e, 58);
    expect(pose.length).toBeGreaterThan(100);
    // La première sortie de la double fenêtre (son étiquette du bas) part à l'image 76.
    for (let i = 59; i <= 75; i++) expect(dessin(e, i)).toBe(pose);
  });

  it.each(CAS)("%s : aucun aplat encre ou noir derrière, aucun voile flou", (_id, e) => {
    for (const html of toutesLesImages(e)) {
      expect(html).not.toMatch(/backdrop|blur\(/);
      for (const [, style] of html.matchAll(/style="([^"]*)"/g)) {
        const pleinCadre = /width:1080px;height:1920px|inset:0/.test(style) || /border-radius:22px;box-shadow/.test(style);
        if (pleinCadre) expect(style).not.toMatch(/background:(#000000|#111111|#1[0-9a-f]{5}(?![0-9a-f])|black)/i);
      }
    }
  });

  it("le chiffre affiché à la pose est celui qui est dit, à largeur fixe", () => {
    const e = { ...CINQ.EclatChiffre, nombre: 2.5 };
    expect(dessin(e, 70)).toContain(">2.5<");
    const largeur = (i: number) => /data-objet="chiffre" style="[^"]*?width:(\d+)px/.exec(dessin(CINQ.EclatChiffre, i))?.[1];
    expect(largeur(3)).toBeDefined();
    expect(largeur(3)).toBe(largeur(70));
  });

  it("le carrousel ne se feuillette plus", () => {
    const decalage = (i: number) => /position:absolute;left:(-?[\d.]+)(?:px)?;top:0;width:10000px/.exec(dessin(CINQ.CarrouselFeuillete, i))?.[1];
    expect([decalage(20), decalage(45), decalage(70)]).toEqual(["0", "0", "0"]);
  });

  it("la sortie finit à la fin de la plaquette, sans reste", () => {
    for (const id of IDS.filter((x) => x !== "PileNotifications")) expect(dessin(CINQ[id], DUREE).replace(/<\/?div>/g, ""), id).toBe("");
  });
});

describe.skipIf(!AVEC_RENDU)("D-08 · étape 6 : un aplat derrière, aucun bord vide hors 9:16", () => {
  const video = (e: ElementV4Plan, image: number, largeur: number, hauteur: number): string => {
    Object.assign(etat, { image, largeur, hauteur });
    const plan = { elementsV4: [e], groupes: [], duree: 3, fps: 30, largeur, hauteur, prise: { src: "prise.mp4", finSec: 3 } };
    const html = renderToStaticMarkup(createElement(VideoAnimeeV4 as never, plan as never));
    Object.assign(etat, { largeur: 1080, hauteur: 1920 });
    return html;
  };
  const APLAT = /<div data-aplat="(\w+)" style="position:absolute;inset:0;background:[^"]+"/g;
  const aplats = (html: string) => [...html.matchAll(APLAT)].map((m) => m[1]);
  const FORMATS = [[1080, 1350], [1080, 1080], [1920, 1080]] as const;

  it.each([["FenetreTelephone", "ivoire"], ["FenetreDouble", "ivoire"], ["EclatChiffre", "accent"]])("%s : aplat plein cadre dans les trois formats, le temps de la plaquette", (id, couleur) => {
    const e = { ...CINQ[id], debut: 0.5, fin: 2 };
    for (const [l, h] of FORMATS) {
      expect(aplats(video(e, 14, l, h))).toEqual([]);
      expect(aplats(video(e, 15, l, h))).toEqual([couleur]);
      expect(aplats(video(e, 59, l, h))).toEqual([couleur]);
      expect(aplats(video(e, 60, l, h))).toEqual([]);
    }
  });

  it("en 9:16 et pour une plaquette sans aplat : rien de plus", () => {
    expect(aplats(video(CINQ.FenetreTelephone, 20, 1080, 1920))).toEqual([]);
    expect(aplats(video(CINQ.PileNotifications, 20, 1080, 1080))).toEqual([]);
  });
});
