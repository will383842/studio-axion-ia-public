/** B-08 : marges, respiration et rythme des coupes. Son décrit par des nombres : aucune voix, aucun média. */
import { describe, expect, it, vi } from "vitest";

import { noterPrise, lireVerites, type VeritePrise } from "../../../outils/banc-coupes/mesurer";
import { calculerCoupes } from "@/briques/coupes";
import type { MesureSon } from "@/briques/coupes/au-creux";
import {
  coupeDuBlanc,
  euhColle,
  finirAuRythme,
  MARGES_MOT,
  partager,
  reprendreIdentifiants,
  respirationEntiere,
  respirations,
  RYTHMES_COUPES,
  sansPlanEclair,
  type RythmeCoupes,
} from "@/briques/coupes/rythme-coupes";
import type { CoupeFacecam } from "@/domaine/facecam";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { passerCommande, scenarioNu } from "../../facecam/aide-chaine";

vi.mock("@/briques/coupes", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("@/briques/coupes")>();
  return { ...vrai, calculerCoupes: vi.fn(vrai.calculerCoupes) };
});

/** Les règles que la chaîne passe au moteur de coupes pour un style donné. */
async function reglesDeLaChaine(coupes: Record<string, unknown>): Promise<Record<string, unknown>> {
  vi.mocked(calculerCoupes).mockClear();
  await passerCommande(() => {
    const m = scenarioNu();
    m.commande.styles = { ...m.commande.styles, styleVerrouille: { ...STYLE_NEUTRE, coupes: { ...STYLE_NEUTRE.coupes, ...coupes } } } as typeof m.commande.styles;
    return m;
  });
  return vi.mocked(calculerCoupes).mock.calls[0][0].regles as Record<string, unknown>;
}

const RYTHMES: RythmeCoupes[] = ["serre", "naturel", "pose"];
const CADENCES = [25, 30];

type Plage = { debutSec: number; finSec: number };
const plage = (debutSec: number, finSec: number): Plage => ({ debutSec, finSec });

/** Mesure fabriquée : `silences` donnés, `souffles` = hors silence avec parole peu probable, ailleurs de la parole. */
function mesure(duree: number, silences: Plage[] = [], souffles: Plage[] = []): MesureSon {
  const pasSec = 0.01;
  const dans = (t: number, l: Plage[]) => l.some((p) => t >= p.debutSec && t < p.finSec);
  const pas = Array.from({ length: Math.round(duree / pasSec) }, (_, i) => (i + 0.5) * pasSec);
  return {
    pasSec,
    energieDb: pas.map((t) => (dans(t, silences) ? -70 : -20)),
    silences,
    parole: { pasSec, probabilite: pas.map((t) => (dans(t, silences) || dans(t, souffles) ? 0.05 : 0.9)) },
  };
}

const coupe = (type: CoupeFacecam["type"], debutSec: number, finSec: number): CoupeFacecam => ({ id: `${type}-${Math.round(debutSec * 100)}`, type, debutSec, finSec });
const mot = (mot: string, debutSec: number, finSec: number) => ({ mot, debutSec, finSec });

describe("le tableau des rythmes", () => {
  it.each([
    ["serre", 0.14, 0.14],
    ["naturel", 0.18, 0.14],
    ["pose", 0.28, 0.2],
  ] as const)("%s : entre phrases puis dans une phrase", (rythme, entre, dans) => {
    expect(RYTHMES_COUPES[rythme]).toEqual({ entrePhrasesSec: entre, dansLaPhraseSec: dans });
  });
});

