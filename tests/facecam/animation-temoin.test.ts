/** X-37, partie pure : la plaquette témoin, les plans autour d'elle, « autre style » sans aucun appel. */
import { describe, expect, it } from "vitest";
import type { PlanCamera } from "@/briques/realisation";
import { depuisElements, type MotMonte } from "@/domaine/facecam-animation";
import { plansDuTemoin, plaquetteTemoin, remplacerModele } from "@/moteurs/montage-facecam/animation-temoin";

const mots: MotMonte[] = Array.from({ length: 60 }, (_, i) => ({ mot: `m${i}`, debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const bloc = (x: [string, number][]) => depuisElements(x.map(([id, debut]) => ({ id, debut, fin: debut + 2 })), mots, { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 1 });
const B = bloc([["Chrono", 10], ["Interjection", 20]]);
const R = bloc([["BadgeCompteur", 10.5], ["BadgeProfil", 25]]).plaquettes.map((p, k) => ({ ...p, id: `r${k}` }));

describe("X-37 · le témoin", () => {
  it("la première dans le temps, hors modèles écartés ; sinon la réserve ; sinon rien", () => {
    expect(plaquetteTemoin(B, R, [])!.modele).toBe("Chrono");
    expect(plaquetteTemoin(B, R, ["Chrono"])!.modele).toBe("Interjection");
    expect(plaquetteTemoin(B, R, ["Chrono", "Interjection"])!.modele).toBe("BadgeCompteur");
    expect(plaquetteTemoin(bloc([]), [], [])).toBeNull();
  });

  it("2 s avant, 2 s après, recalés à zéro ; les bornes dans la prise suivent la coupe", () => {
    const plan = (debutSec: number, finSec: number) => ({ debutSec, finSec, priseDebutSec: 100 + debutSec, priseFinSec: 100 + finSec }) as PlanCamera;
    const r = plansDuTemoin([plan(0, 5), plan(5, 11), plan(11, 30)], { debutSec: 10, finSec: 12 });
    expect(r.decalageSec).toBe(8);
    expect(r.plans.map((p) => [p.debutSec, p.finSec, p.priseDebutSec, p.priseFinSec])).toEqual([[0, 3, 108, 111], [3, 6, 111, 114]]);
    expect(plansDuTemoin([plan(0, 30)], { debutSec: 1, finSec: 3 }).decalageSec).toBe(0);
  });

  it("le modèle refusé est remplacé PARTOUT par la réserve, aux mêmes mots libres ; sans remplaçant, retiré", () => {
    const double = bloc([["Chrono", 10], ["Interjection", 20], ["Chrono", 25]]);
    const apres = remplacerModele(double, { ecartes: ["Chrono"], reserve: R });
    expect(apres.plaquettes.map((p) => p.modele)).toEqual(["BadgeCompteur", "Interjection", "BadgeProfil"]);
    expect(new Set(apres.plaquettes.map((p) => p.id)).size).toBe(3);
    expect(remplacerModele(double, { ecartes: ["Chrono"], reserve: [] }).plaquettes.map((p) => p.modele)).toEqual(["Interjection"]);
    expect(remplacerModele(double, { ecartes: [], reserve: R })).toEqual(double);
  });
});

describe("RELECTURE-87 · la remplaçante ne croise pas une voisine", () => {
  it("A écartée, C de la réserve chevauche B : C refusée, A retirée", () => {
    const base = bloc([["Chrono", 0], ["Interjection", 2]]);
    const [a, b] = base.plaquettes;
    const deux = { ...base, plaquettes: [{ ...a, motDebut: 0, motFin: 3 }, { ...b, motDebut: 4, motFin: 6 }] };
    const c = { ...R[0], motDebut: 3, motFin: 5 };
    expect(remplacerModele(deux, { ecartes: ["Chrono"], reserve: [c] }).plaquettes.map((p) => p.modele)).toEqual(["Interjection"]);
  });
});
