/** D-16b · le dessin de la scène inventée (éteint). Aucun rendu vidéo, aucun réseau ; `remotion` est simulé. */
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ICONES_SCENE, MODELE_SCENE, SCENE, type SceneInventee } from "@/domaine/scene-inventee";
import { DESCENTE_V4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { FICHES_FACE_CAMERA, ficheV4Ouverte, ID_SCENE } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4-extensions";
import { modelesProposes } from "@/moteurs/montage-facecam/choix-animations";
import CAS from "../fixtures/scene-inventee/scenes.json";

const etat = vi.hoisted(() => ({ image: 0 }));
const faux = vi.hoisted(() => () => {
  const rien = () => null;
  type F = (x: number) => number;
  const id: F = (x) => x;
  const Easing = { linear: id, quad: id, cubic: id, back: () => id, in: (f: F) => f, out: (f: F) => f, inOut: (f: F) => f };
  return {
    Easing, interpolate: () => 0, spring: () => 1, getInputProps: () => ({}), useCurrentFrame: () => etat.image,
    AbsoluteFill: rien, Audio: rien, OffthreadVideo: rien, Sequence: rien, Img: rien, Composition: rien, registerRoot: () => {},
    delayRender: () => 0, continueRender: () => {}, cancelRender: () => {}, staticFile: (c: string) => c,
  };
});
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());

const V4 = "studio-rendu/compositions/interface-claire/motion-v4";
/** Chemins CALCULÉS : le tsc racine ne suit pas `studio-rendu`. */
const chemin = (f: string) => ["..", "..", V4, f].join("/");
interface EtatPiece { id: string; x: number; y: number; l: number; h: number; echelle: number; opacite: number; barre: number; range: number }
const dessin = async () => (await import(/* @vite-ignore */ chemin("lot7/SceneInventee"))) as {
  GRILLE: { x: number; y: number; colonne: number; rangee: number };
  EMPRISE: { x: number; y: number; l: number; h: number };
  etatScene(s: SceneInventee, instants: readonly number[], image: number, duree: number): EtatPiece[];
  SceneInventee(p: { scene?: unknown; instants: number[]; duree: number }): ReactElement | null;
};

const scenes = CAS.bonnes.map((c) => {
  const a = c.attendu;
  return { nom: c.nom, scene: a.scene as SceneInventee, instants: a.instants.map((t) => Math.round((t - a.debut) * 30)), duree: Math.round((a.fin - a.debut) * 30) };
});
const html = async (image: number, scene: unknown, instants: number[], duree: number) => {
  const m = await dessin();
  etat.image = image;
  return renderToStaticMarkup(createElement(m.SceneInventee, { scene, instants, duree }));
};
const sansBlanc = (t: string) => t.replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'").replace(/\s+/g, "");

describe("D-16b · la fiche, éteinte", () => {
  it("lot 7, carte M2, descente D2, une par vidéo, muette, jamais choisie", () => {
    expect(ID_SCENE).toBe(MODELE_SCENE);
    const f = FICHES_FACE_CAMERA.find((x) => x.id === ID_SCENE)!;
    expect(f).toMatchObject({ lot: 7, slot: "carte", gabarit: "M2", descente: DESCENTE_V4.D2, sousTitres: "carte", couvreVisage: false, maxParVideo: 1, sons: [], actif: false });
    expect(f.dureeSec).toEqual(SCENE.dureeSec);
    expect(f.instants).toEqual(SCENE.temps);
    expect(ficheV4Ouverte(ID_SCENE, { faceCamera: true })).toBeUndefined();
    expect(modelesProposes().map((x) => x.id)).not.toContain(ID_SCENE);
  });
  it("les seize icônes sont celles de `Ico`", async () => {
    const { Ico } = (await import(/* @vite-ignore */ chemin("lot2/commun-lot2"))) as { Ico: (p: { nom: string }) => ReactElement };
    const dessins = ICONES_SCENE.map((nom) => renderToStaticMarkup(createElement(Ico, { nom })));
    for (const d of dessins) expect(d).toMatch(/<(path|circle|rect|line|polyline|polygon)/);
  });
  it("inscrite au rendu du lot 7", async () => {
    const { RENDUS_LOT7 } = (await import(/* @vite-ignore */ chemin("lot7/rendus-lot7"))) as { RENDUS_LOT7: Record<string, unknown> };
    expect(RENDUS_LOT7[MODELE_SCENE]).toBeTypeOf("function");
  });
});

