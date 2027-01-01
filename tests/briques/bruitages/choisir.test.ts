import { describe, expect, it } from "vitest";
import { choisirBruitages, ECART_MIN_SEC, gainBruitage, SOUS_VOIX_DB } from "@/briques/bruitages/choisir";
import { PALETTE } from "@/briques/bruitages/palette";

const pl = (id: string, modele: string, poseSec: number) => ({ id, modele, debutSec: poseSec - 0.3, poseSec });
const choisir = (x: Partial<Parameters<typeof choisirBruitages>[0]>) =>
  choisirBruitages({ plaquettes: [], chiffresDits: [], niveau: "dynamique", parMinute: 4, dureeSec: 60, volume: 0, ...x });

describe("choix des bruitages (D-11)", () => {
  it("un son à l'instant exact où la plaquette se pose", () => {
    const r = choisir({ plaquettes: [pl("a", "CarteChecklist", 5)] });
    // Liste : rôle « coche », absent tant que sa clé n'est pas donnée.
    expect(r).toEqual({ places: [], retires: 0 });
    const s = choisir({ plaquettes: [pl("b", "BadgeCompteur", 7.25)] }).places;
    expect(s).toEqual([{ elementId: "frappe-1", declencheur: "chiffre", debutSec: 7.25, dureeSec: 0.09, gainDb: -18, planId: "b" }]);
  });

  it("rôle selon la famille ; le plein écran prend le grave", () => {
    const r = choisir({ plaquettes: [pl("a", "BadgeCompteur", 5), pl("b", "dalle-claquee", 15), pl("c", "BadgeProfil", 25)], parMinute: 9 });
    // « BadgeProfil » est une étiquette (clic), rôle absent : sauté sans rien casser.
    expect(r.places.map((p) => [p.planId, p.elementId])).toEqual([["a", "frappe-1"], ["b", "grave-1"]]);
  });

  it("avec les clés, liste, carte et étiquette ont leur son", () => {
    const palette = PALETTE.map((s) => ({ ...s, cle: s.cle || `/essai/${s.id}.wav` }));
    const r = choisir({ plaquettes: [pl("a", "CarteChecklist", 5), pl("b", "EtiquetteTete", 15), pl("c", "BadgeProfil", 25)], parMinute: 9, palette });
    expect(r.places.map((p) => p.elementId)).toEqual(["coche-1", "clic-1", "clic-2"]);
  });

  it("jamais deux sons à moins de 3 s, même en « Intense » : le chiffre d'abord, l'autre est compté", () => {
    for (const ecart of [1, 2]) {
      const r = choisir({ plaquettes: [pl("a", "dalle-claquee", 10), pl("b", "BadgeCompteur", 10 + ecart)] });
      expect(r.places.map((p) => p.planId)).toEqual(["b"]);
      expect(r.retires).toBe(1);
    }
    expect(choisir({ plaquettes: [pl("a", "dalle-claquee", 10), pl("b", "BadgeCompteur", 10 + ECART_MIN_SEC)] }).places).toHaveLength(2);
  });

  it("aucun son pendant un chiffre dit, marge de 0,15 s comprise", () => {
    const chiffresDits = [{ debutSec: 12, finSec: 12.4 }];
    for (const t of [12.1, 12.5, 11.8]) {
      expect(choisir({ plaquettes: [pl("a", "BadgeCompteur", t)], chiffresDits }), String(t)).toEqual({ places: [], retires: 1 });
    }
    expect(choisir({ plaquettes: [pl("a", "BadgeCompteur", 12.56)], chiffresDits }).places).toHaveLength(1);
    expect(choisir({ plaquettes: [pl("a", "BadgeCompteur", 11.7)], chiffresDits }).places).toHaveLength(1);
  });

  it("le nombre par minute est tenu ; « Posé » et « Aucune » : zéro", () => {
    const plaquettes = [5, 15, 25, 35].map((t, i) => pl(`p${i}`, i % 2 ? "dalle-claquee" : "BadgeCompteur", t));
    expect(choisir({ plaquettes, parMinute: 2 })).toMatchObject({ retires: 2 });
    expect(choisir({ plaquettes, parMinute: 2 }).places).toHaveLength(2);
    for (const niveau of ["sobre", "aucun"] as const) expect(choisir({ plaquettes, niveau })).toEqual({ places: [], retires: 0 });
    expect(choisir({ plaquettes, parMinute: 0 }).places).toEqual([]);
  });

  it("jamais deux fois de suite le même fichier", () => {
    const deux = choisir({ plaquettes: [pl("a", "BadgeCompteur", 5), pl("b", "dalle-claquee", 15), pl("c", "duel-video", 25)] });
    expect(deux.places.map((p) => p.planId)).toEqual(["a", "b"]);
    expect(deux.retires).toBe(1);
  });

  it("ni après la fin de la vidéo, ni sur un modèle inconnu", () => {
    const r = choisir({ plaquettes: [pl("a", "BadgeCompteur", 59.99), pl("b", "inconnu", 5)] });
    expect(r).toEqual({ places: [], retires: 0 });
  });

  it("volume : 18 dB sous la voix à 0, jamais moins de 12, jamais plus de 24", () => {
    expect(SOUS_VOIX_DB).toBe(18);
    expect([0, 6, -6, 60, -60].map(gainBruitage)).toEqual([-18, -12, -24, -18, -18]);
    expect(gainBruitage(Number.NaN)).toBe(-18);
    expect(choisir({ plaquettes: [pl("a", "BadgeCompteur", 5)], volume: 6 }).places[0]!.gainDb).toBe(-12);
  });
});
