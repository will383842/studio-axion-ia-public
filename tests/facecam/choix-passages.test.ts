/** B-11b : plusieurs choix de coupes sur un seul état (partie pure, pas encore branchée). */
import { describe, expect, it } from "vitest";
import { entreesFacecamVides, type CoupeFacecam } from "@/domaine/facecam";
import { recalerCoupesDemandees } from "@/briques/coupes";
import type { MotHorodate } from "@/domaine/types";
import type { EtatMonteur } from "@/moteurs/montage-facecam/monteur";
import { appliquerChoix, CHOIX_MAX, choisirPrise, decalerCoupe, passagesAVerifier, remettreRespiration, type ChoixPassage } from "@/moteurs/montage-facecam/monteur/choix-passages";
import { coupesActives, type CoupeDemandee } from "@/moteurs/montage-facecam/monteur/temps";

/** Un mot toutes les secondes, de t+0,1 à t+0,6 : blanc de 0,5 s entre deux. */
const MOTS: MotHorodate[] = Array.from({ length: 60 }, (_, i) => ({ mot: `mot${i}`, debutSec: i + 0.1, finSec: i + 0.6 }));
const DUREE = 60;
const coupe = (id: string, debutSec: number, finSec: number, plus: Partial<CoupeFacecam> = {}): CoupeFacecam => ({ id, type: "silence", debutSec, finSec, ...plus });

function etatDepart(): EtatMonteur {
  const facecam = entreesFacecamVides();
  facecam.coupes.auto = [coupe("a", 5.7, 6.05), coupe("b", 10.7, 11.05, { niveau: "probable", raisons: ["raccord-saut"] }), coupe("c", 20, 22, { type: "reprise" })];
  facecam.coupes.doutes = [coupe("d", 30.65, 31.05, { niveau: "doute", type: "hesitation" }), coupe("e", 3.65, 4.05, { niveau: "doute" })];
  return { facecam, reglages: { teinte: "neutre", son: { nettoyer: true, musique: null, volume: "normal", bruitages: [] }, coupesDemandees: [], cartesAutoRetirees: [], correctionsSousTitres: [], traces: [], cartesAuto: [] } };
}
const un = (etat: EtatMonteur, ...choix: ChoixPassage[]) => appliquerChoix(etat, choix, MOTS, DUREE);
const actives = (e: EtatMonteur) => coupesActives(e.facecam, e.reglages.coupesDemandees);
const passage = (e: EtatMonteur, id: string) => passagesAVerifier(e).find((p) => p.id === id)!;

describe("B-11b · la liste", () => {
  it("doutes, puis probables, puis sûres ; chacun par début", () => {
    expect(passagesAVerifier(etatDepart()).map((p) => [p.id, p.niveau, p.etat])).toEqual([
      ["e", "doute", "a-verifier"],
      ["d", "doute", "a-verifier"],
      ["b", "probable", "coupe"],
      ["a", "sur", "coupe"],
      ["c", "sur", "coupe"],
    ]);
  });

  it("sans aucun doute : vide", () => {
    const e = etatDepart();
    delete e.facecam.coupes.doutes;
    expect(passagesAVerifier(e)).toEqual([]);
  });
});

