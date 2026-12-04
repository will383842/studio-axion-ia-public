/**
 * I1a · insertion d'une épingle au milieu du calendrier (fonction PURE, aucun mock, aucun dépôt, aucune écriture).
 * Données fictives (liens https://exemple.fr/...), « maintenant » fixé en entrée.
 */
import { describe, expect, it } from "vitest";
import {
  INSERTION_DEPLACEMENTS_MAX,
  planifierInsertion,
  type CreneauEpingle,
  type ResultatInsertion,
} from "@/domaine/epingles/insertion";

const MAINTENANT = Date.parse("2026-12-01T08:00:00Z");
const A = "cpt:pin:a";
const B = "cpt:pin:b";
const C = "cpt:pin:c";
const HEURES = ["08:30", "10:30", "12:30", "14:30", "16:30"];

function jourPlus(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

interface Options {
  mobile?: boolean;
  tableau?: string;
  lien?: string;
}

function epingle(id: string, jour: string, heure: string, o: Options = {}): CreneauEpingle {
  return { id, jour, heure, tableau: o.tableau ?? A, lien: o.lien, mobile: o.mobile ?? true };
}

/** Jour plein des 5 heures du test, liens tous différents (aucune contrainte de lien entre eux). */
function jourPlein(jour: string, prefixe: string, mobile = true): CreneauEpingle[] {
  return HEURES.map((heure, i) => epingle(`${prefixe}${i}`, jour, heure, { mobile, tableau: i % 2 ? B : A, lien: `https://exemple.fr/${prefixe}${i}` }));
}

const minutes = (heure: string) => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));
const ecartJours = (a: string, b: string) => Math.round(Math.abs(Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Reconstitue le calendrier final en appliquant les déplacements (l'heure ne change jamais). */
function appliquer(creneaux: readonly CreneauEpingle[], r: Extract<ResultatInsertion, { ok: true }>): CreneauEpingle[] {
  const jourParId = new Map(r.deplacements.map((d) => [d.id, d.nouveauJour]));
  return creneaux.map((c) => ({ ...c, jour: jourParId.get(c.id) ?? c.jour }));
}

/** Contrôle indépendant des règles Pinterest sur le calendrier final (au plus 5/jour, 2 h, même lien 3 jours). */
function controler(creneaux: readonly CreneauEpingle[]): void {
  const parJour = new Map<string, CreneauEpingle[]>();
  for (const c of creneaux) parJour.set(c.jour, [...(parJour.get(c.jour) ?? []), c]);
  for (const [jour, liste] of parJour) {
    expect(liste.length, `au plus 5 épingles le ${jour}`).toBeLessThanOrEqual(5);
    for (let i = 0; i < liste.length; i++)
      for (let k = i + 1; k < liste.length; k++)
        expect(Math.abs(minutes(liste[i].heure) - minutes(liste[k].heure)), `écart de 2 h le ${jour}`).toBeGreaterThanOrEqual(120);
  }
  const parLien = new Map<string, CreneauEpingle[]>();
  for (const c of creneaux) {
    const lien = (c.lien ?? "").trim();
    if (lien) parLien.set(lien, [...(parLien.get(lien) ?? []), c]);
  }
  for (const [lien, liste] of parLien) {
    for (let i = 0; i < liste.length; i++)
      for (let k = i + 1; k < liste.length; k++) {
        const a = liste[i];
        const b = liste[k];
        if (a.jour === b.jour) expect(a.tableau, `même lien « ${lien} » le même jour : tableaux différents`).not.toBe(b.tableau);
        else expect(ecartJours(a.jour, b.jour), `même lien « ${lien} » : 3 jours d'écart`).toBeGreaterThanOrEqual(3);
      }
    const parJourLien = new Map<string, number>();
    for (const c of liste) parJourLien.set(c.jour, (parJourLien.get(c.jour) ?? 0) + 1);
    for (const n of parJourLien.values()) expect(n, `même lien « ${lien} » : 2 au plus par jour`).toBeLessThanOrEqual(2);
  }
}

const cibleMobile = (jour: string, o: Options = {}) => epingle("cible", jour, "10:30", { lien: "https://exemple.fr/p1", ...o });

describe("I1a · insertion d'une épingle au milieu du calendrier", () => {
  it("a) calendrier vide sauf la cible : elle va au jour J, heure gardée", () => {
    const creneaux = [cibleMobile("2026-12-20")];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r).toEqual({ ok: true, deplacements: [{ id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" }] });
  });

  it("b) jour J plein de mobiles : la cible prend 10:30, ce mobile part au 11 ; aucune règle violée", () => {
    const creneaux = [...jourPlein("2026-12-10", "j10-"), cibleMobile("2026-12-20")];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.deplacements).toEqual([
      { id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" },
      { id: "j10-1", ancienJour: "2026-12-10", nouveauJour: "2026-12-11" },
    ]);
    const final = appliquer(creneaux, r);
    controler(final);
    // Heure gardée : chaque déplacé garde l'heure de son créneau d'entrée.
    for (const d of r.deplacements) {
      const avant = creneaux.find((c) => c.id === d.id)!;
      const apres = final.find((c) => c.id === d.id)!;
      expect(apres.heure).toBe(avant.heure);
      expect(apres.jour).toBe(d.nouveauJour);
    }
  });

  it("b bis) le 11 est plein aussi : la cascade continue de jour en jour, heures gardées", () => {
    const creneaux = [...jourPlein("2026-12-10", "j10-"), ...jourPlein("2026-12-11", "j11-"), cibleMobile("2026-12-20")];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.deplacements).toEqual([
      { id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" },
      { id: "j10-1", ancienJour: "2026-12-10", nouveauJour: "2026-12-11" },
      { id: "j11-1", ancienJour: "2026-12-11", nouveauJour: "2026-12-12" },
    ]);
    controler(appliquer(creneaux, r));
  });

  it("c) jour J plein de NON mobiles : refus explicite, aucune exception", () => {
    const creneaux = [...jourPlein("2026-12-10", "j10-", false), cibleMobile("2026-12-20")];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.raison).toContain("n'a pas de place");
    expect(r.raison).toContain("10/12");
    expect(r.raison).toContain("10:30");
  });

  it("d) un non mobile le 11 à 10:30 : le mobile poussé saute au 12 et les non mobiles ne bougent jamais", () => {
    const creneaux = [
      epingle("nonMobileJ", "2026-12-10", "08:30", { mobile: false }),
      epingle("mobileJ", "2026-12-10", "10:30", { lien: "https://exemple.fr/p2" }),
      epingle("nonMobile11", "2026-12-11", "10:30", { mobile: false }),
      cibleMobile("2026-12-20"),
    ];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.deplacements).toEqual([
      { id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" },
      { id: "mobileJ", ancienJour: "2026-12-10", nouveauJour: "2026-12-12" },
    ]);
    expect(r.deplacements.map((d) => d.id)).not.toContain("nonMobileJ");
    expect(r.deplacements.map((d) => d.id)).not.toContain("nonMobile11");
    controler(appliquer(creneaux, r));
  });

  it("e) règle du lien : même lien + même tableau qu'un non mobile du 09 ⇒ 10 refusé (moins de 3 jours), 12 accepté", () => {
    const creneaux = [
      epingle("nonMobile09", "2026-12-09", "10:30", { mobile: false, tableau: A, lien: "https://exemple.fr/p1" }),
      cibleMobile("2026-12-20", { tableau: A, lien: "https://exemple.fr/p1" }),
    ];
    const refuse = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(refuse.ok).toBe(false);
    if (!refuse.ok) expect(refuse.raison).toContain("n'a pas de place");
    const accepte = planifierInsertion({ cibleId: "cible", jour: "2026-12-12", creneaux, maintenant: MAINTENANT });
    expect(accepte).toEqual({ ok: true, deplacements: [{ id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-12" }] });
  });

  it("f) refus : cible non mobile, cible inconnue, jour inexistant", () => {
    const nonMobile = cibleMobile("2026-12-20", { mobile: false });
    expect(planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux: [nonMobile], maintenant: MAINTENANT })).toEqual({
      ok: false,
      raison: "Cette épingle est déjà confiée au diffuseur : elle ne se déplace pas ici.",
    });
    expect(planifierInsertion({ cibleId: "inconnue", jour: "2026-12-10", creneaux: [cibleMobile("2026-12-20")], maintenant: MAINTENANT })).toEqual({
      ok: false,
      raison: "Épingle introuvable dans le calendrier de ce compte.",
    });
    expect(planifierInsertion({ cibleId: "cible", jour: "2026-02-30", creneaux: [cibleMobile("2026-12-20")], maintenant: MAINTENANT })).toEqual({
      ok: false,
      raison: "Jour invalide (AAAA-MM-JJ attendu).",
    });
  });

  it("g) plus de déplacements que le plafond : refus « Trop d'épingles »", () => {
    const debut = "2026-12-02";
    const jours = Array.from({ length: 70 }, (_, i) => jourPlus(debut, i));
    const creneaux: CreneauEpingle[] = [];
    for (const [i, jour] of jours.entries()) {
      // Le dernier jour est complété par la cible à 10:30 (4 mobiles seulement).
      const heures = i === jours.length - 1 ? HEURES.filter((h) => h !== "10:30") : HEURES;
      for (const heure of heures) creneaux.push(epingle(`m${i}-${heure}`, jour, heure, { lien: `https://exemple.fr/m${i}-${heure}` }));
    }
    creneaux.push(cibleMobile(jours[jours.length - 1]));
    const r = planifierInsertion({ cibleId: "cible", jour: jours[0], creneaux, maintenant: MAINTENANT });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.raison).toBe(`Trop d'épingles à pousser (${INSERTION_DEPLACEMENTS_MAX + 10}) : choisissez un jour plus lointain.`);
  });

  it("h) fonction pure et déterministe : deux ordres d'entrée différents rendent le même résultat exact", () => {
    const creneaux = [
      ...jourPlein("2026-12-10", "j10-"),
      ...jourPlein("2026-12-11", "j11-"),
      epingle("ancien1", "2026-12-15", "08:30", { lien: "https://exemple.fr/a1" }),
      epingle("ancien2", "2026-12-15", "09:30", { lien: "https://exemple.fr/a2" }),
      cibleMobile("2026-12-20"),
    ];
    const entree = { cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT };
    const attendu: ResultatInsertion = {
      ok: true,
      deplacements: [
        { id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" },
        { id: "j10-1", ancienJour: "2026-12-10", nouveauJour: "2026-12-11" },
        { id: "j11-1", ancienJour: "2026-12-11", nouveauJour: "2026-12-12" },
      ],
    };
    const direct = planifierInsertion(entree);
    const inverse = planifierInsertion({ ...entree, creneaux: [...creneaux].reverse() });
    expect(direct).toEqual(attendu);
    expect(inverse).toEqual(attendu);
    expect(direct).toEqual(inverse);
  });

  it("i) cible déjà au jour J : aucun déplacement", () => {
    const creneaux = [cibleMobile("2026-12-10"), epingle("autre", "2026-12-11", "10:30", { lien: "https://exemple.fr/p2" })];
    expect(planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT })).toEqual({ ok: true, deplacements: [] });
  });

  it("j) mobile déjà programmé en infraction (écart < 2 h), sans lien avec la cible : il ne bouge pas", () => {
    const creneaux = [
      epingle("ancien1", "2026-12-15", "08:30", { lien: "https://exemple.fr/a1" }),
      epingle("ancien2", "2026-12-15", "09:30", { lien: "https://exemple.fr/a2" }),
      cibleMobile("2026-12-20"),
    ];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r).toEqual({
      ok: true,
      deplacements: [{ id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" }],
    });
  });

  it("k) mobile à moins de 3 h de « maintenant » qui ne gêne pas : il reste en place", () => {
    // MAINTENANT = 01/12/2026 09:00 Paris ; 09:30 Paris est à 30 min de « maintenant ».
    const creneaux = [
      epingle("proche", "2026-12-01", "09:30", { lien: "https://exemple.fr/proche" }),
      epingle("cible", "2026-12-20", "12:30", { lien: "https://exemple.fr/p1" }),
    ];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-01", creneaux, maintenant: MAINTENANT });
    expect(r).toEqual({
      ok: true,
      deplacements: [{ id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-01" }],
    });
  });

  it("l) 5 mobiles déjà le jour J + la cible : le dernier mobile (16:00) est poussé, le jour finit à 5", () => {
    const heures = ["06:00", "08:00", "12:00", "14:00", "16:00"];
    const mobiles = heures.map((heure, i) =>
      epingle(`mobile-${heure}`, "2026-12-10", heure, { tableau: i % 2 ? B : A, lien: `https://exemple.fr/m${i}` }),
    );
    const cible = epingle("cible", "2026-12-20", "10:00", { lien: "https://exemple.fr/p1" });
    const creneaux = [...mobiles, cible];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.deplacements).toEqual([
      { id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" },
      { id: "mobile-16:00", ancienJour: "2026-12-10", nouveauJour: "2026-12-11" },
    ]);
    const final = appliquer(creneaux, r);
    expect(final.filter((c) => c.jour === "2026-12-10")).toHaveLength(5);
    controler(final);
  });

  it("m) 2 mobiles du même lien déjà le jour J + la cible : le dernier est poussé (2 par lien et par jour)", () => {
    const lien = "https://exemple.fr/meme";
    const creneaux = [
      epingle("mobileMatin", "2026-12-10", "08:00", { tableau: B, lien }),
      epingle("mobileAprem", "2026-12-10", "14:00", { tableau: C, lien }),
      epingle("cible", "2026-12-20", "10:00", { tableau: A, lien }),
    ];
    const r = planifierInsertion({ cibleId: "cible", jour: "2026-12-10", creneaux, maintenant: MAINTENANT });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.deplacements).toEqual([
      { id: "cible", ancienJour: "2026-12-20", nouveauJour: "2026-12-10" },
      { id: "mobileAprem", ancienJour: "2026-12-10", nouveauJour: "2026-12-13" },
    ]);
    const final = appliquer(creneaux, r);
    expect(final.filter((c) => c.jour === "2026-12-10")).toHaveLength(2);
    controler(final);
  });
});