describe("marges autour des mots", () => {
  it("au moins 80 ms après et 60 ms avant ; le surplus garde la même proportion", () => {
    expect(MARGES_MOT).toEqual({ apresSec: 0.08, avantSec: 0.06 });
    expect(partager(1, 0.14)).toEqual({ apresSec: 0.08, avantSec: 0.06 });
    expect(partager(1, 0.1)).toEqual({ apresSec: 0.08, avantSec: 0.06 });
    expect(partager(1, 0.28)).toEqual({ apresSec: 0.16, avantSec: 0.12 });
  });

  it.each(CADENCES)("blancs de 0,20, 0,30 et 0,80 s à %i images/s : marges tenues avant et après l'arrondi", (imagesParSec) => {
    for (const rythme of RYTHMES) {
      for (const blanc of [0.2, 0.3, 0.8]) {
        const mots = [mot("les", 0.51, 1.013), mot("puis", 1.013 + blanc, 2.5)];
        const c = coupeDuBlanc({ finAvant: 1.013, debutApres: 1.013 + blanc, cibleSec: RYTHMES_COUPES[rythme].dansLaPhraseSec, seuilSilenceSec: 0.25, imagesParSec });
        if (blanc < 0.25) {
          expect(c).toBeNull();
          continue;
        }
        expect(c!.debutSec - 1.013).toBeGreaterThanOrEqual(0.08 - 1e-9);
        expect(1.013 + blanc - c!.finSec).toBeGreaterThanOrEqual(0.06 - 1e-9);
        const r = finirAuRythme({ coupes: [coupe("silence", c!.debutSec, c!.finSec)], motsGardes: mots, dureeSec: 3, imagesParSec }).coupes;
        for (const x of r) {
          expect(x.debutSec - 1.013).toBeGreaterThanOrEqual(0.08 - 1 / imagesParSec);
          expect(1.013 + blanc - x.finSec).toBeGreaterThanOrEqual(0.06 - 1 / imagesParSec);
          expect(x.debutSec).toBeGreaterThanOrEqual(1.013);
          expect(x.finSec).toBeLessThanOrEqual(1.013 + blanc);
          expect(x.debutSec * imagesParSec).toBeCloseTo(Math.round(x.debutSec * imagesParSec), 1);
        }
      }
    }
  });

  it("blanc de moins de 140 ms : aucune coupe sans mot retiré ; avec un mot retiré, le calcul d'aujourd'hui", () => {
    const e = { finAvant: 1, debutApres: 1.13, cibleSec: 0.14, seuilSilenceSec: 0.05, imagesParSec: 25 };
    expect(coupeDuBlanc(e)).toBeNull();
    expect(coupeDuBlanc({ ...e, retires: [plage(1.03, 1.1)] })).toEqual({ debutSec: 1.02, finSec: 1.11 });
  });

  it("la marge ne garde jamais un morceau du mot retiré", () => {
    const c = coupeDuBlanc({ finAvant: 1, debutApres: 2, retires: [plage(1.05, 1.96)], cibleSec: 0.28, seuilSilenceSec: 0.25, imagesParSec: 25 })!;
    expect(c.debutSec).toBeCloseTo(1.03, 6);
    expect(c.finSec).toBeCloseTo(1.98, 6);
  });

  it("une borne qui entre dans un mot gardé en est sortie", () => {
    const [c] = finirAuRythme({ coupes: [coupe("silence", 0.96, 2.04)], motsGardes: [mot("les", 0.5, 1), mot("puis", 2, 2.5)], dureeSec: 3, imagesParSec: 25 }).coupes;
    expect([c.debutSec, c.finSec]).toEqual([1, 2]);
  });
});

