/**
 * C11-C1, pièce 1 : la porte « mode carte » (éteinte) et la liste des plans sans visage.
 * Modèle : tests/briques/composition/selectif-branche.test.ts, dont la porte est la copie exacte.
 * Rien n'est branché : aucun appelant, aucun réglage allumé, comportement actuel identique.
 * Le branchement au rendu sera une autre fiche.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { modeCartePermis as porte } from "@/briques/composition/porte-texte";
import { plansSansVisage as sansVisage } from "@/briques/composition/plans-sans-visage";
import { ID } from "@/briques/bibliotheque-video/noms";
import { PROFILS_DU_CODE as PROFILS } from "@/briques/bibliotheque-video/profils";
import { VERSION_BIBLIOTHEQUE as VERSION } from "@/briques/bibliotheque-video/version";

const CAPACITE = ID.texteModeCarte;
type Profil = (typeof PROFILS)[string];

/** Entrée figée réelle, telle que `commande.entrees` la porte. */
function entree(profil: Profil): Record<string, unknown> {
  return { bibliothequeVideo: { version: VERSION, profil, recents: [], graine: "G", figeeLe: "2026-11-25" } };
}

/** Copie non figée du profil, capacité posée à la main : aucun profil réel ne porte celle du mode carte. */
function avecCapacite(profil: Profil, regle: { permis: boolean } = { permis: true }, verrous: string[] = []): Profil {
  const p = structuredClone(profil);
  p.capacites[CAPACITE] = regle;
  if (verrous.length > 0) p.verrous = verrous;
  return p;
}

describe("(a) porte fermée", () => {
  it("(a) false pour les entrées absentes ou illisibles", () => {
    for (const e of [undefined, null, {}, "x", 3, [], { bibliothequeVideo: 1 }, { bibliothequeVideo: null }]) {
      expect(porte(e)).toBe(false);
    }
  });

  it("(a) false pour chaque profil réel figé, et aucun profil réel ne porte la capacité", () => {
    for (const [formatId, profil] of Object.entries(PROFILS)) {
      expect(profil.capacites[CAPACITE]?.permis ?? false, formatId).toBe(false);
      expect(porte(entree(profil)), formatId).toBe(false);
    }
  });
});

describe("(b) porte ouverte à la main", () => {
  it("(b) vraie seulement quand la capacité est posée permis:true", () => {
    const avocat = PROFILS["avocat"]!;
    expect(porte(entree(avecCapacite(avocat)))).toBe(true);
    expect(porte(entree(avecCapacite(avocat, { permis: false })))).toBe(false);
    expect(porte(entree(avecCapacite(avocat, { permis: true }, [CAPACITE])))).toBe(false);
  });

  it("(b) la capacité posée à la main ne fuite pas dans le profil figé du code", () => {
    const avocat = PROFILS["avocat"]!;
    entree(avecCapacite(avocat));
    expect(avocat.capacites[CAPACITE]).toBeUndefined();
    expect(Object.isFrozen(avocat.capacites)).toBe(true);
  });
});