describe("B-11b · la table des choix", () => {
  it("garder une coupe du studio : rétablie ; la recouper : elle revient", () => {
    const r = un(etatDepart(), { id: "a", choix: "garder" });
    expect(r.etat.facecam.coupes.retablies).toEqual(["a"]);
    expect(r.change).toBe(true);
    expect(passage(r.etat, "a").etat).toBe("garde");
    const r2 = un(r.etat, { id: "a", choix: "couper" });
    expect(r2.etat.facecam.coupes.retablies).toEqual([]);
    expect(actives(r2.etat)).toEqual(actives(etatDepart()));
  });

  it("couper un doute : une demande exacte à ses bornes ; le garder ensuite la retire", () => {
    const r = un(etatDepart(), { id: "d", choix: "couper" });
    expect(r.etat.reglages.coupesDemandees).toEqual([{ id: "choix-d", coupeId: "d", debutSec: 30.65, finSec: 31.05, exacte: true }]);
    expect(passage(r.etat, "d").etat).toBe("coupe");
    const r2 = un(r.etat, { id: "d", choix: "garder" });
    expect(r2.etat.reglages.coupesDemandees).toEqual([]);
    expect(passage(r2.etat, "d").etat).toBe("garde");
  });

  it("garder un doute : retenu, sans changer le montage", () => {
    const r = un(etatDepart(), { id: "d", choix: "garder" });
    expect(r.change).toBe(false);
    expect(r.etat.facecam.coupes.retablies).toEqual(["d"]);
    expect(passage(r.etat, "d").etat).toBe("garde");
  });

  it("décaler une coupe du studio : un seul intervalle, aux nouvelles bornes exactes", () => {
    const r = un(etatDepart(), { id: "a", choix: "decaler", debutSec: 5.65, finSec: 6.08 });
    expect(r.refus).toEqual([]);
    expect(r.etat.facecam.coupes.retablies).toEqual(["a"]);
    expect(actives(r.etat)).toContainEqual({ debutSec: 5.65, finSec: 6.08 });
    expect(actives(r.etat)).toHaveLength(3);
    expect(passage(r.etat, "a")).toMatchObject({ etat: "decale", debutSec: 5.65, finSec: 6.08 });
  });

  it("décaler un doute : la demande seule, même après l'avoir gardé", () => {
    const r = un(un(etatDepart(), { id: "d", choix: "garder" }).etat, { id: "d", choix: "decaler", debutSec: 30.7, finSec: 31 });
    expect(r.etat.facecam.coupes.retablies).toEqual([]);
    expect(passage(r.etat, "d").etat).toBe("decale");
  });

  it("un choix faux n'annule pas les autres ; le dernier choix d'un passage gagne ; l'état reçu ne bouge pas", () => {
    const depart = etatDepart();
    const r = un(depart, { id: "a", choix: "couper" }, { id: "a", choix: "garder" }, { id: "b", choix: "garder" }, { id: "x", choix: "couper" }, { id: "d", choix: "couper" }, { id: "e", choix: "garder" });
    expect(r.refus).toEqual([{ id: "x", message: "Ce passage n'existe plus." }]);
    expect(r.etat.facecam.coupes.retablies).toEqual(["a", "b", "e"]);
    expect(r.etat.reglages.coupesDemandees.map((c) => c.id)).toEqual(["choix-d"]);
    expect(depart).toEqual(etatDepart());
  });

  it("les temps montés des passages suivent", () => {
    const depart = etatDepart();
    depart.facecam.passages = [{ id: "p", ancre: { debutPriseSec: 40, finPriseSec: 41 }, debutSec: 0, finSec: 0 } as never];
    const r = un(depart, { id: "c", choix: "garder" });
    expect(r.etat.facecam.passages[0].debutSec).toBeCloseTo(40 - 0.35 - 0.35, 6);
  });
});

describe("B-11b · refus d'un décalage", () => {
  const refus = (debutSec: number, finSec: number, mots = MOTS) => {
    const depart = etatDepart();
    const r = appliquerChoix(depart, [{ id: "a", choix: "decaler", debutSec, finSec }], mots, DUREE);
    expect(r.etat).toEqual(depart);
    expect(r.change).toBe(false);
    return r.refus[0]?.message;
  };

  it("hors de la prise, inversé ou non fini", () => {
    for (const [d, f] of [[-1, 6], [6, 5.7], [5.7, 61], [Number.NaN, 6], [5.7, Number.POSITIVE_INFINITY], [5.7, 5.71]]) expect(refus(d, f)).toBe("Ce moment n'existe pas dans la prise.");
  });

  it("au milieu d'un mot (0,02 s de tolérance)", () => {
    expect(refus(5.3, 6.05)).toBe("Ce décalage couperait un mot.");
    expect(refus(5.7, 6.4)).toBe("Ce décalage couperait un mot.");
    expect(un(etatDepart(), { id: "a", choix: "decaler", debutSec: 5.59, finSec: 6.11 }).refus).toEqual([]);
  });

  it("sur la coupe d'à côté", () => {
    expect(refus(5.7, 10.9)).toBe("Ce passage touche la coupe d'à côté.");
  });

  it("sans les mots : on ne vérifie pas, mais couper et garder marchent", () => {
    expect(refus(5.7, 6.05, [])).toBe("Je ne peux pas vérifier ce décalage pour le moment.");
    expect(appliquerChoix(etatDepart(), [{ id: "a", choix: "garder" }], [], DUREE).refus).toEqual([]);
  });

  it("decalerCoupe : une seule borne, l'autre reste", () => {
    const r = decalerCoupe(etatDepart(), "a", { finSec: 6.08 }, MOTS, DUREE);
    expect(passage(r.etat, "a")).toMatchObject({ debutSec: 5.7, finSec: 6.08, etat: "decale" });
    expect(decalerCoupe(etatDepart(), "x", { finSec: 1 }, MOTS, DUREE).refus[0].message).toBe("Ce passage n'existe plus.");
  });
});

describe("B-11b · remettre une respiration", () => {
  it("la moitié de chaque côté, même dans un mot", () => {
    const e = etatDepart();
    e.facecam.coupes.auto = [coupe("s", 5.2, 6.2)];
    const r = remettreRespiration(e, "s");
    expect(actives(r.etat)).toEqual([{ debutSec: 5.3, finSec: 6.1 }]);
    expect(r.change).toBe(true);
  });

  it("il resterait moins de 0,04 s : gardée", () => {
    const e = etatDepart();
    e.facecam.coupes.auto = [coupe("s", 5.7, 5.92)];
    const r = remettreRespiration(e, "s");
    expect(actives(r.etat)).toEqual([]);
    expect(passage(r.etat, "s").etat).toBe("garde");
  });

  it("seulement un blanc ou une hésitation qui est coupé", () => {
    expect(remettreRespiration(etatDepart(), "c").refus).toHaveLength(1);
    expect(remettreRespiration(etatDepart(), "d").refus).toHaveLength(1);
  });
});

