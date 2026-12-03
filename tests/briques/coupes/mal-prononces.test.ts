import { describe, expect, it } from "vitest";
import type { MotHorodate } from "@/domaine/types";
import { MOTS_MAL_PRONONCES_ACTIF, motsSuspects } from "@/briques/coupes/mal-prononces";

const m = (mot: string, debutSec: number, finSec: number): MotHorodate => ({ mot, debutSec, finSec });

/** Pose les mots d'une phrase régulièrement dans [debut, fin] (le dernier mot finit à `fin`). */
function dire(phrase: string, debut: number, fin: number): MotHorodate[] {
  const mots = phrase.split(/\s+/).filter(Boolean);
  const pas = (fin - debut) / mots.length;
  return mots.map((mot, i) => ({ mot, debutSec: +(debut + i * pas).toFixed(3), finSec: +(i === mots.length - 1 ? fin : debut + (i + 1) * pas - pas * 0.15).toFixed(3) }));
}

describe("mots mal prononcés (signalement pur, aucune coupe)", () => {
  it("reste ÉTEINT : aucun appelant dans la chaîne existante", () => {
    expect(MOTS_MAL_PRONONCES_ACTIF).toBe(false);
  });

  it("phrase entendue telle quelle : rien à signaler", () => {
    const texte = "Bonjour, je suis Will, fondateur d'Axion-IA.";
    expect(motsSuspects(texte, dire(texte, 70, 73.5))).toEqual([]);
  });

  it("majuscules, accents et ponctuation ne changent rien", () => {
    const texte = "Le Château d'Axion-IA, c'est magnifique !";
    expect(motsSuspects(texte, dire("le chateau d'axion ia c'est magnifique", 0, 4))).toEqual([]);
  });

  it("un mot du texte collé (« l'entreprise ») s'aligne sur la transcription", () => {
    expect(motsSuspects("l'entreprise grandit", [m("l'entreprise", 0, 0.8), m("grandit", 0.9, 1.3)])).toEqual([]);
  });

  it("un mot remplacé : le mot dit et son temps", () => {
    const mots = [m("le", 0, 0.2), m("chien", 0.3, 0.6), m("noir", 0.7, 0.9), m("dort", 1, 1.2)];
    expect(motsSuspects("le chat noir dort", mots)).toEqual([{ attendu: "chat", entendu: "chien", debutSec: 0.3, finSec: 0.6 }]);
  });

  it("un mot manquant : aucun mot entendu, pointé à la fin du mot aligné précédent", () => {
    const mots = [m("je", 0, 0.2), m("suis", 0.3, 0.5), m("content", 0.6, 1)];
    expect(motsSuspects("je suis très content", mots)).toEqual([{ attendu: "très", entendu: null, debutSec: 0.5, finSec: 0.5 }]);
  });

  it("un mot manquant en tête de phrase : pointé au début du mot dit suivant", () => {
    const mots = [m("je", 0.5, 0.7), m("suis", 0.8, 1), m("content", 1.1, 1.5)];
    expect(motsSuspects("vraiment je suis content", mots)).toEqual([{ attendu: "vraiment", entendu: null, debutSec: 0.5, finSec: 0.5 }]);
  });

  it("les mots dits en plus sont ignorés", () => {
    const mots = [m("je", 0, 0.2), m("suis", 0.3, 0.5), m("vraiment", 0.55, 0.8), m("content", 0.85, 1.2)];
    expect(motsSuspects("je suis content", mots)).toEqual([]);
  });

  it("une hésitation n'est jamais un mot mal prononcé", () => {
    const mots = [m("je", 0, 0.2), m("euh", 0.25, 0.4), m("suis", 0.45, 0.7), m("content", 0.75, 1.1)];
    expect(motsSuspects("je suis content", mots)).toEqual([]);
  });

  it("passage sans rapport : rien n'est signalé", () => {
    expect(motsSuspects("le château est vraiment magnifique aujourd'hui", dire("bonjour à tous", 0, 2))).toEqual([]);
  });

  it("moins de la moitié des mots alignés : rien n'est signalé", () => {
    expect(motsSuspects("le château est grand", dire("le monument", 0, 2))).toEqual([]);
  });

  it("exactement la moitié alignée : le reste est signalé (bord de la règle)", () => {
    const mots = [m("le", 0, 0.2), m("chateau", 0.3, 0.6), m("tour", 0.7, 0.9), m("haut", 1, 1.2)];
    expect(motsSuspects("le château est grand", mots)).toEqual([
      { attendu: "est", entendu: "tour", debutSec: 0.7, finSec: 0.9 },
      { attendu: "grand", entendu: "haut", debutSec: 1, finSec: 1.2 },
    ]);
  });

  it("les mots sont rendus tels qu'ils sont écrits (texte validé et transcription)", () => {
    const mots = [m("Le", 0, 0.2), m("Manon", 0.3, 0.6), m("noir", 0.7, 0.9), m("et", 1, 1.1), m("blanc", 1.2, 1.5)];
    expect(motsSuspects("Le Château, noir et blanc.", mots)).toEqual([{ attendu: "Château,", entendu: "Manon", debutSec: 0.3, finSec: 0.6 }]);
  });

  it("entrées vides : rien", () => {
    expect(motsSuspects("", [m("bonjour", 0, 0.5)])).toEqual([]);
    expect(motsSuspects("bonjour", [])).toEqual([]);
    expect(motsSuspects("... !", [m("bonjour", 0, 0.5)])).toEqual([]);
    expect(motsSuspects("bonjour", [m("euh", 0, 0.3)])).toEqual([]);
  });

  it("ne lève jamais, même sur des entrées bancales", () => {
    expect(motsSuspects(undefined as unknown as string, [m("bonjour", 0, 1)])).toEqual([]);
    expect(motsSuspects("bonjour tout le monde", undefined as unknown as MotHorodate[])).toEqual([]);
    expect(motsSuspects("bonjour tout le monde", [{ mot: "bonjour" } as MotHorodate, null as unknown as MotHorodate, { mot: 42 } as unknown as MotHorodate])).toEqual([]);
    // Une entrée sans horodatage est écartée ; le signalement des autres mots est gardé tel quel.
    const mots = [m("le", 0, 0.2), { mot: "chien" } as MotHorodate, m("noir", 0.7, 0.9), m("dort", 1, 1.2)];
    expect(motsSuspects("le chat noir dort", mots)).toEqual([{ attendu: "chat", entendu: null, debutSec: 0.2, finSec: 0.2 }]);
  });

  it("ne modifie pas les entrées", () => {
    const mots = [m("le", 0, 0.2), m("chien", 0.3, 0.6), m("noir", 0.7, 0.9)];
    const copie = structuredClone(mots);
    motsSuspects("le chat noir", mots);
    expect(mots).toEqual(copie);
  });
});
