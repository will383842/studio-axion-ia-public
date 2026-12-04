/**
 * C11-T4-b2 : l'apparition au mot entre dans l'empreinte du calque texte. Le rendu local ne dessine qu'une image par
 * suite d'empreintes égales : sans cela, un mot pas encore dit (opacité 0) restait invisible tout le groupe.
 * L'interrupteur est simulé (livré ÉTEINT) ; fonctions pures, aucun rendu ni réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { donneesCalque } from "@/briques/sous-titres";
import { APPARITION } from "@/briques/sous-titres/apparition";
import type { SegmentRendu } from "@/briques/sous-titres/types-rendu";
import { empreinteTexte, instantsTexte } from "../../../studio-rendu/src/composition/texte-instants";

const etat = vi.hoisted(() => ({ allume: true }));
vi.mock("../../../src/briques/sous-titres/apparition", async () => {
  const vrai = await vi.importActual<typeof import("@/briques/sous-titres/apparition")>("@/briques/sous-titres/apparition");
  return {
    ...vrai,
    get APPARITION_ACTIVE() {
      return etat.allume;
    },
  };
});

const FPS = 25;
const DEBUTS = [0, 0.5, 1];
const SEGMENTS: SegmentRendu[] = [
  {
    id: "a",
    debutSec: 0,
    finSec: 3,
    mots: [
      { mot: "Un", debutSec: 0, finSec: 0.5 },
      { mot: "contrat", debutSec: 0.5, finSec: 1 },
      { mot: "illégal", debutSec: 1, finSec: 3 },
    ],
  },
];
const props = (segments: SegmentRendu[] = SEGMENTS) => ({ sousTitres: donneesCalque({ segments, base: "minimal", ratio: "9:16" }), encadre: undefined, incrustations: [] as never[], images: 3 * FPS, fps: FPS }) as never;
const IMAGES = Array.from({ length: 3 * FPS }, (_, i) => i / FPS);
/** Indices des mots listés dans l'élément « apparition » de l'empreinte. */
const listes = (e: string): number[] => {
  const x = (JSON.parse(e) as unknown[]).find((v): v is [string, number[][]] => Array.isArray(v) && v[0] === "apparition");
  return x ? x[1].map((m) => m[0]) : [];
};
const sansApparition = (e: string) => JSON.stringify((JSON.parse(e) as unknown[]).filter((x) => !(Array.isArray(x) && x[0] === "apparition")));
const dansFenetre = (t: number, d: number) => t >= d && t < d + APPARITION.dureeS - 1e-6;

beforeEach(() => {
  etat.allume = true;
});

describe("C11-T4-b2 · apparition au mot dans l'empreinte (effet simulé allumé)", () => {
  it("(a) une image rendue par image de chaque fenêtre d'entrée, puis une image du mot net juste après", () => {
    const p = props();
    const r = instantsTexte(p);
    for (const d of DEBUTS) {
      const attendues = IMAGES.filter((t) => dansFenetre(t, d));
      expect(attendues.length).toBeGreaterThanOrEqual(5);
      for (const t of attendues) expect(r.instants).toContain(t);
      const apres = r.instants.filter((t) => t >= d + APPARITION.dureeS - 1e-6 && t <= d + APPARITION.dureeS + 1 / FPS + 1e-6);
      expect(apres.some((t) => listes(empreinteTexte(p, t)).length === 0)).toBe(true);
    }
    expect(r.durees.reduce((a, b) => a + b, 0)).toBe(3 * FPS);
  });

  it("la suite d'instants change : allumé, elle porte des images que l'éteint ne rend pas", () => {
    const allume = instantsTexte(props()).instants;
    etat.allume = false;
    const eteint = instantsTexte(props()).instants;
    for (const d of DEBUTS.slice(1)) expect(allume.filter((t) => dansFenetre(t, d)).length).toBeGreaterThan(eteint.filter((t) => dansFenetre(t, d)).length);
  });

  it("(b) hors de toute fenêtre d'entrée, l'empreinte ne contient pas « apparition »", () => {
    for (const t of [0.3, 0.45, 0.8, 1.4, 2.9]) expect(empreinteTexte(props(), t)).not.toContain("apparition");
  });

  it("(c) deux instants de la même fenêtre d'entrée ont des empreintes différentes", () => {
    for (const d of DEBUTS) expect(empreinteTexte(props(), d + 0.04)).not.toBe(empreinteTexte(props(), d + 0.12));
  });

  it("(d) un mot sans debutSec n'est jamais listé", () => {
    const sans = [{ ...SEGMENTS[0], mots: SEGMENTS[0].mots.map((m, i) => (i === 1 ? ({ mot: m.mot, finSec: m.finSec } as never) : m)) }] as SegmentRendu[];
    const vus = new Set(IMAGES.flatMap((t) => listes(empreinteTexte(props(sans), t))));
    expect(vus.has(1)).toBe(false);
    expect(vus.has(2)).toBe(true);
  });

  it("(e) éteint : l'empreinte est celle d'avant (l'allumée sans le seul élément ajouté), à chaque image", () => {
    const allumees = IMAGES.map((t) => empreinteTexte(props(), t));
    etat.allume = false;
    const eteintes = IMAGES.map((t) => empreinteTexte(props(), t));
    expect(eteintes.join("")).not.toContain("apparition");
    expect(allumees.map(sansApparition)).toEqual(eteintes);
  });
});
