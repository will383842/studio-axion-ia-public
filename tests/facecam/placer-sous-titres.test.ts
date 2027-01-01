/**
 * Fiche D-04 : le calcul de la hauteur des sous-titres. Visages dessinés en nombres (aucune image) : la bouche reste
 * toujours visible, et la ligne ne descend jamais sous les boutons des réseaux.
 */
import { describe, expect, it } from "vitest";
import {
  CADRAGE_FORMATS,
  DIMENSIONS_FACECAM,
  hauteurLettrePx,
  plans916PourControle,
  plansDuFormat,
  positionSousTitresFormat,
  RATIOS_FACECAM,
  type PlanFormat,
  type RatioFacecam,
} from "@/briques/formats-facecam";
import { lignesParPlan, MARGE_MENTON_PCT, partageVertical, placerSousTitres, type VisageImage } from "@/briques/formats-facecam/placer-sous-titres";
import { cadrePour, type PlanCamera, type TaillePlan } from "@/briques/realisation";
import { zoneTexte } from "@/reseaux/zone-texte";

const SOURCE = { largeur: 3840, hauteur: 2160 };
const VISAGES = { normal: { yeux: 0.34, hauteur: 0.27 }, bas: { yeux: 0.38, hauteur: 0.27 }, gros: { yeux: 0.34, hauteur: 0.4 } };
type Nom = keyof typeof VISAGES;

const demiPct = (ratio: RatioFacecam, echelle = 1) => (0.6 * hauteurLettrePx(ratio) * echelle * 100) / DIMENSIONS_FACECAM[ratio].hauteur;
const limite = (ratio: RatioFacecam, echelle = 1) => 100 - zoneTexte(ratio).bas - demiPct(ratio, echelle);

/** Un plan du 9:16 tel que la réalisation le poserait pour ce visage et cette taille. */
function plan916(nom: Nom, taille: TaillePlan, debutSec: number, finSec: number): PlanCamera {
  const v = VISAGES[nom];
  // Le cadre du 9:16 est celui de la réalisation, pas celui des déclinaisons.
  const f = cadrePour(taille, { yeuxX: 0.5, yeuxY: v.yeux }, SOURCE, 1080 / 1920);
  return { debutSec, finSec, priseDebutSec: debutSec, priseFinSec: finSec, taille, cadre: f.cadre, yeuxHauteur: f.yeuxHauteur, ouverture: "coupe" } as unknown as PlanCamera;
}

/** Le même plan avec l'ovale à la taille voulue (le visage supposé est toujours « normal »). */
function plan(nom: Nom, taille: TaillePlan, debutSec = 0, finSec = 4, ratio: RatioFacecam = "9:16"): PlanFormat {
  const p = plan916(nom, taille, debutSec, finSec);
  const [f] = ratio === "9:16" ? plans916PourControle([p], SOURCE) : plansDuFormat(ratio, [p], SOURCE);
  const k = VISAGES[nom].hauteur / CADRAGE_FORMATS.hauteurVisageParDefaut;
  return { ...f, visage: [f.visage[0], f.visage[1], f.visage[2] * k, f.visage[3] * k] };
}

const image = (p: PlanFormat): VisageImage => ({
  bouchePct: (p.yeuxHauteur + CADRAGE_FORMATS.boucheSousYeux * p.visage[3]) * 100,
  mentonPct: (p.yeuxHauteur + CADRAGE_FORMATS.mentonSousYeux * p.visage[3]) * 100,
  cheveuxPct: (p.visage[1] - 0.12 * p.visage[3]) * 100,
});

const groupe = (debutSec: number, finSec: number) => ({ debutSec, finSec });

