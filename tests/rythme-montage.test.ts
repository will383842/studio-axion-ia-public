/** Fiche X-35 : le rythme, chiffré à la lecture. Module pur, sans réseau. */
import { describe, expect, it } from "vitest";
import { lireVerites } from "../outils/banc-coupes/mesurer";
import { calculerCoupes } from "@/briques/coupes";
import { ELEMENT_MIN_SEC, SANS_CHANGEMENT_MAX_SEC } from "@/briques/dosage-motion/budgets";
import { realiser, type EntreeRealisation } from "@/briques/realisation";
import { DENSITES_PLANS, type DensitePlans } from "@/briques/realisation/mots-forts";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { ecartsDeRythme } from "@/domaine/rythme-montage";
import { rythmeFacecam } from "@/moteurs/montage-facecam/rythme";
import type { CommandeFabrication } from "@/domaine/types";

const CADRE_A = { x: 0, y: 0, largeur: 100, hauteur: 100 };
const CADRE_B = { x: 5, y: 5, largeur: 90, hauteur: 90 };
const plan = (debutSec: number, finSec: number, cadre = CADRE_A) => ({ debutSec, finSec, cadre });
const carte = (debutSec: number, finSec: number, etat: "pose" | "rate" = "pose", id = "c") => ({ sorte: "carte" as const, id, debutSec, finSec, etat });
/** Un sous-titre ne change rien à l'image au sens du rythme : la version « retient » un élément, sans plus. */
const TITRES = { sorte: "sous-titres" as const, id: "st", debutSec: 0, etat: "pose" as const };

type Entree = Parameters<typeof ecartsDeRythme>[0];
const entree = (plus: Partial<Entree> = {}): Entree => ({ plans: [plan(0, 12)], gardes: [{ debutSec: 0, finSec: 12 }], elements: [TITRES], niveau: "equilibre", densite: null, unSeulPlan: false, ...plus });

describe("X-35 · les seuils", () => {
  it("une table par niveau et une durée mini", () => {
    expect(SANS_CHANGEMENT_MAX_SEC).toEqual({ aucun: 10, sobre: 9, equilibre: 8, dynamique: 7 });
    expect(ELEMENT_MIN_SEC).toBe(1.5);
  });
});