describe("(c) plansSansVisage", () => {
  const PLANS: { debutSec: number; finSec: number; type: "double" | "illustration" }[] = [
    { debutSec: 0, finSec: 4, type: "double" },
    { debutSec: 4, finSec: 8, type: "illustration" },
    { debutSec: 8, finSec: 12, type: "illustration" },
    { debutSec: 12, finSec: 16, type: "illustration" },
    { debutSec: 16, finSec: 16, type: "illustration" },
    { debutSec: 20, finSec: 24, type: "illustration" },
    { debutSec: 26, finSec: 25, type: "illustration" },
    { debutSec: 30, finSec: 34, type: "illustration" },
  ];
  const VISAGES: { debutSec: number; finSec: number }[] = [
    { debutSec: 9, finSec: 10 },
    { debutSec: 16, finSec: 20 },
    { debutSec: 33, finSec: 40 },
  ];

  it("(c) garde les illustrations hors visage, écarte EN ENTIER tout plan qui chevauche", () => {
    expect(sansVisage(PLANS, VISAGES)).toEqual([
      { debutSec: 4, finSec: 8 },
      { debutSec: 12, finSec: 16 },
      { debutSec: 20, finSec: 24 },
    ]);
  });

  it("(c) sans passage avec visage : toutes les illustrations de durée > 0", () => {
    expect(sansVisage(PLANS)).toEqual([
      { debutSec: 4, finSec: 8 },
      { debutSec: 8, finSec: 12 },
      { debutSec: 12, finSec: 16 },
      { debutSec: 20, finSec: 24 },
      { debutSec: 30, finSec: 34 },
    ]);
  });

  it("(c) un chevauchement de 0,01 s suffit ; se toucher au bord n'est pas chevaucher", () => {
    const plan = [{ debutSec: 10, finSec: 12, type: "illustration" as const }];
    expect(sansVisage(plan, [{ debutSec: 5, finSec: 11.99 }])).toEqual([]);
    expect(sansVisage(plan, [{ debutSec: 5, finSec: 10 }])).toEqual([{ debutSec: 10, finSec: 12 }]);
    expect(sansVisage(plan, [{ debutSec: 12, finSec: 20 }])).toEqual([{ debutSec: 10, finSec: 12 }]);
    expect(sansVisage(plan, [{ debutSec: 10, finSec: 12 }])).toEqual([]);
    expect(sansVisage(plan, [{ debutSec: 0, finSec: 10 }, { debutSec: 12, finSec: 20 }])).toEqual([{ debutSec: 10, finSec: 12 }]);
  });

  it("(c) durée nulle ou négative écartée, même sans visage ; bornes seules et neuves, ordre d'entrée gardé", () => {
    const plan = [
      { debutSec: 5, finSec: 5, type: "illustration" as const },
      { debutSec: 8, finSec: 7, type: "illustration" as const },
      { debutSec: 1, finSec: 2, type: "illustration" as const },
    ];
    const r = sansVisage(plan);
    expect(r).toEqual([{ debutSec: 1, finSec: 2 }]);
    expect(Object.keys(r[0]!)).toEqual(["debutSec", "finSec"]);
    expect(r[0]).not.toBe(plan[2]);
  });

  it("(c) pure : entrées non modifiées (figées), deux appels égaux", () => {
    const bruts = structuredClone(PLANS);
    const visages = structuredClone(VISAGES);
    const avant = structuredClone(bruts);
    const avantVisages = structuredClone(visages);
    const a = sansVisage(figer(bruts), figer(visages));
    const b = sansVisage(figer(bruts), figer(visages));
    expect(a).toEqual(b);
    expect(a).toEqual([
      { debutSec: 4, finSec: 8 },
      { debutSec: 12, finSec: 16 },
      { debutSec: 20, finSec: 24 },
    ]);
    expect(bruts).toEqual(avant);
    expect(visages).toEqual(avantVisages);
  });
});

describe("(d) gardes de la pièce éteinte", () => {
  it("(d) plans-sans-visage.ts n'a aucun import", () => {
    expect(readFileSync("src/briques/composition/plans-sans-visage.ts", "utf8")).not.toMatch(/^\s*import\s/m);
  });

  it("(d) aucun fichier de src n'importe plans-sans-visage", () => {
    for (const f of fichiers("src")) {
      if (f.endsWith("plans-sans-visage.ts")) continue;
      // seul appelant prévu, derrière la porte texte.mode-carte (C11-C1 pièce B)
      if (f.replace(/\\/g, "/").endsWith("briques/composition/parametres.ts")) continue;
      expect(readFileSync(f, "utf8"), f).not.toMatch(/(?:from|import)\s*\(?\s*["'][^"']*plans-sans-visage["']/);
    }
  });
});

/** Tous les .ts/.tsx sous une racine, `node_modules` et dossiers cachés exclus. */
function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((n) => {
    if (n === "node_modules" || n.startsWith(".")) return [];
    const p = join(dossier, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

/** Fige en profondeur : un module pur ne doit jamais modifier ses entrées. */
function figer<T>(o: T): T {
  if (o && typeof o === "object") {
    Object.values(o).forEach(figer);
    Object.freeze(o);
  }
  return o;
}
