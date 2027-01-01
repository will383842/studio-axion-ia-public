/** D-10 · capture inclinée (lot 7, éteinte). Aucun rendu vidéo, aucun réseau ; `remotion` est simulé. */
import { existsSync, readFileSync } from "node:fs";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Cadre01 } from "@/domaine/captures-facecam";
import { DESCENTE_V4, EMPRISE_V4, etatVisagePoseV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { catalogueV4Ouvert, FICHES_FACE_CAMERA, ficheV4Ouverte, ID_CAPTURE } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4-extensions";
import { CAPTURE, cadreCapture } from "@/moteurs/montage-facecam/captures-animation";

const etat = vi.hoisted(() => ({ image: 0 }));
const faux = vi.hoisted(() => async () => {
  const { createElement: el } = await import("react");
  const rien = () => null;
  type F = (x: number) => number;
  const id: F = (x) => x;
  const Easing = { linear: id, quad: id, cubic: id, back: () => id, in: (f: F) => f, out: (f: F) => f, inOut: (f: F) => f };
  return {
    Easing, interpolate: () => 0, spring: () => 1, getInputProps: () => ({}), useCurrentFrame: () => etat.image,
    AbsoluteFill: rien, Audio: rien, OffthreadVideo: rien, Sequence: rien, Composition: rien, registerRoot: () => {},
    Img: (p: Record<string, unknown>) => el("img", p),
    delayRender: () => 0, continueRender: () => {}, cancelRender: () => {}, staticFile: (c: string) => c,
  };
});
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());

const V4 = "studio-rendu/compositions/interface-claire/motion-v4";
/** Chemins CALCULÉS : le tsc racine ne suit pas `studio-rendu`. */
const chemin = (f: string) => ["..", "..", V4, f].join("/");
type Props = { src?: string; largeur: number; hauteur: number; zone?: Cadre01; duree: number };
const dessin = async () => (await import(/* @vite-ignore */ chemin("lot7/CaptureInclinee"))) as {
  CaptureInclinee: (p: Props) => ReactElement | null;
  cadreCapture: typeof cadreCapture;
  CAPTURE: typeof CAPTURE;
  INCLINAISON_DEG: number;
  mesurerCapture(c: { largeur: number; hauteur: number }): { echelle: number; boite: { x0: number; y0: number; x1: number; y1: number } };
};
const ZONE: Cadre01 = { x: 0.25, y: 0.25, l: 0.5, h: 0.25 };
const html = async (p: Partial<Props> = {}, image = 40) => {
  etat.image = image;
  return renderToStaticMarkup(createElement((await dessin()).CaptureInclinee, { src: "essai.png", largeur: 1920, hauteur: 1080, duree: 96, ...p }));
};
const TAILLES = [[1920, 1080], [1180, 2556], [3000, 600], [200, 150], [800, 800], [600, 4000], [1, 1]];

describe("D-10 · la fiche, éteinte", () => {
  it("carte haute, M2, descente D2, visage entier, inactive et absente du catalogue", () => {
    const f = FICHES_FACE_CAMERA.find((x) => x.id === ID_CAPTURE)!;
    expect(ID_CAPTURE).toBe("capture-inclinee");
    expect(f).toMatchObject({ lot: 7, slot: "carte", gabarit: "M2", descente: DESCENTE_V4.D2, sousTitres: "carte", couvreVisage: false, actif: false, sons: [] });
    expect(etatVisagePoseV4(f)).toBe("entier");
    expect(existsSync(f.fichier)).toBe(true);
    expect(ficheV4Ouverte(ID_CAPTURE, { faceCamera: true })).toBeUndefined();
    expect(catalogueV4Ouvert({ faceCamera: true }).map((x) => x.id)).not.toContain(ID_CAPTURE);
  });
});

