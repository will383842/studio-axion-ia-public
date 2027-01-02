/**
 * A-10a, partie pure : quelles plaquettes sont permises, où passe la ligne des sous-titres, et l'instant de chaque mot dans la prise.
 */
import { describe, expect, it, vi } from "vitest";
import { nombrePermis } from "@/briques/dosage-motion/budgets";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import type { MotHorodate } from "@/domaine/types";
import { lignesSousPlaquettes, motsAvecPrise, plaquettesPermises } from "@/moteurs/montage-facecam/animation-pure";
import { IDS_PLAQUETTES_A_VIDEO_V4 } from "@/moteurs/montage-facecam-animee/repli-sans-video-v4";
import { CATALOGUE_V4, DEMI_HAUTEUR_SOUS_TITRES_V4, DESCENTE_V4, sousTitresSurLesYeuxV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { FICHES_FACE_CAMERA } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4-extensions";
import { zoneTexte } from "@/reseaux/zone-texte";
import { clesDescenteV4, positionSousTitresV4 } from "../../studio-rendu/compositions/interface-claire/motion-v4/registre-v4";

// Remotion n'est pas installé à la racine : seul le calcul du registre sert ici, aucune plaquette n'est rendue.
const faux = vi.hoisted(() => () => {
  const rien = () => null;
  const f = () => (x: number) => x;
  return {
    Easing: { linear: (x: number) => x, quad: (x: number) => x, cubic: (x: number) => x, back: f, in: f, out: f, inOut: f, bezier: f },
    interpolate: (v: number, e: number[], s: number[]) => {
      let i = 1;
      while (i < e.length - 1 && v > e[i]) i++;
      return s[i - 1] + (s[i] - s[i - 1]) * Math.min(1, Math.max(0, (v - e[i - 1]) / (e[i] - e[i - 1])));
    },
    getInputProps: () => ({}), useCurrentFrame: () => 0, useVideoConfig: () => ({ fps: 30, durationInFrames: 300, width: 1080, height: 1920 }),
    spring: () => 1, random: () => 0, AbsoluteFill: rien, Audio: rien, OffthreadVideo: rien, Sequence: rien, Img: rien,
    delayRender: () => 0, continueRender: () => {}, cancelRender: () => {}, staticFile: (c: string) => c,
  };
});
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());

const IPS = 30;
const el = (id: string, debut: number, fin: number): ElementV4Plan => ({ id, debut, fin });
/** 25 plaquettes par minute, sans trou : ce que rend le réalisateur d'aujourd'hui. */
const pleines = (ids: string[], dureeSec: number) => Array.from({ length: Math.floor(dureeSec / 2.4) }, (_, i) => el(ids[i % ids.length], i * 2.4, (i + 1) * 2.4));
const SANS_VIDEO = ["EtiquetteTete", "CarteChecklist", "BadgeCompteur"];

describe("plaquettesPermises", () => {
  it("« Rythmé » sur 60 s : 3 à 4 plaquettes, des éléments du plan tels quels, dans l'ordre du temps", () => {
    const elements = pleines(SANS_VIDEO, 60);
    const gardees = plaquettesPermises({ elements, occupes: [], niveau: "equilibre", dureeSec: 60 });
    expect(gardees.length).toBeGreaterThanOrEqual(3);
    expect(gardees.length).toBeLessThanOrEqual(4);
    for (const g of gardees) expect(elements).toContain(g);
    expect(gardees.map((g) => g.debut)).toEqual(gardees.map((g) => g.debut).sort((a, b) => a - b));
  });

  it("quatre niveaux, jamais plus que le budget ; « aucun » : rien", () => {
    const elements = pleines(SANS_VIDEO, 60);
    for (const niveau of ["aucun", "sobre", "equilibre", "dynamique"] as const) {
      expect(plaquettesPermises({ elements, occupes: [], niveau, dureeSec: 60 }).length).toBeLessThanOrEqual(nombrePermis(niveau, 60).max);
    }
    expect(plaquettesPermises({ elements, occupes: [], niveau: "aucun", dureeSec: 60 })).toEqual([]);
  });

  it("aucun modèle à vidéo, téléphone compris", () => {
    const ids = [...IDS_PLAQUETTES_A_VIDEO_V4, "telephone-video"];
    expect(ids.length).toBeGreaterThan(1);
    expect(plaquettesPermises({ elements: pleines(ids, 60), occupes: [], niveau: "dynamique", dureeSec: 60 })).toEqual([]);
  });

  it("carte du monteur à 12 s : aucune plaquette de 11 s à sa fin + 1 s", () => {
    const elements = Array.from({ length: 120 }, (_, i) => el("EtiquetteTete", i / 2, i / 2 + 0.5));
    const carte = { debutSec: 12, finSec: 20 };
    const gardees = plaquettesPermises({ elements, occupes: [carte], niveau: "dynamique", dureeSec: 60 });
    expect(gardees.length).toBeGreaterThan(0);
    for (const g of gardees) expect(g.fin <= 11 || g.debut >= 21).toBe(true);
  });

  it("au plus le nombre de plein écran du niveau pour les plaquettes qui couvrent le visage", () => {
    const couvrantes = CATALOGUE_V4.filter((f) => f.couvreVisage && f.videos[1] === 0).map((f) => f.id);
    expect(couvrantes.length).toBeGreaterThan(0);
    expect(plaquettesPermises({ elements: pleines(couvrantes, 60), occupes: [], niveau: "equilibre", dureeSec: 60 })).toHaveLength(1);
    expect(plaquettesPermises({ elements: pleines(couvrantes, 60), occupes: [], niveau: "sobre", dureeSec: 60 })).toEqual([]);
  });
});

