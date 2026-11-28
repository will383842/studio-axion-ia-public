/**
 * R1 · planificateur d'épingles : règles Pinterest appliquées en dur (fonction PURE, aucun mock, aucun dépôt).
 * Données fictives (liens https://exemple.fr/...). Base en 2099 pour ne dépendre d'aucun calendrier réel.
 */
import { describe, expect, it } from "vitest";
import {
  ECART_MIN_EPINGLES_MINUTES,
  EPINGLES_PAR_JOUR_MAX,
  ESPACEMENT_MEME_LIEN_JOURS,
  ESPACEMENT_MEME_LIEN_JOURS_MAX,
  MEME_LIEN_PAR_JOUR_MAX,
  planifierEpingles,
  type EntreePlanification,
  type EpinglePlanifiable,
  type Placement,
} from "@/domaine/epingles/planification";

const J = "2099-01-05";
const MAINTENANT = Date.parse("2099-01-01T08:00:00Z");
const LIEN = "https://exemple.fr/epingle";
const BASE: EntreePlanification = { jourDepart: J, maintenant: MAINTENANT, heures: ["08:30", "12:30", "17:30"], epingles: [] };

function jourPlus(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

const positions = (planning: Placement[]): Record<string, string> => Object.fromEntries(planning.map((p) => [p.cle, `${p.jour} ${p.heure}`]));
const ecartJours = (a: string, b: string) => Math.round(Math.abs(Date.parse(b) - Date.parse(a)) / 86_400_000);

/* Scénario stressé pour les invariants : liens répétés, tableaux mêlés, heures resserrées, jour exclu, créneau occupé. */
const ESPACEMENT_STRESS = 5; // espacement « même lien » réellement choisi pour ce scénario (borné à [3, 7] → 5)
const OCCUPES_STRESS = [{ jour: jourPlus(J, 5), heure: "08:30", lien: LIEN, tableau: "A" }];
const STRESS: EpinglePlanifiable[] = [
  { cle: "a", tableau: "A", lien: LIEN },
  { cle: "b", tableau: "B", lien: LIEN },
  { cle: "c", tableau: "A", lien: LIEN },
  { cle: "d", tableau: "B", lien: `${LIEN}/2` },
  { cle: "e", tableau: "A", lien: `${LIEN}/2` },
  { cle: "f", tableau: "B" },
  { cle: "g", tableau: "A" },
  { cle: "h", tableau: "B" },
];
const stress = () =>
  planifierEpingles({
    ...BASE,
    heures: ["08:30", "09:30", "11:00", "12:30", "14:00", "17:30", "18:30", "20:00"],
    joursExclus: [jourPlus(J, 1)],
    occupes: OCCUPES_STRESS,
    espacementLienJours: ESPACEMENT_STRESS,
    epingles: STRESS,
  }).planning;

describe("R1 · règles Pinterest dans le planificateur d'épingles", () => {
  it("épingles sans lien : comportement inchangé quand les heures sont espacées d'au moins 2 h", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [
        { cle: "e0", tableau: "A" },
        { cle: "e1", tableau: "A" },
        { cle: "e2", tableau: "B" },
      ],
    }).planning;
    expect(positions(planning)).toEqual({ e0: "2099-01-05 08:30", e1: "2099-01-05 12:30", e2: "2099-01-05 17:30" });
  });

  it("7 heures dans la cadence : 5 épingles au plus par jour", () => {
    const heures = ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"];
    const epingles = Array.from({ length: 7 }, (_, i) => ({ cle: `e${i}`, tableau: "A" }));
    const planning = planifierEpingles({ ...BASE, heures, epingles }).planning;
    const parJour = planning.reduce<Record<string, number>>((a, x) => ({ ...a, [x.jour]: (a[x.jour] ?? 0) + 1 }), {});
    expect(parJour).toEqual({ "2099-01-05": 5, "2099-01-06": 2 });
  });

  it("heures 08:30 et 09:30 : la 2e est sautée (moins de 2 h)", () => {
    const planning = planifierEpingles({
      ...BASE,
      heures: ["08:30", "09:30"],
      epingles: [
        { cle: "e0", tableau: "A" },
        { cle: "e1", tableau: "A" },
      ],
    }).planning;
    expect(positions(planning)).toEqual({ e0: "2099-01-05 08:30", e1: "2099-01-06 08:30" });
  });

  it("créneau occupé à 12:30 : 11:00 et 14:00 sautés, 08:30 et 17:30 possibles", () => {
    const planning = planifierEpingles({
      ...BASE,
      heures: ["08:30", "11:00", "12:30", "14:00", "17:30"],
      epingles: [
        { cle: "e0", tableau: "A" },
        { cle: "e1", tableau: "A" },
      ],
      occupes: [{ jour: J, heure: "12:30" }],
    }).planning;
    expect(positions(planning)).toEqual({ e0: "2099-01-05 08:30", e1: "2099-01-05 17:30" });
  });

  it("3 épingles même lien A, B, A : la 3e (A) au plus tôt à J+3 ; une épingle d'un autre lien derrière prend J 17:30", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [
        { cle: "a", tableau: "A", lien: LIEN },
        { cle: "b", tableau: "B", lien: LIEN },
        { cle: "c", tableau: "A", lien: LIEN },
        { cle: "d", tableau: "A", lien: `${LIEN}/autre` },
      ],
    }).planning;
    expect(positions(planning)).toEqual({ a: "2099-01-05 08:30", b: "2099-01-05 12:30", d: "2099-01-05 17:30", c: "2099-01-08 08:30" });
  });

  it("2 épingles même lien, même tableau : jamais le même jour, au moins 3 jours d'écart", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [
        { cle: "a", tableau: "A", lien: LIEN },
        { cle: "b", tableau: "A", lien: LIEN },
      ],
    }).planning;
    expect(positions(planning)).toEqual({ a: "2099-01-05 08:30", b: "2099-01-08 08:30" });
  });

  it("occupé (lien X, tableau A) à J+5 08:30 : nouvelle épingle lien X tableau B posée J 08:30 (5 jours d'écart)", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [{ cle: "p", tableau: "B", lien: LIEN }],
      occupes: [{ jour: jourPlus(J, 5), heure: "08:30", lien: LIEN, tableau: "A" }],
    }).planning;
    expect(positions(planning)).toEqual({ p: "2099-01-05 08:30" });
  });

  it("même cas avec joursExclus J/J+1/J+2 : posée J+5 12:30 (autre tableau, 2 au plus), jamais J+3 ni J+4", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [{ cle: "p", tableau: "B", lien: LIEN }],
      joursExclus: [J, jourPlus(J, 1), jourPlus(J, 2)],
      occupes: [{ jour: jourPlus(J, 5), heure: "08:30", lien: LIEN, tableau: "A" }],
    }).planning;
    expect(positions(planning)).toEqual({ p: "2099-01-10 12:30" });
  });

  it("même cas avec tableau A : jamais entre J+3 et J+7 inclus, J+8 au plus tôt", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [{ cle: "p", tableau: "A", lien: LIEN }],
      joursExclus: [J, jourPlus(J, 1), jourPlus(J, 2)],
      occupes: [{ jour: jourPlus(J, 5), heure: "08:30", lien: LIEN, tableau: "A" }],
    }).planning;
    expect(positions(planning)).toEqual({ p: "2099-01-13 08:30" });
  });

  it("occupé sans tableau : prudence, compté comme le même tableau (jamais le même jour)", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [{ cle: "p", tableau: "B", lien: LIEN }],
      occupes: [{ jour: J, heure: "08:30", lien: LIEN }],
    }).planning;
    expect(positions(planning)).toEqual({ p: `${jourPlus(J, ESPACEMENT_MEME_LIEN_JOURS)} 08:30` });
  });

  it("occupé sans lien : aucune contrainte de lien (le créneau reste occupé)", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [
        { cle: "a", tableau: "A", lien: LIEN },
        { cle: "b", tableau: "B", lien: LIEN },
      ],
      occupes: [{ jour: J, heure: "08:30" }],
    }).planning;
    expect(positions(planning)).toEqual({ a: "2099-01-05 12:30", b: "2099-01-05 17:30" });
  });

  it("4 créneaux occupés le jour J : plafond de 5 atteint après 1 seule épingle ce jour-là", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [
        { cle: "e0", tableau: "A" },
        { cle: "e1", tableau: "A" },
        { cle: "e2", tableau: "A" },
      ],
      occupes: [
        { jour: J, heure: "00:30" },
        { jour: J, heure: "05:00" },
        { jour: J, heure: "10:00" },
        { jour: J, heure: "20:00" },
      ],
    }).planning;
    expect(positions(planning)).toEqual({ e0: "2099-01-05 12:30", e1: "2099-01-06 08:30", e2: "2099-01-06 12:30" });
  });

  it("lien entouré d'espaces : trim() en fait le même lien (espacement appliqué)", () => {
    const planning = planifierEpingles({
      ...BASE,
      epingles: [
        { cle: "a", tableau: "A", lien: `  ${LIEN}  ` },
        { cle: "b", tableau: "A", lien: LIEN },
      ],
    }).planning;
    expect(positions(planning)).toEqual({ a: "2099-01-05 08:30", b: "2099-01-08 08:30" });
  });

  it("espacementLienJours borné : 7 → 7 jours, 1 → 3, 20 → 7", () => {
    const epingles = [
      { cle: "a", tableau: "A", lien: LIEN },
      { cle: "b", tableau: "A", lien: LIEN },
    ];
    const p7 = planifierEpingles({ ...BASE, epingles, espacementLienJours: 7 }).planning;
    expect(positions(p7).b).toBe(`${jourPlus(J, ESPACEMENT_MEME_LIEN_JOURS_MAX)} 08:30`);
    const p1 = planifierEpingles({ ...BASE, epingles, espacementLienJours: 1 }).planning;
    expect(positions(p1).b).toBe(`${jourPlus(J, ESPACEMENT_MEME_LIEN_JOURS)} 08:30`);
    const p20 = planifierEpingles({ ...BASE, epingles, espacementLienJours: 20 }).planning;
    expect(positions(p20).b).toBe(`${jourPlus(J, ESPACEMENT_MEME_LIEN_JOURS_MAX)} 08:30`);
  });

  it("changements d'heure : dernier dimanche de mars et d'octobre, résultat inchangé", () => {
    const deux = [
      { cle: "e0", tableau: "A" },
      { cle: "e1", tableau: "A" },
    ];
    const mars = planifierEpingles({ ...BASE, jourDepart: "2027-03-28", maintenant: Date.parse("2027-03-01T00:00:00Z"), epingles: deux, heures: ["08:30"] }).planning;
    expect(mars.map((x) => x.instant)).toEqual(["2027-03-28T06:30:00.000Z", "2027-03-29T06:30:00.000Z"]);
    const oct = planifierEpingles({ ...BASE, jourDepart: "2026-10-24", maintenant: Date.parse("2026-10-01T00:00:00Z"), epingles: deux, heures: ["08:30"] }).planning;
    expect(oct.map((x) => x.instant)).toEqual(["2026-10-24T06:30:00.000Z", "2026-10-25T07:30:00.000Z"]);
  });

  it("fonction pure : même entrée → même sortie, aucune horloge ni hasard", () => {
    const entree = {
      ...BASE,
      epingles: [
        { cle: "a", tableau: "A", lien: LIEN },
        { cle: "b", tableau: "B", lien: LIEN },
      ],
    };
    expect(planifierEpingles(entree)).toEqual(planifierEpingles(entree));
  });

  it("la sortie ne contient jamais deux placements à moins de 120 min", () => {
    const planning = stress();
    expect(planning).toHaveLength(STRESS.length);
    const instants = planning.map((p) => Date.parse(p.instant));
    for (let i = 0; i < instants.length; i++)
      for (let k = i + 1; k < instants.length; k++)
        expect(Math.abs(instants[i] - instants[k])).toBeGreaterThanOrEqual(ECART_MIN_EPINGLES_MINUTES * 60_000);
  });

  it("jamais plus de 5 épingles par jour", () => {
    const planning = stress();
    const parJour = planning.reduce<Record<string, number>>((a, x) => ({ ...a, [x.jour]: (a[x.jour] ?? 0) + 1 }), {});
    for (const n of Object.values(parJour)) expect(n).toBeLessThanOrEqual(EPINGLES_PAR_JOUR_MAX);
  });

  it("pour tout couple même lien (occupés compris) : même jour ⇒ tableaux différents et au plus 2, sinon >= espacement choisi", () => {
    const planning = stress();
    const entrees: { jour: string; tableau?: string; lien: string }[] = [];
    for (const o of OCCUPES_STRESS) {
      const lien = (o.lien ?? "").trim();
      if (lien) entrees.push({ jour: o.jour, tableau: o.tableau, lien });
    }
    const lienParCle = new Map<string, string>();
    for (const e of STRESS) {
      const lien = (e.lien ?? "").trim();
      if (lien) lienParCle.set(e.cle, lien);
    }
    for (const p of planning) {
      const lien = lienParCle.get(p.cle);
      if (lien) entrees.push({ jour: p.jour, tableau: p.tableau, lien });
    }
    const parLien = new Map<string, { jour: string; tableau?: string }[]>();
    for (const x of entrees) parLien.set(x.lien, [...(parLien.get(x.lien) ?? []), x]);
    for (const liste of parLien.values()) {
      for (const [i, a] of liste.entries()) {
        for (const b of liste.slice(i + 1)) {
          if (a.jour === b.jour) expect(a.tableau).not.toBe(b.tableau);
          else expect(ecartJours(a.jour, b.jour)).toBeGreaterThanOrEqual(ESPACEMENT_STRESS);
        }
      }
      const parJour = liste.reduce<Record<string, number>>((acc, x) => ({ ...acc, [x.jour]: (acc[x.jour] ?? 0) + 1 }), {});
      for (const n of Object.values(parJour)) expect(n).toBeLessThanOrEqual(MEME_LIEN_PAR_JOUR_MAX);
    }
  });
});