describe("D-04 : placerSousTitres", () => {
  it("la marge sous le menton est de 3 %", () => expect(MARGE_MENTON_PCT).toBe(3));

  it("visage normal : tient, à la position d'aujourd'hui ou juste sous le menton", () => {
    for (const taille of [100, 115, 130] as const) {
      const v = image(plan("normal", taille));
      const r = placerSousTitres("9:16", v, "bas");
      expect(r, String(taille)).toMatchObject({ echelle: 1, tient: true });
      expect(r.centrePct - demiPct("9:16")).toBeGreaterThanOrEqual(v.mentonPct + MARGE_MENTON_PCT);
    }
  });

  it("gros visage au plan 100 : la ligne descend sous le menton et tient", () => {
    const v = { bouchePct: 48, mentonPct: 57.2, cheveuxPct: 12 };
    expect(placerSousTitres("9:16", v, "bas")).toEqual({ centrePct: 62.4, echelle: 1, tient: true });
  });

  it("gros visage au plan 115 : ne tient pas, la ligne reste à la limite et sous la bouche", () => {
    const v = { bouchePct: 51, mentonPct: 60.7, cheveuxPct: 8 };
    const r = placerSousTitres("9:16", v, "bas");
    expect(r).toEqual({ centrePct: 62.8, echelle: 1, tient: false, raison: "menton" });
    expect(r.centrePct - demiPct("9:16")).toBeGreaterThanOrEqual(v.bouchePct + 1);
  });

  it("visage bas au plan 130 : ne tient pas, la ligne reste à la limite et la raison est « menton »", () => {
    // Les yeux posés à 38 % de l'image finale (ligne « bas » du tableau).
    const v = image({ ...plan("normal", 130), yeuxHauteur: 0.38 });
    expect(v.mentonPct).toBeCloseTo(58.4, 1);
    expect(placerSousTitres("9:16", v, "bas")).toEqual({ centrePct: 62.8, echelle: 1, tient: false, raison: "menton" });
  });

  it("lettre à 85 % quand elle suffit, jamais sous 48 px sur 1 080 de large", () => {
    const v = { bouchePct: 50, mentonPct: 57.8, cheveuxPct: 10 };
    const r = placerSousTitres("9:16", v, "bas");
    expect(r).toMatchObject({ echelle: 0.85, tient: true });
    expect(r.centrePct).toBeLessThanOrEqual(limite("9:16", 0.85));
    for (const ratio of RATIOS_FACECAM) expect((hauteurLettrePx(ratio) * 0.85 * 1080) / Math.min(DIMENSIONS_FACECAM[ratio].largeur, 1080)).toBeGreaterThanOrEqual(48);
  });

  it("bouche trop basse : au-dessus des cheveux si la zone le permet", () => {
    const v = { bouchePct: 66, mentonPct: 75, cheveuxPct: 30 };
    const r = placerSousTitres("9:16", v, "bas");
    expect(r).toMatchObject({ echelle: 1, tient: true });
    expect(r.centrePct + demiPct("9:16")).toBeLessThanOrEqual(v.cheveuxPct);
    expect(r.centrePct - demiPct("9:16")).toBeGreaterThanOrEqual(zoneTexte("9:16").haut);
  });

  it("ni sous la bouche ni au-dessus des cheveux : à la limite, raison « bouche »", () => {
    expect(placerSousTitres("9:16", { bouchePct: 66, mentonPct: 75, cheveuxPct: 10 }, "bas")).toEqual({ centrePct: 62.8, echelle: 1, tient: false, raison: "bouche" });
  });

  it("visage introuvable : la position d'aujourd'hui, sans alerte inventée", () => {
    for (const ratio of RATIOS_FACECAM) expect(placerSousTitres(ratio, null, "bas")).toEqual({ centrePct: positionSousTitresFormat(ratio), echelle: 1, tient: true });
  });

  it("« milieu » part du centre habituel du format, sans suivre la bouche", () => {
    const v = { bouchePct: 55, mentonPct: 50, cheveuxPct: 10 };
    expect(placerSousTitres("9:16", v, "milieu").centrePct).toBe(positionSousTitresFormat("9:16"));
  });

  it("l'animation en bas de l'image ne change encore rien", () => {
    const v = { bouchePct: 45, mentonPct: 52, cheveuxPct: 12 };
    expect(placerSousTitres("9:16", v, "bas", { animationBas: true })).toEqual(placerSousTitres("9:16", v, "bas"));
  });

  it("tous les visages, tailles et formats : bouche visible, dans la zone, menton touché jamais passé sous silence", () => {
    for (const ratio of RATIOS_FACECAM)
      for (const nom of Object.keys(VISAGES) as Nom[])
        for (const taille of [100, 115, 130] as const) {
          const v = image(plan(nom, taille, 0, 4, ratio));
          const r = placerSousTitres(ratio, v, "bas");
          const demi = demiPct(ratio, r.echelle);
          const cas = `${ratio} ${nom} ${taille}`;
          expect(r.centrePct, cas).toBeLessThanOrEqual(limite(ratio, r.echelle));
          if (r.raison !== "bouche") expect(r.centrePct - demi >= v.bouchePct || r.centrePct + demi <= v.cheveuxPct, cas).toBe(true);
          if (r.tient) expect(r.centrePct - demi >= v.mentonPct || r.centrePct + demi <= v.cheveuxPct, cas).toBe(true);
        }
  });
});

