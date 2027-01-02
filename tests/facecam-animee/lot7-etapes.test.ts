/** D-10b · les étapes qui se cochent (lot 7, éteint). Textes inventés, aucun rendu vidéo, aucun réseau ; `remotion` est simulé. */
import { existsSync } from "node:fs";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { contrasteWcag } from "@/briques/charte/axion-2026";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { CATALOGUE_V4, DESCENTE_V4, elementsV4Actifs, EMPRISE_V4, ficheV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { catalogueV4Ouvert, FICHES_FACE_CAMERA, ficheV4Ouverte, ID_ETAPES } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4-extensions";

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
type Props = { titre?: string; lignes: { texte: string; a: number }[]; duree: number };
interface Mesure { largeur: number; hauteur: number; haut: number; lignes: { corps: number; serrage: number }[] }
const dessin = async () => (await import(/* @vite-ignore */ chemin("lot7/EtapesCochees"))) as { EtapesCochees: (p: Props) => ReactElement | null; mesurerEtapes(titre: string | undefined, textes: string[]): Mesure };

const TEXTES = ["Vous notez la demande", "Le devis part seul", "La relance suit", "Vous validez le tout"];
const lignes = (n: number) => TEXTES.slice(0, n).map((texte, k) => ({ texte, a: 30 + 20 * k }));
const html = async (p: Partial<Props> = {}, image = 20) => {
  etat.image = image;
  return renderToStaticMarkup(createElement((await dessin()).EtapesCochees, { lignes: lignes(3), duree: 150, ...p }));
};
const cases = (h: string) => [...h.matchAll(/data-etape="(\d)" data-coche="([\d.]+)"/g)].map((m) => Number(m[2]));
const texteDe = (h: string) => h.replace(/<[^>]*>/g, "");
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("D-10b · la fiche, éteinte", () => {
  const f = FICHES_FACE_CAMERA.find((x) => x.id === ID_ETAPES)!;
  it("carte haute, M2, descente D2, 2 à 4 lignes, un titre facultatif, inactive", () => {
    expect(ID_ETAPES).toBe("etapes-cochees");
    expect(f).toMatchObject({ lot: 7, slot: "carte", gabarit: "M2", descente: DESCENTE_V4.D2, sousTitres: "carte", famille: "carte", couvreVisage: false, textes: [0, 1], lignes: [2, 4], instants: [0, 0], dureeSec: [3, 8], actif: false, sons: [] });
    expect(existsSync(f.fichier)).toBe(true);
  });
  it("elle ne s'allume pas toute seule, l'ancien générateur ne la voit pas", () => {
    expect(ficheV4Ouverte(ID_ETAPES, { faceCamera: true })).toBeUndefined();
    expect(catalogueV4Ouvert({ faceCamera: true })).toBe(CATALOGUE_V4);
    expect(elementsV4Actifs()).toHaveLength(26);
    expect(ficheV4(ID_ETAPES)).toBeUndefined();
  });
  it("le registre connaît sa géométrie", async () => {
    const r = (await import(/* @vite-ignore */ chemin("registre-v4"))) as { GEOMETRIE_LOT7: Record<string, unknown> };
    expect(r.GEOMETRIE_LOT7[ID_ETAPES]).toEqual({ slot: "carte", descente: DESCENTE_V4.D2, sousTitres: "carte", couvre: false });
  });
  it("une étape, ou cinq : refusées, rien n'est tronqué", async () => {
    vi.resetModules();
    const ext = "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4-extensions";
    const active = { ...f, actif: true };
    vi.doMock(ext, async (o) => ({ ...(await o<Record<string, unknown>>()), ficheV4Ouverte: (id: string) => (id === ID_ETAPES ? active : ficheV4(id)) }));
    const { resoudreElementsV4, controlerSuiteV4 } = await import("@/moteurs/montage-facecam-animee/realisateur/regles-v4");
    const erreurs = (n: number) => {
      const plan = [{ id: ID_ETAPES, debut: 0, fin: 5, illustre: "la demande", lignes: Array.from({ length: n }, (_, k) => ({ texte: `étape ${k}`, a: 1 + k * 0.5 })) }] as ElementV4Plan[];
      const r = resoudreElementsV4(plan, 20, { faceCamera: true });
      return controlerSuiteV4(r.elements, { duree: 20 } as Parameters<typeof controlerSuiteV4>[1]).erreurs.filter((e) => e.startsWith("D15a"));
    };
    for (const n of [1, 5]) expect(erreurs(n), `${n} lignes`).toHaveLength(1);
    for (const n of [2, 4]) expect(erreurs(n), `${n} lignes`).toEqual([]);
    vi.doUnmock(ext);
    expect(await html({ lignes: [lignes(1)[0]] })).toBe("");
    expect(await html({ lignes: [...lignes(4), { texte: "Cinquième", a: 110 }] })).toBe("");
  });
});

describe("D-10b · le dessin", () => {
  it("au départ toutes les lignes sont là, en gris, cases vides", async () => {
    const h = await html({ titre: "La méthode" }, 20);
    for (const t of TEXTES.slice(0, 3)) expect(texteDe(h)).toContain(t);
    expect(cases(h)).toEqual([0, 0, 0]);
    expect(h).toContain("La méthode");
  });
  it.each([0, 1, 2, 3])("l'étape %i : vide à a − 1, pleine à a + 3, jamais en avance", async (k) => {
    const p = { lignes: lignes(4) };
    expect(cases(await html(p, p.lignes[k].a - 1))[k]).toBe(0);
    expect(cases(await html(p, p.lignes[k].a + 3))[k]).toBe(1);
  });
  it("une ligne dite après la sortie reste vide", async () => {
    for (let i = 0; i < 150; i += 3) expect(cases(await html({ lignes: [lignes(1)[0], { texte: "Trop tard", a: 400 }] }, i))[1] ?? 0).toBe(0);
  });
  it("aucun numéro, aucun « 2/4 », aucun « FAIT », aucun fil entre les cases", async () => {
    const h = await html({ titre: "La méthode", lignes: lignes(4) }, 140);
    expect(texteDe(h)).not.toMatch(/\d|FAIT/);
    expect(h).not.toMatch(/<(line|hr)\b/);
    expect(h).not.toMatch(/border-(left|top|right|bottom):/);
    expect(h).not.toContain("…");
    expect(h).not.toContain("blur");
  });
  it("le gris reste lisible : 4,5 au moins sur le fond rendu, et nettement sous l'encre", async () => {
    const h = await html({}, 20);
    const fond = /background:(#[0-9A-Fa-f]{6})/.exec(h)![1];
    const [, encre, alpha] = /color:(#[0-9A-Fa-f]{6})([0-9A-Fa-f]{2})/.exec(h)!;
    const a = parseInt(alpha, 16) / 255;
    const vu = `#${rgb(fond).map((v, i) => Math.round(v * (1 - a) + rgb(encre)[i] * a).toString(16).padStart(2, "0")).join("")}`;
    expect(contrasteWcag(vu, fond)).toBeGreaterThanOrEqual(4.5);
    expect(contrasteWcag(vu, fond)).toBeLessThan(8);
  });
  it.each([2, 3, 4])("%i lignes de 40 signes : dans 929 × 566, texte à 38 px au moins", async (n) => {
    const longues = Array.from({ length: n }, () => "mmmmmmm mmmmmmm mmmmmmm mmmmmmmm mmmmmm".slice(0, 40));
    const m = (await dessin()).mesurerEtapes("mmmmmmm mmmmmmm mmmmmmm mmmmmmmm mmmmmm", longues);
    expect(m.largeur).toBeLessThanOrEqual(929);
    expect(m.hauteur).toBeLessThanOrEqual(566);
    expect(m.haut / 1920).toBeGreaterThanOrEqual(EMPRISE_V4.M2.y0);
    expect((m.haut + m.hauteur) / 1920).toBeLessThanOrEqual(EMPRISE_V4.M2.y1);
    for (const l of m.lignes) expect(l.corps).toBeGreaterThanOrEqual(38);
  });
  it("elle entre puis sort", async () => {
    expect(await html({}, 20)).not.toBe(await html({}, 0));
    expect(await html({}, 150)).toBe("");
  });
});
