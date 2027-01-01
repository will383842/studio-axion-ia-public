/** B-16 : comparaison de la vidéo réécoutée à la prise, et décision. Mots fabriqués, aucune voix. */
import { describe, expect, it } from "vitest";
import type { CoupeFacecam } from "@/domaine/facecam";
import { comparerReecoute, decider } from "@/moteurs/montage-facecam/reecoute";
import { estHesitation, normaliser } from "@/briques/coupes/texte";
import { lireVerites } from "../../outils/banc-coupes/mesurer";

type Mot = { mot: string; debutSec: number; finSec: number; proba?: number };

/** Un mot toutes les 0,4 s, `proba` 0,9. */
const dire = (phrase: string, depart = 0): Mot[] => phrase.split(/\s+/).map((mot, i) => ({ mot, debutSec: +(depart + i * 0.4).toFixed(3), finSec: +(depart + i * 0.4 + 0.3).toFixed(3), proba: 0.9 }));
/** La suite entendue, aux instants des mots donnés. */
const entendre = (phrase: string) => dire(phrase).map(({ mot, debutSec, finSec }) => ({ mot, debutSec, finSec }));
const comparer = (attendu: string, entendu: string, raccordsSec: number[] = [1.2]) => comparerReecoute({ attendus: dire(attendu), entendus: entendre(entendu), raccordsSec });
const resume = (attendu: string, entendu: string, raccordsSec?: number[]) => comparer(attendu, entendu, raccordsSec).map((f) => [f.type, f.mot, f.sure]);

const PRISE = "Vos factures partent souvent avec du retard chaque mois";

describe("comparerReecoute", () => {
  it("tout est entendu : aucune faute", () => {
    expect(comparer(PRISE, PRISE)).toEqual([]);
    expect(comparer("L'équipe attend 45 devis.", "l' équipe attend quarante-cinq devis")).toEqual([]);
  });

  it("un mot rogné au raccord est trouvé et sûr", () => {
    const f = comparer(PRISE, "Vos factures partent avec du retard chaque mois");
    expect(f).toEqual([{ type: "manquant", mot: "souvent", instantSec: 1.2, sure: true }]);
  });

  it("mal entendu, des deux côtés pareil ou différemment : aucune faute", () => {
    expect(comparer("avec Certifexemple chaque mois", "avec Certifexemple chaque mois")).toEqual([]);
    expect(comparer("avec Certifexemple chaque mois", "avec certi exempt chaque mois")).toEqual([]);
    expect(comparer("avec Certifexemple chaque mois", "avec Calliopée chaque mois")).toEqual([]);
  });

  it("un mot dont la machine doutait (proba sous 0,5, ou absente) n'est pas une faute", () => {
    const entendus = entendre("Vos factures avec");
    for (const proba of [0.4, undefined]) {
      const attendus = dire("Vos factures partent avec").map((m) => (m.mot === "partent" ? { ...m, proba } : m));
      const montes = attendus.map((m) => (m.mot === "avec" ? { ...m } : m));
      expect(comparerReecoute({ attendus: montes, entendus, raccordsSec: [1] })).toEqual([]);
    }
  });

  it("deux mots de suite entendus deux fois, attendus une fois : un double, jamais sûr", () => {
    expect(resume(PRISE, "Vos factures partent souvent avec du retard avec du retard chaque mois")).toEqual([["double", "avec", false]]);
    expect(resume(PRISE, "Vos factures Vos factures partent souvent avec du retard chaque mois")).toEqual([["double", "Vos", false]]);
  });

  it("un seul mot redit n'est pas un double", () => {
    expect(comparer(PRISE, "Vos factures partent souvent avec avec du retard chaque mois")).toEqual([]);
    expect(comparer("rendez-vous aujourd'hui ici", "rendez-vous aujourd'hui aujourd'hui ici")).toEqual([]);
  });

  it("une répétition attendue deux fois n'est pas un double", () => {
    expect(comparer("un pas de plus un pas de plus", "un pas de plus un pas de plus")).toEqual([]);
  });

  it("un « euh » entendu là où aucun n'était attendu à moins de 0,3 s", () => {
    expect(resume(PRISE, "Vos factures partent euh souvent avec du retard chaque mois")).toEqual([["euh", "euh", false]]);
    const attendus = dire("Vos euh factures");
    expect(comparerReecoute({ attendus, entendus: entendre("Vos euh factures"), raccordsSec: [] })).toEqual([]);
    expect(comparerReecoute({ attendus, entendus: [{ mot: "euh", debutSec: 3, finSec: 3.2 }, ...entendre("Vos euh factures")], raccordsSec: [] }).map((f) => f.type)).toEqual(["euh"]);
  });

  it("un « euh » à la place d'un mot ne le fait pas passer pour mal entendu", () => {
    expect(resume(PRISE, "Vos factures partent euh avec du retard chaque mois")).toEqual([["manquant", "souvent", true], ["euh", "euh", false]]);
  });

  it("pas sûr : loin de tout raccord, ou mot de moins de trois lettres", () => {
    expect(resume(PRISE, "Vos factures partent avec du retard chaque mois", [3.1])).toEqual([["manquant", "souvent", false]]);
    expect(resume(PRISE, "Vos factures partent souvent avec retard chaque mois", [2])).toEqual([["manquant", "du", false]]);
    expect(resume(PRISE, "Vos factures partent avec du retard chaque mois", [])).toEqual([["manquant", "souvent", false]]);
    // 1,5 s après la fin du mot (1,2 à 1,5) : encore sûr.
    expect(resume(PRISE, "Vos factures partent avec du retard chaque mois", [3])).toEqual([["manquant", "souvent", true]]);
  });

  it("ne modifie pas ses entrées", () => {
    const o = { attendus: dire(PRISE), entendus: entendre("Vos factures"), raccordsSec: [1.2] };
    const avant = JSON.stringify(o);
    comparerReecoute(o);
    expect(JSON.stringify(o)).toBe(avant);
  });
});