describe("« euh » collé", () => {
  const motsColles = [mot("alors", 0.5, 1), mot("puis", 1.4, 2)];
  const euh = plage(1, 1.4);
  const passer = (silence: number) => {
    const m = mesure(3, [plage(1 - silence, 1), plage(1.4, 1.4 + silence)]);
    return finirAuRythme({ coupes: [coupe("hesitation", 1, 1.4)], motsGardes: motsColles, euhs: [euh], mesureSon: m, dureeSec: 3, imagesParSec: 25 });
  };

  it("silence réel de 0,10 s : gardé et noté en doute", () => {
    const r = passer(0.1);
    expect(r.coupes).toEqual([]);
    expect(r.doutes).toEqual([{ ...coupe("hesitation", 1, 1.4), niveau: "doute", raisons: ["euh-colle"] }]);
  });

  it("un long blanc à côté d'un « euh » collé est tout de même raccourci, le « euh » reste entier", () => {
    const r = finirAuRythme({
      coupes: [coupe("hesitation", 1.08, 2.44)],
      motsGardes: [mot("alors", 0.5, 1), mot("puis", 2.5, 3)],
      euhs: [plage(2.2, 2.5)],
      mesureSon: mesure(4, [plage(1, 2.2)]),
      dureeSec: 4,
      imagesParSec: 25,
    });
    expect(r.doutes.map((d) => d.raisons)).toEqual([["euh-colle"]]);
    expect(r.coupes.map((c) => c.type)).toEqual(["silence"]);
    expect(r.coupes[0].finSec).toBeLessThanOrEqual(2.14 + 1e-9);
    expect(r.coupes[0].debutSec).toBeGreaterThanOrEqual(1.08 - 1e-9);
  });

  it("silence réel de 0,30 s : coupé, même si les heures des mots se touchent", () => {
    // La transcription colle les trois mots ; le son, lui, a 0,30 s de silence de chaque côté du « euh ».
    const r = finirAuRythme({
      coupes: [coupe("hesitation", 1.04, 1.76)],
      motsGardes: [mot("alors", 0.5, 1), mot("puis", 1.8, 2.4)],
      euhs: [plage(1, 1.8)],
      mesureSon: mesure(3, [plage(0.85, 1.15), plage(1.55, 1.85)]),
      dureeSec: 3,
      imagesParSec: 25,
    });
    expect(r.doutes).toEqual([]);
    expect(r.coupes).toHaveLength(1);
  });

  it("un seul voisin collé suffit ; le début et la fin de prise comptent comme un silence", () => {
    const m = mesure(3, [plage(0.7, 1), plage(1.4, 1.5)]);
    expect(euhColle(m, euh, 1, 1.4)).toBe(true);
    expect(euhColle(mesure(3, [plage(0.4, 0.8)]), plage(0.1, 0.4), 0, 0.8)).toBe(false);
    expect(euhColle(mesure(3, [plage(2.2, 2.6)]), plage(2.6, 3), 2.2, 3)).toBe(false);
  });

  it("sans mesure de parole : ni « euh » collé ni respiration", () => {
    const r = finirAuRythme({ coupes: [coupe("hesitation", 1, 1.4)], motsGardes: motsColles, euhs: [euh], mesureSon: { ...mesure(3), parole: null }, dureeSec: 3, imagesParSec: 25 });
    expect(r.doutes).toEqual([]);
    expect(r.coupes).toHaveLength(1);
  });
});

describe("respirations", () => {
  it("un souffle est hors silence, parole peu probable, d'au moins 120 ms", () => {
    const m = mesure(4, [plage(1, 1.2), plage(1.5, 2)], [plage(1.2, 1.5), plage(2.5, 2.6)]);
    expect(respirations(m, 0.9, 3)).toEqual([plage(1.2, 1.5)]);
    expect(respirations({ ...m, parole: null }, 0.9, 3)).toEqual([]);
  });

  it("une coupe qui entame un souffle s'élargit si la marge tient, sinon recule", () => {
    const bornes = { min: 1.08, max: 2.94 };
    expect(respirationEntiere(plage(1.5, 2.5), [plage(1.4, 1.6)], bornes)).toEqual(plage(1.4, 2.5));
    expect(respirationEntiere(plage(1.1, 2.5), [plage(1.02, 1.2)], bornes)).toEqual(plage(1.2, 2.5));
    expect(respirationEntiere(plage(1.5, 2.5), [plage(2.4, 2.7)], bornes)).toEqual(plage(1.5, 2.7));
    expect(respirationEntiere(plage(1.5, 2.9), [plage(2.8, 3)], bornes)).toEqual(plage(1.5, 2.8));
  });

  it.each(CADENCES)("souffle à cheval sur chaque borne à %i images/s : jamais coupé en deux", (imagesParSec) => {
    const mots = [mot("les", 0.5, 1), mot("puis", 3, 3.5)];
    for (const souffle of [plage(1.31, 1.53), plage(2.47, 2.71), plage(1.01, 1.27), plage(2.77, 2.99)]) {
      const m = mesure(4, [plage(1, souffle.debutSec), plage(souffle.finSec, 3)], [souffle]);
      // Bornes posées au milieu du souffle.
      const milieu = (souffle.debutSec + souffle.finSec) / 2;
      const depart = milieu < 2 ? coupe("silence", milieu, 2.5) : coupe("silence", 1.5, milieu);
      const r = finirAuRythme({ coupes: [depart], motsGardes: mots, mesureSon: m, dureeSec: 4, imagesParSec });
      expect(r.doutes).toEqual([]);
      expect(r.coupes).toHaveLength(1);
      for (const c of r.coupes) {
        const commun = Math.max(0, Math.min(c.finSec, souffle.finSec) - Math.max(c.debutSec, souffle.debutSec));
        expect(Math.min(commun, souffle.finSec - souffle.debutSec - commun)).toBeLessThan(0.011);
      }
    }
  });

  it("la pause d'une chute n'est pas touchée", () => {
    const e = {
      coupes: [coupe("reprise", 1.2, 2.48)],
      motsGardes: [mot("les", 0.5, 1), mot("puis", 3, 3.5)],
      mesureSon: mesure(4, [plage(1, 2.4), plage(2.7, 3)], [plage(2.4, 2.7)]),
      dureeSec: 4,
      imagesParSec: 25,
    };
    const [c] = finirAuRythme({ ...e, chutes: [plage(2.48, 3)] }).coupes;
    expect([c.debutSec, c.finSec]).toEqual([1.2, 2.48]);
    expect(finirAuRythme(e).coupes[0].finSec).not.toBe(2.48);
  });
});

