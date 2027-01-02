/** Fiche D-24b (étapes 1 à 3) : coupes et plans dits au chat, parties pures. Aucun réseau, aucun appel Claude. */
import { describe, expect, it } from "vitest";
import type { PlanCamera } from "@/briques/realisation";
import type { PisteVisage } from "@/briques/realisation/piste";
import { entreesFacecamVides as facecamVide } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";
import { reglagesMonteurVides, type EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { appliquerMontage, choixSerreRefuses, coupeDuMoment, plansAvecChoix } from "@/moteurs/montage-facecam/monteur/coupes-et-plans";
import { SCHEMAS_MONTAGE, SCHEMAS_OPERATION } from "@/moteurs/montage-facecam/monteur/operations";
import { motsPourMonteur, coupesActives } from "@/moteurs/montage-facecam/monteur/temps";

/** Des mots d'une demi-seconde, séparés de 0,1 s ; « | » : un blanc d'une seconde. */
function prise(texte: string): MotHorodate[] {
  let t = 0;
  return texte.split(" ").flatMap((mot) => {
    if (mot === "|") {
      t += 1;
      return [];
    }
    const m = { mot, debutSec: +t.toFixed(3), finSec: +(t + 0.5).toFixed(3) };
    t += 0.6;
    return [m];
  });
}

// Mots 0 à 3 : première prise (0 - 2,3 s). Mots 4 à 7 : reprise (2,4 - 4,7 s).
const MOTS = prise("nous préparons votre devis. nous préparons votre devis. merci beaucoup");
const DUREE = 12;

function etat(coupes: Partial<EtatMonteur["facecam"]["coupes"]> = {}): EtatMonteur {
  const facecam = facecamVide();
  return { facecam: { ...facecam, coupes: { ...facecam.coupes, ...coupes } }, reglages: reglagesMonteurVides() };
}
const reprise = () => etat({ auto: [{ id: "r1", type: "reprise", debutSec: 0, finSec: 2.35 }] });
const silence = () => etat({ auto: [{ id: "s1", type: "silence", debutSec: 5.95, finSec: 7.4 }] });

const plan = (debut: number, fin: number, taille: 100 | 115, ouverture: PlanCamera["ouverture"]): PlanCamera => ({
  debutSec: debut, finSec: fin, priseDebutSec: debut, priseFinSec: fin, taille, ouverture, yeuxHauteur: 0.34,
  cadre: taille === 100 ? { x: 0, y: 0, largeur: 1080, hauteur: 1920 } : { x: 70, y: 84, largeur: 940, hauteur: 1670 },
});
const PLANS = [plan(0, 2.4, 100, "debut"), plan(2.4, 4.8, 115, "punch-in"), plan(4.8, 12, 100, "coupe")];
const X = { motsPrise: MOTS, dureePriseSec: DUREE, plans: PLANS };
const SOURCE = { largeur: 1080, hauteur: 1920 };
const piste = (boite: [number, number, number, number]): PisteVisage => ({
  version: 1, largeurSource: 1080, hauteurSource: 1920, imagesParSec: 10, visageTrouvePct: 100,
  echantillons: Array.from({ length: 120 }, (_, i) => ({ t: i / 10, yeuxX: 0.5, yeuxY: 0.34, boite, bouche: 0, confiance: 1 })),
});
const actives = (e: EtatMonteur) => coupesActives(e.facecam, e.reglages.coupesDemandees);

describe("D-24b · les cinq opérations, à part", () => {
  it("elles ne sont pas dans la liste envoyée à Claude", () => {
    const types = SCHEMAS_MONTAGE.map((s) => s.shape.type.value);
    expect(types).toEqual(["decalerCoupe", "autrePrise", "laisserRespirer", "imposerPlan", "retirerChangement"]);
    expect(SCHEMAS_OPERATION.map((s) => s.shape.type.value as string).filter((t) => (types as string[]).includes(t))).toEqual([]);
  });
  it("un décalage de plus d'une demi-seconde est hors schéma", () => {
    expect(SCHEMAS_MONTAGE[0].safeParse({ type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: 2 }).success).toBe(false);
  });
});

describe("D-24b · la coupe dont on parle", () => {
  const mots = (e: EtatMonteur) => motsPourMonteur(MOTS, actives(e));
  it("la coupe la plus proche, à 2 s près, en temps de la vidéo montée", () => {
    const e = etat({ auto: [{ id: "r1", type: "reprise", debutSec: 0, finSec: 2.35 }, { id: "s1", type: "silence", debutSec: 5.95, finSec: 7.4 }] });
    // s1 tombe à 5,95 - 2,35 = 3,6 s du montage.
    expect(coupeDuMoment(e, { instantSec: 4, mots: mots(e) })).toBe("s1");
    expect(coupeDuMoment(e, { instantSec: 1, mots: mots(e) })).toBe("r1");
    expect(coupeDuMoment(e, { instantSec: 20, mots: mots(e) })).toBeNull();
    expect(coupeDuMoment(e, { mots: mots(e) })).toBeNull();
  });
  it("un passage gardé n'est pas une coupe", () => {
    const e = etat({ auto: [{ id: "s1", type: "silence", debutSec: 5.95, finSec: 7.4 }], retablies: ["s1"] });
    expect(coupeDuMoment(e, { instantSec: 6, mots: mots(e) })).toBeNull();
  });
});

describe("D-24b · les coupes", () => {
  it("« l'autre prise » : la première phrase revient, la seconde s'en va", () => {
    const r = appliquerMontage(reprise(), [{ type: "autrePrise", coupeId: "r1" }], X);
    expect(r.refus).toEqual([]);
    expect(r.faits).toEqual(["Je prends l'autre prise."]);
    expect(actives(r.etat)[0].debutSec).toBeGreaterThan(2);
  });
  it("sans autre prise : refus, rien ne change", () => {
    const e = etat({ auto: [{ id: "r1", type: "reprise", debutSec: 5.95, finSec: 7.4 }] });
    const r = appliquerMontage(e, [{ type: "autrePrise", coupeId: "r1" }], X);
    expect(r.refus).toEqual(["Je n'ai pas trouvé l'autre prise de cette phrase."]);
    expect(r.faits).toEqual([]);
    expect(r.etat).toBe(e);
  });
  it("décaler après « l'autre prise » ne la défait pas", () => {
    const r = appliquerMontage(reprise(), [{ type: "autrePrise", coupeId: "r1" }, { type: "decalerCoupe", coupeId: "r1", bord: "debut", secondes: 0.2 }], X);
    expect(r.refus).toEqual([expect.stringContaining("l'autre prise")]);
    expect(actives(r.etat)[0].debutSec).toBeGreaterThan(2);
  });
  it("un décalage au milieu d'un mot : le refus est dit tel quel", () => {
    const e = silence();
    const r = appliquerMontage(e, [{ type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: -0.3 }], X);
    expect(r.refus).toEqual(["Ce décalage couperait un mot."]);
    expect(r.etat).toBe(e);
  });
  it("un décalage possible est fait et dit", () => {
    const r = appliquerMontage(silence(), [{ type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: 0.2 }], X);
    expect(r.faits).toEqual(["Coupe décalée de 0,2 s plus tard."]);
    expect(actives(r.etat)[0].debutSec).toBeCloseTo(6.15);
  });
  it("« laisser respirer » rend une partie du blanc ; un refus n'arrête pas la suite", () => {
    const r = appliquerMontage(silence(), [{ type: "autrePrise", coupeId: "s1" }, { type: "laisserRespirer", coupeId: "s1" }], X);
    expect(r.refus).toEqual(["Seule une phrase reprise a une autre prise."]);
    expect(r.faits).toEqual(["J'ai remis une respiration."]);
    expect(actives(r.etat)[0].debutSec).toBeCloseTo(6.05);
    expect(actives(r.etat)[0].finSec).toBeCloseTo(7.3);
  });
  it("décaler un passage pas coupé ne le coupe pas", () => {
    const e = etat({ auto: [{ id: "s1", type: "silence", debutSec: 5.95, finSec: 7.4 }], retablies: ["s1"] });
    const r = appliquerMontage(e, [{ type: "decalerCoupe", coupeId: "s1", bord: "debut", secondes: 0.2 }], X);
    expect(r.refus).toEqual(["Ce passage n'est pas coupé."]);
    expect(r.etat).toBe(e);
  });
});

describe("D-24b · les plans", () => {
  const choix = (e: EtatMonteur) => (e.reglages as { plansChoisis?: unknown }).plansChoisis;

  it("sans les plans de la version : dit, rien ne change", () => {
    const e = etat();
    const r = appliquerMontage(e, [{ type: "imposerPlan", debutMot: 5, plan: "large" }], { ...X, plans: null });
    expect(r.refus).toEqual(["Je ne connais pas les plans de cette version."]);
    expect(r.etat).toBe(e);
  });
  it("le plan choisi est gardé en secondes de la prise, le dernier gagne", () => {
    const r = appliquerMontage(etat(), [{ type: "imposerPlan", debutMot: 5, plan: "serre" }, { type: "imposerPlan", debutMot: 6, plan: "large" }], X);
    expect(choix(r.etat)).toEqual([{ priseDebutSec: 2.4, priseFinSec: 4.8, plan: "large" }]);
    expect(plansAvecChoix(PLANS, r.etat, { source: SOURCE, tailleMaxPct: 130 })[1].taille).toBe(100);
  });
  it("aucun choix : le même tableau repart", () => {
    expect(plansAvecChoix(PLANS, etat(), { source: SOURCE, tailleMaxPct: 130 })).toBe(PLANS);
  });
  it("le plan choisi ne glisse pas quand une coupe remise avant change les rangs", () => {
    const r = appliquerMontage(etat(), [{ type: "imposerPlan", debutMot: 5, plan: "large" }], X);
    const plusTard = [plan(0, 1, 115, "debut"), plan(1, 2.4, 100, "coupe"), ...PLANS.slice(1)];
    const sortie = plansAvecChoix(plusTard, r.etat, { source: SOURCE, tailleMaxPct: 130 });
    expect(sortie.map((p) => p.taille)).toEqual([115, 100, 100, 100]);
  });
  it("un passage coupé depuis : le choix est ignoré, et gardé", () => {
    const r = appliquerMontage(etat(), [{ type: "imposerPlan", debutMot: 5, plan: "large" }], X);
    const sansLui = [PLANS[0], PLANS[2]];
    expect(plansAvecChoix(sansLui, r.etat, { source: SOURCE, tailleMaxPct: 130 })).toEqual(sansLui);
    expect(choix(r.etat)).toHaveLength(1);
  });
  it("plan serré qui garde le visage : serré", () => {
    const r = appliquerMontage(etat(), [{ type: "imposerPlan", debutMot: 1, plan: "serre" }], X);
    const o = { source: SOURCE, piste: piste([0.35, 0.28, 0.3, 0.2]), tailleMaxPct: 115 as const };
    expect(plansAvecChoix(PLANS, r.etat, o)[0].taille).toBe(115);
    expect(choixSerreRefuses(PLANS, r.etat, o)).toEqual([]);
  });
  it("plan serré qui couperait le visage, ou visage inconnu : large gardé, et on le sait", () => {
    const r = appliquerMontage(etat(), [{ type: "imposerPlan", debutMot: 1, plan: "serre" }], X);
    for (const p of [piste([0.02, 0.28, 0.9, 0.2]), null]) {
      const o = { source: SOURCE, piste: p, tailleMaxPct: 115 as const };
      expect(plansAvecChoix(PLANS, r.etat, o)[0].taille).toBe(100);
      expect(choixSerreRefuses(PLANS, r.etat, o)).toEqual([{ priseDebutSec: 0, priseFinSec: 2.4, plan: "serre" }]);
    }
  });
  it("plan imposé puis changement retiré : le cadre du plan d'avant", () => {
    const r = appliquerMontage(etat(), [{ type: "retirerChangement", debutMot: 5 }], X);
    const sortie = plansAvecChoix(PLANS, r.etat, { source: SOURCE, tailleMaxPct: 130 });
    expect(sortie[1].taille).toBe(100);
    expect(sortie[1].cadre).toEqual(PLANS[0].cadre);
    expect(r.faits).toEqual(["J'ai retiré ce changement de plan."]);
  });
  it("un changement qui cache une coupe se garde", () => {
    const e = etat();
    const r = appliquerMontage(e, [{ type: "retirerChangement", debutMot: 8 }], X);
    expect(r.refus).toEqual(["Ce changement de plan cache une coupe : je le garde."]);
    expect(r.etat).toBe(e);
  });
  it("au début de la vidéo, il n'y a pas de changement", () => {
    expect(appliquerMontage(etat(), [{ type: "retirerChangement", debutMot: 0 }], X).refus).toEqual(["Il n'y a pas de changement de plan à cet endroit."]);
  });
});

describe("D-24b · « retirer » ne coupe pas le visage", () => {
  const SERRE_PUIS_LARGE = [plan(0, 2.4, 115, "debut"), plan(2.4, 4.8, 100, "punch-in"), plan(4.8, 12, 100, "coupe")];
  const retirer = () => appliquerMontage(etat(), [{ type: "retirerChangement", debutMot: 5 }], { ...X, plans: SERRE_PUIS_LARGE });

  it("le cadre serré d'avant couperait le visage déplacé : le plan est gardé, et on le sait", () => {
    const e = retirer().etat;
    const o = { source: SOURCE, piste: piste([0.7, 0.28, 0.29, 0.2]), tailleMaxPct: 115 as const };
    expect(plansAvecChoix(SERRE_PUIS_LARGE, e, o)[1]).toEqual(SERRE_PUIS_LARGE[1]);
    expect(choixSerreRefuses(SERRE_PUIS_LARGE, e, o)).toEqual([{ priseDebutSec: 2.4, priseFinSec: 4.8, plan: "continuer" }]);
  });
  it("visage au centre : le cadre d'avant est repris", () => {
    const o = { source: SOURCE, piste: piste([0.35, 0.28, 0.3, 0.2]), tailleMaxPct: 115 as const };
    expect(plansAvecChoix(SERRE_PUIS_LARGE, retirer().etat, o)[1].cadre).toEqual(SERRE_PUIS_LARGE[0].cadre);
    expect(choixSerreRefuses(SERRE_PUIS_LARGE, retirer().etat, o)).toEqual([]);
  });
  it("deux plans de même taille et même cadre : rien à retirer", () => {
    const pareils = [plan(0, 2.4, 100, "debut"), plan(2.4, 4.8, 100, "punch-in")];
    const e = etat();
    const r = appliquerMontage(e, [{ type: "retirerChangement", debutMot: 5 }], { ...X, plans: pareils });
    expect(r.faits).toEqual([]);
    expect(r.refus).toEqual(["Il n'y a pas de changement de plan à cet endroit."]);
    expect(r.etat).toBe(e);
  });
});

describe("D-24b · « J'ai retiré » n'est pas dit avant un refus", () => {
  // Le visage sort du cadre serré du plan d'avant : « retirer » reprendrait ce cadre et le couperait.
  const visage = { source: SOURCE, tailleMaxPct: 115 as const, piste: piste([0.75, 0.2, 0.24, 0.3]) };
  const plans = [plan(0, 2.4, 115, "debut"), plan(2.4, 4.8, 100, "punch-in"), plan(4.8, 12, 100, "coupe")];
  const ops = [{ type: "retirerChangement" as const, debutMot: 5 }];

  it("refusé : la seule phrase est le refus, rien n'est rangé", () => {
    const depart = etat();
    const r = appliquerMontage(depart, ops, { ...X, plans, visage });
    expect(r.faits).toEqual([]);
    expect(r.refus).toEqual(["Le visage serait coupé : je garde le plan large."]);
    expect(r.etat).toBe(depart);
  });
  it("visage au centre : fait", () => {
    const r = appliquerMontage(etat(), ops, { ...X, plans, visage: { ...visage, piste: piste([0.35, 0.2, 0.3, 0.3]) } });
    expect(r.faits).toEqual(["J'ai retiré ce changement de plan."]);
    expect(r.refus).toEqual([]);
  });
});