describe("D-04 : lignesParPlan", () => {
  it("deux plans pareils : un seul passage", () => {
    const plans = [plan("normal", 100, 0, 2), plan("normal", 100, 2, 4)];
    const l = lignesParPlan("9:16", plans, [groupe(0, 1), groupe(1, 2), groupe(2.2, 3)], "bas");
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ debutSec: 0, finSec: 3, tient: true, echelle: 1 });
  });

  it("un groupe à cheval sur deux plans : une seule hauteur, celle du plan qui le couvre le plus", () => {
    const plans = [plan("normal", 100, 0, 2), plan("gros", 100, 2, 6)];
    const l = lignesParPlan("9:16", plans, [groupe(0, 1), groupe(1.5, 3.5)], "bas");
    expect(l.map((x) => [x.debutSec, x.finSec])).toEqual([
      [0, 1],
      [1.5, 3.5],
    ]);
    const seul = lignesParPlan("9:16", [plans[1]], [groupe(2, 3)], "bas");
    expect(l[1].centrePct).toBe(seul[0].centrePct);
  });

  it("un plan qui ne tient pas est dit, sans déplacer les autres", () => {
    const plans = [plan("normal", 100, 0, 2), plan("gros", 115, 2, 4)];
    const l = lignesParPlan("9:16", plans, [groupe(0, 2), groupe(2, 4)], "bas");
    expect(l.map((x) => x.tient)).toEqual([true, false]);
    // La lettre à 85 % ne ferait pas tenir le second : elle n'est pas prise.
    expect(l.map((x) => x.echelle)).toEqual([1, 1]);
  });

  it("lettre à 85 % pour toute la vidéo quand elle fait tenir tout ce qui ne tenait pas", () => {
    const presque = plan("normal", 100, 2, 4);
    // Menton à 57,8 % : ne tient qu'à 85 %.
    const serre: PlanFormat = { ...presque, yeuxHauteur: 0.578 - CADRAGE_FORMATS.mentonSousYeux * presque.visage[3] };
    const l = lignesParPlan("9:16", [plan("normal", 100, 0, 2), serre], [groupe(0, 2), groupe(2, 4)], "bas");
    expect(l.every((x) => x.echelle === 0.85 && x.tient)).toBe(true);
  });

  it("pas de lettre à 85 % si elle faisait descendre sur le menton un plan qui tient en pleine taille", () => {
    const pose = (p: PlanFormat, bouchePct: number, mentonPct: number, cheveuxPct: number): PlanFormat => {
      const h = (mentonPct - bouchePct) / 100 / (CADRAGE_FORMATS.mentonSousYeux - CADRAGE_FORMATS.boucheSousYeux);
      const yeuxHauteur = bouchePct / 100 - CADRAGE_FORMATS.boucheSousYeux * h;
      return { ...p, yeuxHauteur, visage: [p.visage[0], cheveuxPct / 100 + 0.12 * h, p.visage[2], h] };
    };
    // Le premier tient au-dessus des cheveux en pleine taille seulement ; le second ne tient qu'à 85 %.
    const premier = pose(plan("normal", 100, 0, 2), 60, 66, 30);
    const second = pose(plan("normal", 100, 2, 4), 50, 57.8, 10);
    const l = lignesParPlan("9:16", [premier, second], [groupe(0, 2), groupe(2, 4)], "bas");
    expect(l.map((x) => x.echelle)).toEqual([1, 1]);
    expect(l.map((x) => x.tient)).toEqual([true, false]);
  });

  it("sans plan ou sans groupe : aucun passage", () => {
    expect(lignesParPlan("9:16", [], [groupe(0, 1)], "bas")).toEqual([]);
    expect(lignesParPlan("9:16", [plan("normal", 100)], [], "bas")).toEqual([]);
    expect(lignesParPlan("9:16", [plan("normal", 100, 0, 1)], [groupe(5, 6)], "bas")).toEqual([]);
  });
});

describe("D-04 : partageVertical (9:16, carte en moitié haute)", () => {
  const H = 1920;
  const demiLigne = 0.6 * hauteurLettrePx("9:16");

  function partage(nom: Nom, taille: TaillePlan) {
    const p = plan(nom, taille);
    const yeux = { yeuxX: p.yeuxLargeur * 1080, yeuxY: p.yeuxHauteur * H };
    const tete = { haut: (p.visage[1] - 0.12 * p.visage[3]) * H, bas: (p.visage[1] + p.visage[3]) * H };
    return { ...partageVertical(yeux, tete), yeux, tete };
  }

  it("la ligne se pose juste sous la carte, à 52,6 %, et finit avant 65 %", () => {
    for (const nom of Object.keys(VISAGES) as Nom[])
      for (const taille of [100, 115, 130] as const) {
        const r = partage(nom, taille);
        const y = (r.centrePct / 100) * H;
        expect(r.centrePct).toBe(52.6);
        expect(y - demiLigne).toBeGreaterThanOrEqual(960);
        expect((y + demiLigne) / H).toBeLessThanOrEqual(0.65);
      }
  });

  it("la personne reste dans l'image : menton au-dessus du bas, yeux à 50 % de sa partie au plus", () => {
    for (const nom of Object.keys(VISAGES) as Nom[])
      for (const taille of [100, 115, 130] as const) {
        const r = partage(nom, taille);
        expect(r.tete.bas - r.sourceY, `${nom} ${taille}`).toBeLessThanOrEqual(960);
        expect(r.yeux.yeuxY - r.sourceY, `${nom} ${taille}`).toBeLessThanOrEqual(480 + 1);
      }
  });

  it("visage normal : les cheveux commencent sous la ligne ; gros visage serré : dit", () => {
    for (const taille of [100, 115, 130] as const) expect(partage("normal", taille).tient, String(taille)).toBe(true);
    expect(partage("gros", 115).tient).toBe(false);
  });
});