describe("plusieurs « euh » dans une même coupe", () => {
  const passer = (mots: ReturnType<typeof mot>[], euhs: Plage[], silences: Plage[], depart: CoupeFacecam, dureeSec = 4) =>
    finirAuRythme({ coupes: [depart], motsGardes: mots, euhs, mesureSon: mesure(dureeSec, silences), dureeSec, imagesParSec: 25 });
  const entame = (c: Plage, h: Plage) => Math.min(c.finSec, h.finSec) - Math.max(c.debutSec, h.debutSec) > 1e-6;

  it("« euh euh » collés chacun à un mot : tous deux intacts, seul le blanc entre eux est raccourci", () => {
    const euhs = [plage(1, 1.4), plage(2.2, 2.9)];
    const r = passer([mot("alors", 0.5, 1), mot("puis", 2.9, 3.5)], euhs, [plage(1.4, 2.2)], coupe("hesitation", 1, 2.9));
    for (const c of r.coupes) for (const h of euhs) expect(entame(c, h)).toBe(false);
    expect(r.coupes.map((c) => [c.type, c.debutSec, c.finSec])).toEqual([["silence", 1.52, 2.12]]);
    expect(r.doutes.map((d) => d.raisons)).toEqual([["euh-colle"]]);
  });

  it("un « euh » collé à un « euh » gardé reste aussi", () => {
    const euhs = [plage(1, 1.3), plage(1.3, 1.6)];
    const r = passer([mot("alors", 0.5, 1), mot("puis", 2.4, 3)], euhs, [plage(1.6, 2.4)], coupe("hesitation", 1, 2.34));
    for (const c of r.coupes) for (const h of euhs) expect(entame(c, h)).toBe(false);
    expect(r.coupes.map((c) => c.type)).toEqual(["silence"]);
  });

  it("le « euh » isolé part, le « euh » collé qui le suit reste", () => {
    const r = passer([mot("alors", 0.5, 1), mot("puis", 2.7, 3.3)], [plage(1.5, 1.8), plage(2.3, 2.7)], [plage(1, 1.5), plage(1.8, 2.3)], coupe("hesitation", 1.08, 2.64));
    expect(r.coupes.map((c) => c.type)).toEqual(["hesitation"]);
    expect(r.coupes[0].debutSec).toBeLessThanOrEqual(1.5);
    expect(r.coupes[0].finSec).toBeGreaterThanOrEqual(1.8);
    expect(r.coupes[0].finSec).toBeLessThanOrEqual(2.3);
    expect(r.doutes).toHaveLength(1);
  });
});