const coupe = (type: CoupeFacecam["type"], debutSec: number, finSec: number): CoupeFacecam => ({ id: `${type}-${Math.round(debutSec * 100)}`, type, debutSec, finSec });
/** Deux passages gardés : raccord à 2 s de la vidéo montée, 2 à 4 s de la prise retirées. */
const GARDES = [{ debutSec: 0, finSec: 2 }, { debutSec: 4, finSec: 8 }];
const faute = (instantSec: number, sure = true) => ({ type: "manquant" as const, mot: "souvent", instantSec, sure });
const base = { retablies: [] as string[], gardes: GARDES, tour: 0 as const, tempsTropLong: false };

describe("decider", () => {
  it("un silence ou une hésitation du studio au raccord est rétabli", () => {
    for (const type of ["silence", "hesitation"] as const) {
      expect(decider({ ...base, fautes: [faute(1.6)], liste: [coupe(type, 2, 4)] })).toEqual({ retablir: [`${type}-200`] });
    }
  });

  it("jamais une reprise, un début, une fin ni une consigne : la phrase ratée reviendrait", () => {
    for (const type of ["reprise", "debut", "fin", "consigne"] as const) {
      expect(decider({ ...base, fautes: [faute(1.6)], liste: [coupe(type, 2, 4)] })).toEqual({ retablir: [] });
    }
  });

  it("la coupe du côté du mot : avant le raccord la première, après la dernière", () => {
    const liste = [coupe("silence", 2, 2.5), coupe("reprise", 2.5, 3.5), coupe("hesitation", 3.5, 4)];
    expect(decider({ ...base, fautes: [faute(1.6)], liste })).toEqual({ retablir: ["silence-200"] });
    expect(decider({ ...base, fautes: [faute(2)], liste })).toEqual({ retablir: ["hesitation-350"] });
    expect(decider({ ...base, fautes: [faute(1.6), faute(2), faute(1.7)], liste })).toEqual({ retablir: ["silence-200", "hesitation-350"] });
    // La reprise touche le mot : on ne va pas chercher le silence de l'autre côté d'elle.
    expect(decider({ ...base, fautes: [faute(1.6)], liste: [coupe("reprise", 2, 3), coupe("silence", 3, 4)] })).toEqual({ retablir: [] });
  });

  it("une coupe demandée par la personne (absente de la liste du studio) n'est pas contournée", () => {
    // 2 à 3 s : demandée ; 3 à 4 s : silence du studio, de l'autre côté du raccord.
    expect(decider({ ...base, fautes: [faute(1.6)], liste: [coupe("silence", 3, 4)] })).toEqual({ retablir: [] });
  });

  it("coupe déjà rétablie, faute pas sûre : rien", () => {
    expect(decider({ ...base, retablies: ["silence-200"], fautes: [faute(1.6)], liste: [coupe("silence", 2, 4)] })).toEqual({ retablir: [] });
    expect(decider({ ...base, fautes: [faute(1.6, false)], liste: [coupe("silence", 2, 4)] })).toEqual({ retablir: [] });
  });

  it("une seule fois : au second tour, ou montage trop long, rien", () => {
    const o = { ...base, fautes: [faute(1.6)], liste: [coupe("silence", 2, 4)] };
    expect(decider({ ...o, tour: 1 })).toEqual({ retablir: [] });
    expect(decider({ ...o, tempsTropLong: true })).toEqual({ retablir: [] });
  });

  it("au tout début de la vidéo, la coupe avant le premier passage gardé", () => {
    expect(decider({ ...base, gardes: [{ debutSec: 1, finSec: 5 }], fautes: [faute(0)], liste: [coupe("hesitation", 0, 1)] })).toEqual({ retablir: ["hesitation-0"] });
  });
});

describe("banc : écoutes fabriquées des 12 prises (pas la vraie machine)", () => {
  const prises = lireVerites().map((v) => v.mots.filter((m) => m.role === "voulu").map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec, proba: 0.9 })));

  it("la même écoute : aucune fausse alerte", () => {
    expect(prises).toHaveLength(12);
    for (const attendus of prises) expect(comparerReecoute({ attendus, entendus: attendus, raccordsSec: [] })).toEqual([]);
  });

  it("chaque mot d'au moins trois lettres, retiré seul de l'écoute, est trouvé et sûr, sans autre alerte", () => {
    let retires = 0;
    for (const attendus of prises) {
      attendus.forEach((m, i) => {
        // « Ben » (un prénom du banc) se lit comme une hésitation : jamais signalé manquant.
        if (normaliser(m.mot).length < 3 || estHesitation(m.mot)) return;
        retires++;
        const f = comparerReecoute({ attendus, entendus: attendus.filter((_, k) => k !== i), raccordsSec: [m.debutSec] });
        expect(f.map((x) => [x.type, x.mot, x.sure])).toEqual([["manquant", m.mot, true]]);
      });
    }
    expect(retires).toBeGreaterThan(100);
  });
});