describe("lignesSousPlaquettes", () => {
  const LIMITE = 100 - zoneTexte("9:16").bas - DEMI_HAUTEUR_SOUS_TITRES_V4 * 100;

  it("les 26 modèles : la hauteur du rendu, à 1 point près, jamais sous la zone du texte", () => {
    expect(CATALOGUE_V4).toHaveLength(26);
    for (const f of CATALOGUE_V4) {
      const e = el(f.id, 2, 4);
      const rendu = positionSousTitresV4([e], clesDescenteV4([e]), 3 * IPS);
      const r = lignesSousPlaquettes([e], 66);
      if (rendu === null) {
        expect(r, f.id).toEqual({ lignes: [], masques: [{ debutSec: 2, finSec: 4 }] });
        continue;
      }
      expect(r.masques, f.id).toEqual([]);
      expect(r.lignes, f.id).toHaveLength(1);
      expect(r.lignes[0]).toMatchObject({ debutSec: 2, finSec: 4 });
      expect(Math.abs(r.lignes[0].centrePct - Math.min(rendu * 100, LIMITE)), f.id).toBeLessThanOrEqual(1);
      expect(r.lignes[0].centrePct, f.id).toBeLessThanOrEqual(LIMITE);
    }
  });

  it("pendant une carte haute : ligne à 37,5 %", () => {
    expect(lignesSousPlaquettes([el("CarteChecklist", 2, 4)], 60).lignes[0].centrePct).toBe(37.5);
  });

  it("la ligne habituelle descend avec la personne", () => {
    expect(lignesSousPlaquettes([el("EtiquetteTete", 2, 4)], 50).lignes[0].centrePct).toBe(56);
  });

  it("entre deux plaquettes la personne reste descendue : la ligne de l'intervalle aussi", () => {
    const elements = [el("EtiquetteTete", 2, 4), el("BadgeCompteur", 10, 12)];
    const r = lignesSousPlaquettes(elements, 50);
    expect(r.lignes.map((l) => [l.debutSec, l.finSec])).toEqual([[2, 4], [4, 10], [10, 12]]);
    const rendu = positionSousTitresV4(elements, clesDescenteV4(elements), 7 * IPS)! * 100;
    expect(rendu).toBeGreaterThan(60);
    expect(Math.abs(r.lignes[1].centrePct - 56)).toBeLessThanOrEqual(1);
  });

  it("après une carte haute la personne est très basse : jamais sur les yeux ni sous la zone du texte", () => {
    const r = lignesSousPlaquettes([el("CarteChecklist", 2, 4), el("EtiquetteTete", 10, 12)], 66);
    const y = r.lignes[1].centrePct / 100;
    expect(sousTitresSurLesYeuxV4(y, DESCENTE_V4.D2)).toBe(false);
    expect(r.lignes[1].centrePct).toBeLessThanOrEqual(LIMITE);
  });

  it("aucune plaquette, ou un modèle inconnu : rien", () => {
    expect(lignesSousPlaquettes([], 60)).toEqual({ lignes: [], masques: [] });
    expect(lignesSousPlaquettes([el("n-existe-pas", 2, 4)], 60)).toEqual({ lignes: [], masques: [] });
  });
});

describe("motsAvecPrise", () => {
  const mot = (texte: string, debutSec: number, finSec: number): MotHorodate => ({ mot: texte, debutSec, finSec });
  const gardes = [{ debutSec: 5, finSec: 7 }, { debutSec: 10, finSec: 13 }];

  it("chaque mot reçoit son début dans la prise, le reste est inchangé", () => {
    const mots = [mot("un", 0.5, 0.9), mot("deux", 2.5, 3)];
    expect(motsAvecPrise(mots, gardes)).toEqual([{ ...mots[0], priseSec: 5.5 }, { ...mots[1], priseSec: 10.5 }]);
  });

  it("un mot qui commence au raccord appartient au passage suivant", () => {
    expect(motsAvecPrise([mot("trois", 2, 2.4)], gardes)[0].priseSec).toBe(10);
  });

  it("sans passage gardé : aucun instant inventé", () => {
    const mots = [mot("un", 0.5, 0.9)];
    expect(motsAvecPrise(mots, [])).toEqual(mots);
  });
});

describe("D-16b · les modèles du lot 7 font aussi suivre les sous-titres", () => {
  it.each(FICHES_FACE_CAMERA.map((f) => [f.id, f] as const))("%s : la même ligne qu'un des 26 posé à la même place", (id, f) => {
    const jumeau = CATALOGUE_V4.find((x) => "gabarit" in x && x.descente === f.descente && x.sousTitres === f.sousTitres)!;
    const recu = lignesSousPlaquettes([el(id, 1, 3)], 62);
    expect(recu.lignes).toHaveLength(1);
    expect(recu).toEqual(lignesSousPlaquettes([el(jumeau.id, 1, 3)], 62));
  });

  it("une scène : la même ligne que la carte à cocher", () => {
    expect(lignesSousPlaquettes([el("scene-inventee", 1, 3)], 62)).toEqual(lignesSousPlaquettes([el("CarteChecklist", 1, 3)], 62));
  });
});