describe("le silence d'un « euh » se cherche entre lui et son voisin", () => {
  it.each([
    ["avant", [mot("alors", 0.4, 1), mot("et", 1.5, 1.62), mot("puis", 2.4, 3)], plage(1.62, 2), [plage(1, 1.5), plage(2, 2.4)], coupe("hesitation", 1.7, 2.34)],
    ["après", [mot("alors", 0.4, 1), mot("et", 2, 2.12), mot("puis", 2.62, 3)], plage(1.6, 2), [plage(1, 1.6), plage(2.12, 2.62)], coupe("hesitation", 1.08, 1.94)],
  ] as const)("une pause au-delà du mot voisin (%s) ne décolle pas le « euh »", (_cote, mots, euh, silences, depart) => {
    const r = finirAuRythme({ coupes: [depart], motsGardes: [...mots], euhs: [euh], mesureSon: mesure(4, [...silences]), dureeSec: 4, imagesParSec: 25 });
    expect(r.coupes.filter((c) => c.debutSec < euh.finSec && c.finSec > euh.debutSec)).toEqual([]);
    expect(r.doutes.map((d) => d.raisons)).toEqual([["euh-colle"]]);
  });

  it("son plus long que la prise : le « euh » final isolé n'est pas jugé collé", () => {
    const r = finirAuRythme({ coupes: [coupe("hesitation", 2.28, 3)], motsGardes: [mot("alors", 0.5, 2.2)], euhs: [plage(2.6, 3)], mesureSon: mesure(5, [plage(2.2, 2.6)]), dureeSec: 3, imagesParSec: 25 });
    expect(r.doutes).toEqual([]);
    expect(r.coupes).toHaveLength(1);
  });
});

describe("les passes de fin, à travers finirAuRythme", () => {
  const mots = [mot("les", 0.5, 1), mot("puis", 3, 3.5)];
  const passer = (depart: CoupeFacecam, silences: Plage[], anciennes?: CoupeFacecam[]) =>
    finirAuRythme({ coupes: [depart], motsGardes: mots, mesureSon: mesure(4, silences), dureeSec: 4, imagesParSec: 25, coupesDAujourdhui: anciennes });

  it("passe au creux : la borne va au silence voisin", () => {
    expect(passer(coupe("silence", 1.2, 2.48), [plage(1.25, 2.9)]).coupes.map((c) => [c.debutSec, c.finSec])).toEqual([[1.28, 2.44]]);
  });

  it("passe au creux : un blanc dont les bornes tombent dans la voix devient un doute", () => {
    const r = passer(coupe("silence", 1.48, 2.48), []);
    expect(r.coupes).toEqual([]);
    expect(r.doutes.map((d) => d.id)).toEqual(["silence-148"]);
  });

  it("identifiants d'aujourd'hui repris, sur les coupes et sur les doutes", () => {
    const anciennes = [coupe("silence", 1.36, 2.56)];
    expect(passer(coupe("silence", 1.48, 2.48), [plage(1, 3)], anciennes).coupes.map((c) => c.id)).toEqual(["silence-136"]);
    expect(passer(coupe("silence", 1.48, 2.48), [], anciennes).doutes.map((d) => d.id)).toEqual(["silence-136"]);
  });
});

describe("plans éclairs", () => {
  it("retire la plus courte de deux coupes à moins de 0,4 s", () => {
    const longue = coupe("silence", 1, 2);
    const courte = coupe("hesitation", 2.3, 2.6);
    expect(sansPlanEclair([longue, courte], 5)).toEqual([longue]);
    expect(sansPlanEclair([courte, longue], 5)).toEqual([longue]);
  });

  it("garde les coupes d'un autre type, celles à 0,4 s et plus, et celles qui se touchent", () => {
    for (const l of [
      [coupe("reprise", 1, 2), coupe("consigne", 2.3, 2.6)],
      [coupe("silence", 1, 2), coupe("silence", 2.4, 3)],
      [coupe("reprise", 1, 2), coupe("silence", 2, 2.5)],
    ]) expect(sansPlanEclair(l, 5)).toEqual(l);
  });
});

describe("identifiants", () => {
  it("même type et moitié de la coupe d'aujourd'hui recouverte : même identifiant, une seule fois", () => {
    const avant = [coupe("silence", 1.06, 1.94)];
    expect(reprendreIdentifiants([coupe("silence", 1.16, 1.88)], avant)[0].id).toBe("silence-106");
    expect(reprendreIdentifiants([coupe("silence", 1.6, 2.4)], avant)[0].id).toBe("silence-160");
    expect(reprendreIdentifiants([coupe("reprise", 1.16, 1.88)], avant)[0].id).toBe("reprise-116");
    expect(reprendreIdentifiants([coupe("silence", 1.06, 1.6), coupe("silence", 1.4, 1.94)], avant).map((c) => c.id)).toEqual(["silence-106", "silence-140"]);
  });
});

