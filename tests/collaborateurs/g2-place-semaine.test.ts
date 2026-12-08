/**
 * G2 · `prochainePlaceSemaine` : au plus un collaborateur par réseau et par semaine (lundi-dimanche, Paris), règle DURE.
 * Fonction pure : aucun réseau, aucune horloge système.
 */
import { describe, expect, it } from "vitest";
import { ajouterJoursParis } from "@/lib/horloge-paris";
import { prochainePlaceSemaine, lundiDeLaSemaine, type OccupeCollab } from "@/domaine/cadence/place-collaborateur";

// 2026-12-07 est un lundi.
const AUJOURDHUI = "2026-12-07";
const occupe = (reseau: string, jour: string, id = `collab-aaaaaaaaaaaaaaaa-${reseau}`): OccupeCollab => ({ creneauId: id, reseau, jour });

describe("G2 · lundiDeLaSemaine", () => {
  it("rend le lundi de la semaine de Paris", () => {
    expect(lundiDeLaSemaine("2026-12-07")).toBe("2026-12-07");
    expect(lundiDeLaSemaine("2026-12-13")).toBe("2026-12-07");
    expect(lundiDeLaSemaine("2026-12-14")).toBe("2026-12-14");
  });
});

describe("G2 · prochainePlaceSemaine", () => {
  const options = { aujourdhui: AUJOURDHUI, heures: ["08:00", "18:00"] };

  it("calendrier vide : demain, première heure de cadence", () => {
    expect(prochainePlaceSemaine("instagram", [], options)).toMatchObject({ jour: "2026-12-08", heure: "08:00" });
  });

  it("deux pages la même semaine : deux semaines différentes sur chaque réseau", () => {
    for (const reseau of ["linkedin", "instagram", "facebook"] as const) {
      const a = prochainePlaceSemaine(reseau, [], options);
      const b = prochainePlaceSemaine(reseau, [occupe(reseau, a.jour)], options);
      expect(lundiDeLaSemaine(b.jour)).not.toBe(lundiDeLaSemaine(a.jour));
      expect(b.jour > a.jour).toBe(true);
    }
  });

  it("un créneau collab sur un AUTRE réseau ne bloque pas celui-ci", () => {
    expect(prochainePlaceSemaine("facebook", [occupe("instagram", "2026-12-08")], options).jour).toBe("2026-12-08");
  });

  it("un créneau qui n'est pas de source collaborateur ne compte pas", () => {
    expect(prochainePlaceSemaine("instagram", [occupe("instagram", "2026-12-08", "autre-créneau")], options).jour).toBe("2026-12-08");
  });

  it("LinkedIn n'est jamais le week-end : un vendredi soir, la place passe au lundi suivant", () => {
    const place = prochainePlaceSemaine("linkedin", [], { aujourdhui: "2026-12-11", heures: ["08:00"] }); // demain = samedi 12
    expect(place.jour).toBe("2026-12-14");
  });

  it("LinkedIn : sur 60 semaines successives, aucune place un samedi ou un dimanche", () => {
    const occ: OccupeCollab[] = [];
    for (let i = 0; i < 60; i++) {
      const p = prochainePlaceSemaine("linkedin", occ, options);
      const jourSemaine = new Date(`${p.jour}T12:00:00Z`).getUTCDay();
      expect([0, 6]).not.toContain(jourSemaine);
      occ.push(occupe("linkedin", p.jour, `collab-${String(i).padStart(16, "0")}-linkedin`));
    }
    expect(new Set(occ.map((o) => lundiDeLaSemaine(o.jour))).size).toBe(60);
  });

  it("Instagram et Facebook peuvent tomber un week-end", () => {
    expect(prochainePlaceSemaine("instagram", [], { aujourdhui: "2026-12-11", heures: ["08:00"] }).jour).toBe("2026-12-12");
  });

  it("un créneau collab déjà dans la semaine EN COURS, avant demain, la fait sauter", () => {
    expect(prochainePlaceSemaine("instagram", [occupe("instagram", "2026-12-07")], options).jour).toBe("2026-12-14");
  });

  it("rend le nombre de semaines d'attente (pour l'alerte de file)", () => {
    const occ = [0, 1, 2, 3, 4].map((i) => occupe("instagram", ajouterJoursParis("2026-12-08", 7 * i), `collab-${String(i).padStart(16, "0")}-instagram`));
    expect(prochainePlaceSemaine("instagram", occ, options).semainesDAttente).toBe(5);
    expect(prochainePlaceSemaine("instagram", [], options).semainesDAttente).toBe(0);
  });

  it("sans heure de cadence : refus clair (jamais une heure inventée)", () => {
    expect(() => prochainePlaceSemaine("instagram", [], { aujourdhui: AUJOURDHUI, heures: [] })).toThrow();
  });
});
