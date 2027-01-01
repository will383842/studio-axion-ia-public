/**
 * Banc des coupes (fiche B-01) : la vérité des 12 prises est relue contre le son, la note est essayée sur une petite
 * vérité écrite à la main, et le moteur ne doit faire moins bien que `depart.json` sur aucune prise. Aucun réseau, aucun
 * fichier écrit.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import depart from "../../outils/banc-coupes/depart.json";
import { couper, DOSSIER_PRISES, lireVerites, noterPrise, type VeritePrise } from "../../outils/banc-coupes/mesurer";

/** Fréquence, voies, bits et nombre d'échantillons, lus dans l'en-tête STREAMINFO du FLAC. */
function enteteFlac(chemin: string) {
  const b = readFileSync(chemin);
  expect(b.toString("latin1", 0, 4)).toBe("fLaC");
  // 20 bits de fréquence, 3 de voies, 5 de profondeur, 36 d'échantillons, à partir de l'octet 18.
  const debut = b.readUInt32BE(18);
  return { hz: debut >>> 12, voies: ((debut >>> 9) & 7) + 1, bits: ((debut >>> 4) & 31) + 1, echantillons: (debut & 15) * 2 ** 32 + b.readUInt32BE(22) };
}

const petite: VeritePrise = {
  version: 1, nom: "petite", dureeSec: 6, voix: "aucune", licenceVoix: "aucune", graine: 1,
  mots: [
    { texte: "bonjour", debutSec: 0.2, finSec: 0.8, role: "reprise-ratee" },
    { texte: "bonjour", debutSec: 1.6, finSec: 2.2, role: "voulu" },
    { texte: "euh", debutSec: 2.4, finSec: 2.9, role: "euh" },
    { texte: "à", debutSec: 3, finSec: 3.1, role: "voulu" },
    { texte: "tous", debutSec: 4, finSec: 4.6, role: "voulu" },
  ],
  silences: [{ debutSec: 0.8, finSec: 1.6 }, { debutSec: 3.1, finSec: 4 }, { debutSec: 4.6, finSec: 6 }],
  reprises: [{ rates: [[0, 0]], gardee: [1, 1] }],
  coupesAttendues: [],
};
const coupe = (debutSec: number, finSec: number) => ({ debutSec, finSec });

describe("noterPrise", () => {
  it("note des coupes parfaites", () => {
    const note = noterPrise(petite, [coupe(0, 1.5), coupe(2.35, 2.95), coupe(3.2, 3.9), coupe(4.7, 6)]);
    expect(note).toEqual({ nom: "petite", motsVoulusGardes: 3, motsVoulus: 3, motsRognes: 0, motsRetiresATort: 0, euhRetires: 1, euh: 1, reprisesBonnes: 1, reprises: 1, blancsTraites: 3, blancs: 3 });
  });

  it("voit une fausse coupe au milieu d'un mot", () => {
    expect(noterPrise(petite, [coupe(4.2, 4.4)]).motsRognes).toBe(1);
    expect(noterPrise(petite, [coupe(3.03, 3.06)]).motsRetiresATort).toBe(0);
  });

  it("tolère 0,08 s au bord, pas davantage", () => {
    expect(noterPrise(petite, [coupe(4.52, 5)]).motsRognes).toBe(0);
    expect(noterPrise(petite, [coupe(4.5, 5)]).motsRognes).toBe(1);
    expect(noterPrise(petite, [coupe(3.97, 4.53)]).motsRetiresATort).toBe(1);
  });

  it("compte un mot retiré par deux coupes qui se touchent", () => {
    const note = noterPrise(petite, [coupe(3.9, 4.3), coupe(4.3, 4.7)]);
    expect(note).toMatchObject({ motsRetiresATort: 1, motsRognes: 0, motsVoulusGardes: 2 });
  });

  it("voit un « vous vous » voulu dont un mot est retiré", () => {
    const vous: VeritePrise = {
      ...petite,
      mots: [
        { texte: "vous", debutSec: 1, finSec: 1.3, role: "voulu" },
        { texte: "vous", debutSec: 1.4, finSec: 1.7, role: "voulu" },
      ],
      reprises: [],
    };
    expect(noterPrise(vous, [coupe(0.95, 1.35)])).toMatchObject({ motsRetiresATort: 1, motsRognes: 0, motsVoulusGardes: 1 });
    expect(noterPrise(vous, [])).toMatchObject({ motsRetiresATort: 0, motsRognes: 0, motsVoulusGardes: 2 });
  });

  it("exige 80 % d'un « euh » et la version gardée d'une reprise", () => {
    expect(noterPrise(petite, [coupe(2.4, 2.75)]).euhRetires).toBe(0);
    expect(noterPrise(petite, [coupe(2.4, 2.81)]).euhRetires).toBe(1);
    expect(noterPrise(petite, [coupe(0, 2.3)]).reprisesBonnes).toBe(0);
    expect(noterPrise(petite, []).reprisesBonnes).toBe(0);
  });
});

describe("les 12 prises", () => {
  const verites = lireVerites();

  it("sont au complet, de synthèse, et pèsent moins de 6 Mo", () => {
    expect(verites.map((v) => v.nom)).toEqual(Array.from({ length: 12 }, (_, i) => `cas-${String(i + 1).padStart(2, "0")}`));
    const octets = readdirSync(DOSSIER_PRISES).reduce((s, f) => s + statSync(join(DOSSIER_PRISES, f)).size, 0);
    expect(octets).toBeLessThan(6_000_000);
  });

  it.each(verites)("$nom : vérité relue contre le son", (v) => {
    const son = enteteFlac(join(DOSSIER_PRISES, `${v.nom}.flac`));
    expect(son).toMatchObject({ hz: 16000, voies: 1, bits: 16 });
    expect(v.dureeSec).toBeCloseTo(son.echantillons / son.hz, 3);
    expect(v.dureeSec).toBeGreaterThanOrEqual(20);
    expect(v.dureeSec).toBeLessThanOrEqual(40);
    let t = 0;
    for (const m of v.mots) {
      expect(m.debutSec).toBeGreaterThanOrEqual(t);
      expect(m.finSec).toBeGreaterThan(m.debutSec);
      t = m.finSec;
    }
    expect(t).toBeLessThanOrEqual(v.dureeSec);
    for (const s of v.silences) {
      expect(s.finSec).toBeGreaterThan(s.debutSec);
      expect(v.mots.some((m) => m.debutSec < s.finSec && m.finSec > s.debutSec)).toBe(false);
    }
    for (const r of v.reprises) {
      for (const [a, b] of r.rates) for (let i = a; i <= b; i++) expect(v.mots[i].role).toBe("reprise-ratee");
      for (let i = r.gardee[0]; i <= r.gardee[1]; i++) expect(v.mots[i].role).toBe("voulu");
    }
  });

  it.each(verites)("$nom : le moteur ne fait pas moins bien qu'au départ", (v) => {
    const avant = depart.notes.find((n) => n.nom === v.nom)!;
    const note = noterPrise(v, couper(v));
    for (const cle of ["motsRetiresATort", "motsRognes"] as const) expect(note[cle], cle).toBeLessThanOrEqual(avant[cle]);
    for (const cle of ["motsVoulusGardes", "euhRetires", "reprisesBonnes", "blancsTraites"] as const) expect(note[cle], cle).toBeGreaterThanOrEqual(avant[cle]);
  });
});