/**
 * Banc B-01 : la section 6 du moteur n'appelle pas encore le rythme (`index.ts` attend). Ce montage d'essai en tient
 * lieu : les rôles de la vérité disent les mots gardés ; un blanc de plus de 0,6 s vaut une fin de phrase.
 */
function monter(v: VeritePrise, rythme: RythmeCoupes, imagesParSec: number) {
  const gardes = v.mots.filter((m) => m.role === "voulu").map((m) => mot(m.texte, m.debutSec, m.finSec));
  const coupes: CoupeFacecam[] = [];
  const poser = (type: CoupeFacecam["type"], d: number, f: number) => {
    const debut = Math.ceil(d * imagesParSec - 1e-6) / imagesParSec;
    const fin = f >= v.dureeSec - 1e-6 ? v.dureeSec : Math.floor(f * imagesParSec + 1e-6) / imagesParSec;
    if (fin - debut >= 1 / imagesParSec - 1e-6) coupes.push(coupe(type, +debut.toFixed(3), +fin.toFixed(3)));
  };
  poser("debut", 0, gardes[0].debutSec - 0.12);
  for (let k = 0; k + 1 < gardes.length; k++) {
    const [a, b] = [gardes[k], gardes[k + 1]];
    const retires = v.mots.filter((m) => m.role !== "voulu" && m.debutSec >= a.finSec - 1e-6 && m.finSec <= b.debutSec + 1e-6);
    const cible = b.debutSec - a.finSec > 0.6 ? RYTHMES_COUPES[rythme].entrePhrasesSec : RYTHMES_COUPES[rythme].dansLaPhraseSec;
    const c = coupeDuBlanc({ finAvant: a.finSec, debutApres: b.debutSec, retires, cibleSec: cible, seuilSilenceSec: 0.25, imagesParSec });
    if (c) poser(!retires.length ? "silence" : retires.some((m) => m.role === "reprise-ratee") ? "reprise" : "hesitation", c.debutSec, c.finSec);
  }
  poser("fin", gardes[gardes.length - 1].finSec + 0.45, v.dureeSec);
  const m = mesure(v.dureeSec, v.silences);
  return finirAuRythme({ coupes, motsGardes: gardes, euhs: v.mots.filter((x) => x.role === "euh"), mesureSon: m, dureeSec: v.dureeSec, imagesParSec });
}

describe("les 12 prises du banc, trois rythmes", () => {
  const verites = lireVerites();

  it.each(CADENCES.flatMap((c) => RYTHMES.map((r) => [r, c] as const)))("%s à %i images/s : aucun mot rogné, aucun long blanc gardé", (rythme, imagesParSec) => {
    const tableau = verites.map((v) => {
      const { coupes, doutes } = monter(v, rythme, imagesParSec);
      const n = noterPrise(v, coupes);
      expect(n.motsRognes, v.nom).toBe(0);
      expect(n.motsRetiresATort, v.nom).toBe(0);
      expect(n.blancsTraites, v.nom).toBe(n.blancs);
      // Aucun passage gardé ne contient plus de 0,6 s d'un même silence.
      for (const s of v.silences.filter((x) => x.debutSec > 0 && x.finSec < v.dureeSec)) {
        let reste = [plage(s.debutSec, s.finSec)];
        for (const c of coupes) reste = reste.flatMap((p) => [plage(p.debutSec, Math.min(p.finSec, c.debutSec)), plage(Math.max(p.debutSec, c.finSec), p.finSec)].filter((q) => q.finSec > q.debutSec));
        for (const p of reste) expect(p.finSec - p.debutSec, `${v.nom} ${s.debutSec}`).toBeLessThanOrEqual(0.6);
      }
      const montee = v.dureeSec - coupes.reduce((t, c) => t + c.finSec - c.debutSec, 0);
      return { prise: v.nom, monteeSec: +montee.toFixed(2), euh: `${n.euhRetires}/${n.euh}`, reprises: `${n.reprisesBonnes}/${n.reprises}`, blancs: `${n.blancsTraites}/${n.blancs}`, doutes: doutes.length };
    });
    if (process.env.TABLEAU_BANC) console.log(rythme, imagesParSec, JSON.stringify(tableau));
  });

  it.each(CADENCES)("durée montée à %i images/s : serré < naturel < posé", (imagesParSec) => {
    const duree = (rythme: RythmeCoupes) => verites.reduce((t, v) => t + v.dureeSec - monter(v, rythme, imagesParSec).coupes.reduce((s, c) => s + c.finSec - c.debutSec, 0), 0);
    expect(duree("serre")).toBeLessThan(duree("naturel"));
    expect(duree("naturel")).toBeLessThan(duree("pose"));
  });
});