describe("X-35 · ecartsDeRythme", () => {
  it("12 s sans changement, à chaque niveau : un écart aux bons instants", () => {
    for (const niveau of ["aucun", "sobre", "equilibre", "dynamique"] as const) {
      expect(ecartsDeRythme(entree({ niveau }))).toEqual([{ sorte: "sans-changement", debutSec: 0, finSec: 12 }]);
    }
  });

  it("12 s sans changement et une carte de 0,8 s : deux écarts", () => {
    const e = ecartsDeRythme(entree({ plans: [plan(0, 16)], gardes: [{ debutSec: 0, finSec: 16 }], elements: [carte(12, 12.8)] }));
    expect(e).toEqual([
      { sorte: "sans-changement", debutSec: 0, finSec: 12 },
      { sorte: "trop-court", debutSec: 12, finSec: 12.8, id: "c" },
    ]);
  });

  it("une carte ratée n'interrompt pas le trou", () => {
    expect(ecartsDeRythme(entree({ elements: [carte(5, 6, "rate")] }))).toEqual([{ sorte: "sans-changement", debutSec: 0, finSec: 12 }]);
  });

  it("une coupe au même cadre, au milieu de 12 s : aucun trou (instants du montage, pas de la prise)", () => {
    expect(ecartsDeRythme(entree({ gardes: [{ debutSec: 3, finSec: 9 }, { debutSec: 30, finSec: 36 }] }))).toEqual([]);
  });

  it("un cadre différent compte ; le même cadre sans coupe ne compte pas", () => {
    expect(ecartsDeRythme(entree({ plans: [plan(0, 6), plan(6, 12, CADRE_B)] }))).toEqual([]);
    expect(ecartsDeRythme(entree({ plans: [plan(0, 6), plan(6, 12)] }))).toHaveLength(1);
  });

  it("« Un seul plan » : aucun trou dit ; la carte courte, oui", () => {
    expect(ecartsDeRythme(entree({ unSeulPlan: true, plans: [plan(0, 30)], gardes: [{ debutSec: 0, finSec: 30 }], elements: [carte(12, 12.8)] }))).toEqual([{ sorte: "trop-court", debutSec: 12, finSec: 12.8, id: "c" }]);
  });

  it("le maximum de la densité, plus une seconde, est lu : le changer change le seuil", () => {
    const x = entree({ niveau: "dynamique", densite: "normal", plans: [plan(0, 7)], gardes: [{ debutSec: 0, finSec: 7 }] });
    expect(ecartsDeRythme({ ...x, plans: [plan(0, 7.5)], gardes: [{ debutSec: 0, finSec: 7.5 }] })).toHaveLength(1);
    expect(ecartsDeRythme(x)).toEqual([]);
    const avant = DENSITES_PLANS.normal.max;
    try {
      DENSITES_PLANS.normal.max = 20;
      expect(ecartsDeRythme(entree({ densite: "normal" }))).toEqual([]);
    } finally {
      DENSITES_PLANS.normal.max = avant;
    }
  });

  it("sans de quoi le dire : null", () => {
    for (const plus of [{ plans: [] }, { elements: [] }, { plans: undefined }, { elements: undefined }, { plans: [{ debutSec: Number.NaN, finSec: 2 }] }]) {
      expect(ecartsDeRythme(entree(plus as unknown as Partial<Entree>))).toBeNull();
    }
  });

  it("deux cartes courtes qui se touchent : un seul écart, qui ne ment pas sur la durée", () => {
    const e = ecartsDeRythme(entree({ unSeulPlan: true, elements: [carte(2, 3, "pose", "a"), carte(3, 3.8, "pose", "b")] }));
    expect(e).toEqual([{ sorte: "trop-court", debutSec: 3, finSec: 3.8, id: "b" }]);
  });

  it("cinq au plus, les plus longs, rangés dans l'ordre", () => {
    // Des trous de 9, 15, 10, 14, 11, 13 et 12 s, séparés par des coupes.
    const durees = [9, 15, 10, 14, 11, 13, 12];
    let t = 0;
    const gardes = durees.map((d) => ({ debutSec: (t += 100), finSec: t + d }));
    const total = durees.reduce((s, d) => s + d, 0);
    const e = ecartsDeRythme(entree({ plans: [plan(0, total)], gardes }))!;
    expect(e.map((x) => x.finSec - x.debutSec)).toEqual([15, 14, 11, 13, 12]);
  });

  it("un effet de 1,2 s (durée d'une transition) n'est pas dit trop court, et il coupe toujours un trou", () => {
    const effet = { sorte: "effet" as const, id: "e", debutSec: 5.4, finSec: 6.6, etat: "pose" as const };
    expect(ecartsDeRythme(entree({ elements: [effet] }))).toEqual([]);
  });

  it("les 12 prises du banc, aux trois densités : aucun écart sur un montage sans incident", async () => {
    const prises = lireVerites();
    expect(prises).toHaveLength(12);
    let total = 0;
    for (const p of prises) {
      const mots = p.mots.map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec }));
      const gardes: EntreeRealisation["gardes"] = [];
      let debutSec = 0;
      for (const c of calculerCoupes({ mots, dureeSec: p.dureeSec }).coupes.sort((a, b) => a.debutSec - b.debutSec)) {
        if (c.debutSec > debutSec) gardes.push({ debutSec, finSec: c.debutSec });
        debutSec = Math.max(debutSec, c.finSec);
      }
      if (p.dureeSec > debutSec) gardes.push({ debutSec, finSec: p.dureeSec });
      for (const densite of ["calme", "normal", "vif"] as DensitePlans[]) {
        const style = { ...structuredClone(STYLE_NEUTRE), plans: { ...STYLE_NEUTRE.plans, auBonMoment: true, densite } };
        const commande = { dosageMotion: { cran: "equilibre", choisiPar: "video" }, styles: { styleVerrouille: style }, script: { blocs: [], texteComplet: "" }, plans: [] } as unknown as CommandeFabrication;
        const rythme = await rythmeFacecam(commande, mots, gardes.reduce((s, g) => s + g.finSec - g.debutSec, 0), "9:16", { lire: async () => ({}) });
        const { plans } = realiser({ gardes, mots, source: { largeur: 3840, hauteur: 2160 }, rythme: rythme.rythmeRealisation, regles: rythme.plans! });
        const ecarts = ecartsDeRythme({ plans, gardes, elements: [TITRES], niveau: "equilibre", densite, unSeulPlan: false });
        expect(ecarts, `${p.nom} ${densite}`).not.toBeNull();
        total += ecarts!.length;
      }
    }
    expect(total).toBe(0);
  });
});
