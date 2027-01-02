/** C-12 · un choix de plan s'accroche à la PRISE, pas à un rang. PUR. */
import { describe, expect, it } from "vitest";
import { realiser, type PlanCamera } from "@/briques/realisation";
import { imposerPlan, rejouerChoixPlans, retirerChangement } from "@/briques/realisation/plans-imposes";
import type { MotHorodate } from "@/domaine/types";

const source = { largeur: 3840, hauteur: 2160 };
const MOTS: MotHorodate[] = Array.from({ length: 60 }, (_, i) => ({ mot: "mot", debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const plans = (gardes = [{ debutSec: 0, finSec: 14 }, { debutSec: 15, finSec: 29 }]) => realiser({ gardes, mots: MOTS, source }).plans;
const recouvre = (p: PlanCamera, c: { priseDebutSec: number; priseFinSec: number }) => Math.min(p.priseFinSec, c.priseFinSec) - Math.max(p.priseDebutSec, c.priseDebutSec);

describe("C-12 · choix imposés", () => {
  it("imposer un plan : le passage de la prise ; un rang inconnu : rien", () => {
    const p = plans();
    expect(imposerPlan(p, 2, "serre")).toEqual({ priseDebutSec: p[2].priseDebutSec, priseFinSec: p[2].priseFinSec, plan: "serre" });
    expect(imposerPlan(p, 99, "large")).toBeNull();
  });

  it("retirer un changement : jamais le premier plan ni un plan qui s'ouvre sur une coupe", () => {
    const p = plans();
    const coupe = p.findIndex((x) => x.ouverture === "coupe");
    const ajoute = p.findIndex((x) => x.ouverture === "punch-in");
    expect(retirerChangement(p, 0)).toBeNull();
    expect(retirerChangement(p, coupe)).toBeNull();
    expect(retirerChangement(p, ajoute)).toMatchObject({ plan: "continuer", priseDebutSec: p[ajoute].priseDebutSec });
    const r = rejouerChoixPlans(p, [retirerChangement(p, ajoute)!], { source, tailleSerree: 115 });
    expect([r[ajoute].taille, r[ajoute].cadre]).toEqual([p[ajoute - 1].taille, p[ajoute - 1].cadre]);
  });

  it("une coupe remise avant : même passage, même plan ; choix retiré : les plans d'avant", () => {
    const avant = plans();
    const i = avant.findIndex((x) => x.priseDebutSec > 18 && x.ouverture === "punch-in");
    const voulu = avant[i].taille === 100 ? ("serre" as const) : ("large" as const);
    const choix = imposerPlan(avant, i, voulu)!;
    const apres = plans([{ debutSec: 0, finSec: 5 }, { debutSec: 6, finSec: 14 }, { debutSec: 15, finSec: 29 }]);
    const r = rejouerChoixPlans(apres, [choix], { source, tailleSerree: 115 });
    const vise = r.filter((x) => recouvre(x, choix) >= (choix.priseFinSec - choix.priseDebutSec) / 2);
    expect(vise).toHaveLength(1);
    expect(vise[0].taille).toBe(voulu === "serre" ? 115 : 100);
    expect(rejouerChoixPlans(apres, [], { source, tailleSerree: 115 })).toEqual(apres);
  });

  it("un choix orphelin est ignoré ; « serré » refusé par la prise : la taille la plus serrée permise", () => {
    const p = plans();
    expect(rejouerChoixPlans(p, [{ priseDebutSec: 100, priseFinSec: 103, plan: "large" }], { source, tailleSerree: 115 })).toEqual(p);
    const petite = { largeur: 1920, hauteur: 1080 };
    const r = rejouerChoixPlans(p, [imposerPlan(p, 0, "serre")!], { source: petite, tailleSerree: 130 });
    expect(r[0].taille).toBe(115);
    expect(rejouerChoixPlans(p, [imposerPlan(p, 0, "serre")!], { source, tailleSerree: 130 })[0].taille).toBe(130);
  });
});