describe("B-08 · branchement dans calculerCoupes", () => {
  const entreeDe = (v: VeritePrise, imagesParSec: number, rythmeCoupes?: RythmeCoupes) => {
    const sil = (v as unknown as { silences: Plage[] }).silences;
    const dans = (t: number) => sil.some((s) => t >= s.debutSec && t <= s.finSec);
    const m: MesureSon = {
      pasSec: 0.01,
      energieDb: Array.from({ length: Math.round(v.dureeSec * 100) }, (_, i) => (dans((i + 0.5) / 100) ? -70 : -20)),
      silences: sil,
      parole: { pasSec: 0.032, probabilite: Array.from({ length: Math.ceil(v.dureeSec / 0.032) }, (_, i) => (dans((i + 0.5) * 0.032) ? 0 : 1)) },
    };
    const mots = v.mots.map((x) => ({ mot: x.texte, debutSec: x.debutSec, finSec: x.finSec }));
    return { mots, dureeSec: v.dureeSec, mesureSon: m, regles: { imagesParSec, coupeAuCreux: true, ...(rythmeCoupes ? { rythmeCoupes } : {}) } };
  };

  it("12 prises, trois rythmes, 25 et 30 images/s : aucun mot rogné ; serré < naturel < posé", () => {
    for (const imagesParSec of CADENCES) {
      const durees = RYTHMES.map((r) =>
        lireVerites().reduce((s, v) => {
          const p = calculerCoupes(entreeDe(v, imagesParSec, r));
          expect(noterPrise(v, p.coupes).motsRognes, `${v.nom} ${r} ${imagesParSec}`).toBe(0);
          return s + p.dureeSortieSec;
        }, 0),
      );
      expect(durees[0]).toBeLessThan(durees[1]);
      expect(durees[1]).toBeLessThan(durees[2]);
    }
  });

  it("une coupe rétablie le reste : même identifiant d'un rythme à l'autre", () => {
    const v = lireVerites()[0];
    const avant = calculerCoupes(entreeDe(v, 25)).coupes.map((c) => c.id);
    const pose = calculerCoupes(entreeDe(v, 25, "pose")).coupes.map((c) => c.id);
    expect(pose.filter((id) => avant.includes(id)).length).toBeGreaterThanOrEqual(pose.length - 1);
  });

  it("la pause d'une phrase forte est la même dans les trois rythmes", () => {
    const dire = (texte: string, t: number) => texte.split(" ").map((mot, i) => ({ mot, debutSec: +(t + i * 0.4).toFixed(2), finSec: +(t + i * 0.4 + 0.3).toFixed(2) }));
    const entree = { mots: [...dire("Nous avons essayé.", 1), ...dire("Mais attention !", 4)], dureeSec: 6, phrasesFortes: [1] };
    const chutes = [undefined, ...RYTHMES].map((rythmeCoupes) => calculerCoupes({ ...entree, regles: { rythmeCoupes } }).chutes);
    expect(chutes[0]).toHaveLength(1);
    for (const c of chutes) expect(c).toEqual(chutes[0]);
  });

  it.each([
    ["actuel", undefined],
    ["pose", "pose"],
  ])("chaîne, style « %s » : la règle passée au moteur", async (choisi, attendu) => {
    const vu = await reglesDeLaChaine({ rythmeCoupes: choisi });
    expect(vu.rythmeCoupes).toBe(attendu);
    expect("rythmeCoupes" in vu).toBe(attendu !== undefined);
  });
});