describe("D-10 · le dessin", () => {
  it("le calcul recopié est celui du studio", async () => {
    const m = await dessin();
    expect(m.CAPTURE).toEqual(CAPTURE);
    for (const [largeur, hauteur] of TAILLES) for (const zone of [undefined, ZONE]) expect(m.cadreCapture({ largeur, hauteur, zone })).toEqual(cadreCapture({ largeur, hauteur, zone }));
  });
  it("inclinaison plane, 4° au plus, jamais de 3D", async () => {
    const h = await html();
    expect(h).toContain("rotate(-3deg)");
    expect(h).not.toMatch(/perspective|rotateX|rotateY|rotate3d|matrix3d/);
    expect((await dessin()).INCLINAISON_DEG).toBeLessThanOrEqual(4);
  });
  it("inclinée, elle reste dans l'emprise M2", async () => {
    const { mesurerCapture } = await dessin();
    for (const [largeur, hauteur] of TAILLES) for (const zone of [undefined, ZONE]) {
      const { boite } = mesurerCapture(cadreCapture({ largeur, hauteur, zone }));
      expect(boite.x0).toBeGreaterThanOrEqual(EMPRISE_V4.M2.x0 * 1080 - 1);
      expect(boite.x1).toBeLessThanOrEqual(EMPRISE_V4.M2.x1 * 1080 + 1);
      expect(boite.y0).toBeGreaterThanOrEqual(EMPRISE_V4.M2.y0 * 1920 - 1);
      expect(boite.y1).toBeLessThanOrEqual(EMPRISE_V4.M2.y1 * 1920 + 1);
    }
  });
  it("image absente : rien, jamais un cadre vide", async () => {
    expect(await html({ src: undefined })).toBe("");
    expect(await html({ src: "" })).toBe("");
  });
  it("filet orange sur une zone seulement ; aucun texte ajouté", async () => {
    expect(await html()).not.toContain("data-zone");
    expect(await html({ zone: ZONE })).toContain("data-zone");
    expect((await html({ zone: ZONE })).replace(/<[^>]*>/g, "").trim()).toBe("");
  });
  it("taille d'image inconnue avec une zone : aucun filet, jamais autour de l'image entière", async () => {
    const h = await html({ largeur: 1, hauteur: 1, zone: ZONE });
    expect(h).toContain("<img");
    expect(h).not.toContain("data-zone");
  });
  it("immobile une fois posée, puis elle part", async () => {
    const pose = await html({}, 20);
    for (let i = 21; i <= 80; i++) expect(await html({}, i)).toBe(pose);
    expect(await html({}, 95)).not.toBe(pose);
  });
  it("mouvement commun seulement", () => {
    const source = readFileSync(`${V4}/lot7/CaptureInclinee.tsx`, "utf8");
    expect(source).toContain("etatEntreeSortie(i, duree)");
    expect(source).not.toMatch(/spring\(|Easing\./);
  });
});

describe("D-10 · registre et rendu", () => {
  it("le placement nomme le modèle de la fiche", async () => {
    const { plaquettesCaptures } = await import("@/moteurs/montage-facecam/captures-animation");
    const capture = { id: "a", cle: "k", fichierId: "f", nom: "Capture 1", phrase: "mon tableau", largeur: 10, hauteur: 10, rienACacher: true, zonesCachees: 0, valideLe: "2026-01-01" };
    const r = plaquettesCaptures({ captures: [capture], mots: [{ mot: "mon", debutSec: 0, finSec: 0.3 }, { mot: "tableau", debutSec: 0.3, finSec: 1 }], dureeSec: 10, occupes: [] });
    expect(r.plaquettes.map((p) => p.modele)).toEqual([ID_CAPTURE]);
  });
  it("rendu inscrit, la prise descend de D2, média pris dans le plan", async () => {
    vi.resetModules();
    const r = await import(/* @vite-ignore */ chemin("registre-v4"));
    const { RENDUS_LOT7 } = await import(/* @vite-ignore */ chemin("lot7/rendus-lot7"));
    const e = { id: ID_CAPTURE, debut: 2, fin: 5, medias: ["capture/a.png"] };
    expect(r.clesDescenteV4([e])).toEqual([{ i: 60, D: DESCENTE_V4.D2 }, { i: 151, D: 0 }]);
    const n = RENDUS_LOT7[ID_CAPTURE](e, 90) as { props: Props };
    expect(n.props).toMatchObject({ src: "capture/a.png", largeur: 1, hauteur: 1, duree: 90 });
    const avec = RENDUS_LOT7[ID_CAPTURE]({ ...e, capture: { largeur: 1180, hauteur: 2556, zone: ZONE } }, 90) as { props: Props };
    expect(avec.props).toMatchObject({ largeur: 1180, hauteur: 2556, zone: ZONE });
    expect((RENDUS_LOT7[ID_CAPTURE]({ id: ID_CAPTURE, debut: 2, fin: 5 }, 90) as { props: Props }).props.src).toBeUndefined();
  });
});