const dire = (phrases: string[]): MotHorodate[] => {
  let t = 0;
  return phrases.flatMap((p) => {
    t += 1;
    return p.split(" ").map((mot) => ({ mot, debutSec: +(t += 0.1).toFixed(2), finSec: +(t += 0.3).toFixed(2) }));
  });
};

function reprise(ratee: string, gardee: string) {
  const mots = dire([ratee, gardee, "Ensuite autre chose."]);
  const n = ratee.split(" ").length;
  const e = etatDepart();
  e.facecam.coupes.auto = [coupe("r", mots[0].debutSec - 0.2, mots[n - 1].finSec + 0.2, { type: "reprise" })];
  return { e, mots, n, m: gardee.split(" ").length };
}

describe("B-11b · choisir l'autre prise", () => {
  it("la coupe est gardée et l'autre prise est demandée, recalée sur les blancs", () => {
    const { e, mots, n, m } = reprise("Notre équipe répond à vos messages", "notre équipe répond à vos messages.");
    const r = choisirPrise(e, "r", mots);
    expect(r.refus).toEqual([]);
    expect(r.etat.facecam.coupes.retablies).toEqual(["r"]);
    const [d] = r.etat.reglages.coupesDemandees as (CoupeDemandee & { coupeId?: string; exacte?: true })[];
    expect(d.coupeId).toBe("r");
    expect(d.exacte).toBeUndefined();
    expect(d.debutSec).toBeLessThan(mots[n].debutSec);
    expect(d.debutSec).toBeGreaterThan(mots[n - 1].finSec);
    expect(d.finSec).toBeGreaterThan(mots[n + m - 1].finSec);
    expect(d.finSec).toBeLessThan(mots[n + m].debutSec);
    expect(recalerCoupesDemandees([d], mots)).toEqual([d]);
    // Recouper la première prise retire la demande : jamais les deux prises coupées.
    expect(appliquerChoix(r.etat, [{ id: "r", choix: "couper" }], mots, 100).etat.reglages.coupesDemandees).toEqual([]);
  });

  it("un faux départ ne remplace pas la bonne phrase", () => {
    const { e, mots } = reprise("notre équipe répond à vos", "notre équipe répond à vos messages en une heure.");
    const r = choisirPrise(e, "r", mots);
    expect(r.refus).toEqual([{ id: "r", message: "L'autre prise s'arrête au milieu : je garde celle-ci." }]);
    expect(r.etat).toEqual(e);
  });

  it("introuvable, ou pas une reprise", () => {
    const { e, mots } = reprise("bonjour à tous les amis", "voici une toute autre idée.");
    expect(choisirPrise(e, "r", mots).refus[0].message).toBe("Je n'ai pas trouvé l'autre prise de cette phrase.");
    expect(choisirPrise(etatDepart(), "a", MOTS).refus).toHaveLength(1);
  });
});

describe("B-11b · temps", () => {
  it("60 choix sur 1 600 mots", () => {
    const mots = Array.from({ length: 1600 }, (_, i) => ({ mot: `m${i}`, debutSec: i * 0.375, finSec: i * 0.375 + 0.2 }));
    const e = etatDepart();
    e.facecam.coupes.auto = Array.from({ length: CHOIX_MAX }, (_, i) => coupe(`k${i}`, i * 7.5 + 0.22, i * 7.5 + 0.36));
    const choix: ChoixPassage[] = e.facecam.coupes.auto.map((c) => ({ id: c.id, choix: "decaler", debutSec: c.debutSec, finSec: c.finSec }));
    const debut = performance.now();
    const r = appliquerChoix(e, choix, mots, 600);
    expect(performance.now() - debut).toBeLessThan(50);
    expect(r.refus).toEqual([]);
  });
});

describe("B-11b : des bornes choisies à la main ne sont jamais recalées", () => {
  // Blanc de 1,0 à 1,6 : une borne ordinaire posée à 1,05 est ramenée au milieu (1,3).
  const mots = [{ mot: "bonjour", debutSec: 0, finSec: 1 }, { mot: "voici", debutSec: 1.6, finSec: 2.4 }];
  it("une demande exacte sort telle quelle ; sans `exacte`, elle est recalée comme avant", () => {
    const demande = { id: "choix-1", debutSec: 1.05, finSec: 3 };
    expect(recalerCoupesDemandees([demande], mots)[0].debutSec).toBe(1.3);
    expect(recalerCoupesDemandees([{ ...demande, exacte: true as const }], mots)[0]).toEqual({ ...demande, exacte: true });
  });
});
