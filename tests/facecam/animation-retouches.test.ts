/** Fiche A-11b, partie pure : les retouches de l'animation. Données fabriquées, aucun réseau. */
import { describe, expect, it } from "vitest";
import { depuisElements, type BlocAnimation, type MotMonte, type PlaquetteAncree } from "@/domaine/facecam-animation";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { appliquerRetouches, lireRetouches, type RetoucheAnimation } from "@/moteurs/montage-facecam/animation-retouches";

/** 120 mots, un toutes les 0,5 s : une minute. */
const MOTS: MotMonte[] = Array.from({ length: 120 }, (_, i) => ({ mot: `m${i}`, debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const el = (debut: number): ElementV4Plan => ({ id: "Chrono", debut, fin: debut + 2, nombre: 3 });
const bloc = (debuts: number[], niveau: DosageMotion = "dynamique"): BlocAnimation => depuisElements(debuts.map(el), MOTS, { moteur: "plaquettes-v4", niveau, numeroStyle: 1 });
const CINQ = [4, 14, 24, 34, 44];
const appliquer = (b: BlocAnimation, retouches: RetoucheAnimation[], reserve: PlaquetteAncree[] = []) => appliquerRetouches({ bloc: b, reserve, retouches, mots: MOTS });
const niveau = (n: DosageMotion): RetoucheAnimation => ({ type: "niveau", niveau: n });
const ids = (l: readonly PlaquetteAncree[]) => l.map((p) => p.id);
const neuve = (debut: number): PlaquetteAncree => ({ ...bloc([debut]).plaquettes[0], id: "x" });

describe("A-11b · le niveau", () => {
  it("baisser range le reste dans la réserve, remonter rend les mêmes", () => {
    const a = appliquer(bloc(CINQ), [niveau("sobre")]);
    expect(a.bloc.niveau).toBe("sobre");
    expect(a.bloc.plaquettes).toHaveLength(2);
    expect(a.reserve).toHaveLength(3);
    const b = appliquer(a.bloc, [niveau("dynamique")], a.reserve);
    expect(ids(b.bloc.plaquettes)).toEqual(["p1", "p2", "p3", "p4", "p5"]);
    expect(b.reserve).toEqual([]);
  });

  it("« Posé » puis « Rythmé » : les plaquettes de la réserve reviennent", () => {
    const a = appliquer(bloc([4, 24], "sobre"), [niveau("dynamique")], [{ ...neuve(44), id: "p3" }]);
    expect(ids(a.bloc.plaquettes)).toEqual(["p1", "p2", "p3"]);
  });

  it("réserve trop courte : autant que possible, et on le dit", () => {
    const a = appliquer(bloc([4, 24, 34, 44], "sobre"), [niveau("dynamique")]);
    expect(a.bloc.plaquettes).toHaveLength(4);
    expect(a.phrase).toBe("J'ai mis les 4 animations possibles dans cette vidéo.");
  });

  it("« Aucune » garde le bloc et la réserve, et l'on peut revenir", () => {
    const a = appliquer(bloc(CINQ), [niveau("aucun")]);
    expect(a.bloc.niveau).toBe("aucun");
    expect(a.bloc.plaquettes).toHaveLength(5);
    expect(ids(appliquer(a.bloc, [niveau("dynamique")], a.reserve).bloc.plaquettes)).toHaveLength(5);
  });

  it("la réserve est bornée à 60", () => {
    const reserve = Array.from({ length: 70 }, (_, i) => ({ ...neuve(4), id: `r${i}` }));
    expect(appliquer(bloc(CINQ), [niveau("sobre")], reserve).reserve).toHaveLength(60);
  });
});

describe("A-11b · les retouches d'une animation", () => {
  it("un ajout prend le premier « pN » libre et le budget ne le retire pas", () => {
    const ajout: RetoucheAnimation = { type: "ajouter", plaquette: neuve(54) };
    const a = appliquer(bloc(CINQ), [ajout, niveau("sobre")]);
    expect(ids(a.bloc.plaquettes)).toContain("p6");
    expect(ids(a.reserve)).not.toContain("p6");
    // Rejouer la même liste ne double rien et garde l'ajout.
    const b = appliquer(a.bloc, [ajout, niveau("sobre")], a.reserve);
    expect(ids(b.bloc.plaquettes)).toContain("p6");
    expect(b.bloc.plaquettes.length + b.reserve.length).toBe(6);
    const c = appliquer(b.bloc, [niveau("sobre"), ajout], b.reserve);
    expect(ids(c.bloc.plaquettes)).toContain("p6");
  });

  it("retirer : elle ne revient pas avec « plus d'animations »", () => {
    const a = appliquer(bloc(CINQ), [{ type: "retirer", id: "p2" }, niveau("dynamique")]);
    expect(ids(a.bloc.plaquettes)).toEqual(["p1", "p3", "p4", "p5"]);
    expect(ids(a.reserve)).toEqual([]);
  });

  it("déplacer : la plaquette et ses instants suivent le mot", () => {
    const b = depuisElements([{ ...el(4), instants: [5] }], MOTS, { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 1 });
    const [p] = appliquer(b, [{ type: "deplacer", id: "p1", mot: 40 }]).bloc.plaquettes;
    expect(p.motDebut).toBe(40);
    expect(p.motFin - p.motDebut).toBe(b.plaquettes[0].motFin - b.plaquettes[0].motDebut);
    expect(p.ancres[0].ancre.mot).toBe(42);
  });

  it("modifier : le contenu change, l'identifiant non", () => {
    const [p] = appliquer(bloc([4]), [{ type: "modifier", id: "p1", contenu: { nombre: 7 } }]).bloc.plaquettes;
    expect(p).toMatchObject({ id: "p1", modele: "Chrono", contenu: { nombre: 7 } });
  });

  it("une retouche fausse est ignorée et dite, jamais une erreur", () => {
    const depart = bloc([4]);
    const a = appliquer(depart, [
      { type: "retirer", id: "p9" },
      { type: "deplacer", id: "p1", mot: 9999 },
      { type: "deplacer", id: "p1", mot: -1 },
      { type: "modifier", id: "p1", contenu: { nombre: -5 } },
      { type: "ajouter", plaquette: { ...neuve(4), motDebut: 500, motFin: 501 } },
      { type: "niveau", niveau: "fort" as DosageMotion },
    ]);
    expect(a.ignorees).toEqual([
      { type: "retirer", raison: "introuvable" },
      { type: "deplacer", raison: "mot-absent" },
      { type: "deplacer", raison: "mot-absent" },
      { type: "modifier", raison: "invalide" },
      { type: "ajouter", raison: "mot-absent" },
      { type: "niveau", raison: "invalide" },
    ]);
    expect(a.bloc).toEqual(depart);
  });

  it("l'entrée n'est pas modifiée", () => {
    const depart = bloc(CINQ);
    const copie = structuredClone(depart);
    appliquer(depart, [{ type: "retirer", id: "p1" }, niveau("sobre"), { type: "deplacer", id: "p2", mot: 3 }]);
    expect(depart).toEqual(copie);
  });
});

describe("A-11b · lire les retouches de la commande", () => {
  it("absentes ou illisibles : ignorées", () => {
    expect(lireRetouches(undefined)).toEqual([]);
    expect(lireRetouches({ facecamAnimationRetouches: "non" })).toEqual([]);
    const bonnes: RetoucheAnimation[] = [niveau("sobre"), { type: "retirer", id: "p1" }, { type: "ajouter", plaquette: neuve(4) }];
    expect(lireRetouches({ facecamAnimationRetouches: [null, { type: "?" }, ...bonnes, { type: "deplacer", id: "p1", mot: "12" }, { type: "ajouter", plaquette: {} }] })).toEqual(bonnes);
  });
});