describe("D-16b · le dessin", () => {
  it.each(scenes.map((s) => [s.nom, s] as const))("%s : à toute image, chaque pièce visible reste dans la carte", async (_nom, s) => {
    const { etatScene, EMPRISE } = await dessin();
    expect(EMPRISE.l).toBeLessThanOrEqual(929);
    expect(EMPRISE.h).toBeLessThanOrEqual(567);
    for (let i = 0; i < s.duree; i++) {
      for (const p of etatScene(s.scene, s.instants, i, s.duree).filter((p) => p.opacite > 0)) {
        expect(p.x).toBeGreaterThanOrEqual(EMPRISE.x);
        expect(p.y).toBeGreaterThanOrEqual(EMPRISE.y);
        expect(p.x + p.l).toBeLessThanOrEqual(EMPRISE.x + EMPRISE.l + 1e-6);
        expect(p.y + p.h).toBeLessThanOrEqual(EMPRISE.y + EMPRISE.h + 1e-6);
      }
    }
    for (const p of etatScene(s.scene, s.instants, s.duree - 1, s.duree)) expect(p.opacite).toBe(0);
  });

  it.each(scenes.map((s) => [s.nom, s] as const))("%s : à toute image, seuls les textes de la scène s'écrivent", async (_nom, s) => {
    const textes = s.scene.pieces.flatMap((p) => (p.sorte === "icone" ? [] : [sansBlanc(p.texte)]));
    for (let i = 0; i < s.duree; i += 3) {
      let reste = sansBlanc(await html(i, s.scene, s.instants, s.duree));
      for (const t of textes) reste = reste.replace(t, "");
      expect(reste).toBe("");
    }
  });

  it("une pièce arrive à son moment, pas avant", async () => {
    const { etatScene } = await dessin();
    const s = scenes[1];
    const b = (i: number) => etatScene(s.scene, s.instants, i, s.duree).find((p) => p.id === "b")!;
    const arrivee = s.instants[s.scene.pieces.find((p) => p.id === "b")!.quand];
    expect(b(arrivee).opacite).toBe(0);
    expect(b(arrivee + 11).opacite).toBe(1);
    expect(b(arrivee + 11).echelle).toBe(1);
  });

  it("ranger finit à moitié taille, effacé dans l'icône ; barrer garde le mot ; déplacer arrive à sa case", async () => {
    const { etatScene, GRILLE } = await dessin();
    const [range, barre, , deplace] = scenes;
    const apres = (s: (typeof scenes)[number], id: string) => etatScene(s.scene, s.instants, s.instants[s.scene.gestes[0].quand] + 14, s.duree).find((p) => p.id === id)!;
    expect(apres(range, "a")).toMatchObject({ opacite: 0, echelle: 0.5, range: 1 });
    const [a, d] = [apres(range, "a"), apres(range, "d")];
    expect(a.x + a.l / 2).toBeCloseTo(d.x + d.l / 2);
    expect(apres(barre, "a")).toMatchObject({ barre: 1, opacite: 1 });
    expect(apres(deplace, "l").x).toBeCloseTo(GRILLE.x + 5 * GRILLE.colonne);
  });

  it("relier : un trait droit qui se dessine", async () => {
    const s = scenes[2];
    const g = s.instants[s.scene.gestes[0].quand];
    expect(await html(g, s.scene, s.instants, s.duree)).not.toContain("data-lien");
    expect(await html(g + 10, s.scene, s.instants, s.duree)).toContain("data-lien");
  });

  it("une seule pièce « fort » en orange ; un mot long n'est jamais sous 44 px", async () => {
    const s = scenes[1];
    const h = await html(s.duree - 20, s.scene, s.instants, s.duree);
    // ACCENT_SOMBRE (demande de la garde de palette) : une seule pièce le porte.
    expect(h.match(/#D97757/g)).toHaveLength(1);
    const etroite = structuredClone(s.scene);
    Object.assign(etroite.pieces[0], { texte: "extraordinairement", case: { x: 0, y: 0, l: 1, h: 1 } });
    const corps = [...(await html(s.duree - 20, etroite, s.instants, s.duree)).matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1]));
    expect(Math.min(...corps)).toBeGreaterThanOrEqual(44);
  });

  it.each([[undefined], [{}], [{ version: 1, pieces: [{}], gestes: [] }], [{ version: 1, pieces: 3 }], ["x"]])("scène illisible %j : rien, jamais une exception", async (scene) => {
    expect(await html(30, scene, [0, 10], 120)).toBe("");
  });
});

describe("RELECTURE-93 · une donnée non validée", () => {
  it("« depuis » hérité d'un objet (toString) : rien n'est dessiné, aucune erreur", async () => {
    // Chemin tenu dans une variable : `tsc` à la racine ne suit pas le rendu, qui a ses propres dépendances (`remotion`).
    const chemin = "../../studio-rendu/compositions/interface-claire/motion-v4/lot7/SceneInventee";
    const { SceneInventee } = (await import(/* @vite-ignore */ chemin)) as { SceneInventee: (p: object) => unknown };
    const scene = { version: 1, pieces: [{ id: "a", sorte: "texte", texte: "Essai", case: { x: 0, y: 0, l: 2, h: 1 }, quand: 0, depuis: "toString" }], gestes: [] };
    expect(() => SceneInventee({ scene, instants: [0], duree: 60 })).not.toThrow();
    expect(SceneInventee({ scene, instants: [0], duree: 60 })).toBeNull();
  });
});
