/**
 * Fiche A-07 : le contrat « animation ». Chaque animation suit son mot quand le montage change. Tout est pur, données
 * fabriquées, aucun réseau.
 */
import { describe, expect, it } from "vitest";
import { depuisElements, lireBlocAnimation, recaler, versTemps, type BlocAnimation, type MotMonte } from "@/domaine/facecam-animation";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { schemaSortieRealisateur } from "@/moteurs/montage-facecam-animee/realisateur";
import { empreinteScene, sceneAcceptee, type SceneInventee } from "@/domaine/scene-inventee";
import { z } from "zod";
import { PRISES } from "../../outils/banc-facecam/prises.mjs";

const X = { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 3 } as const;
const ms = (n: number) => Math.round(n * 1000) / 1000;
/** Un mot toutes les 0,5 s, long de 0,4 s. */
const suite = (phrase: string, depart = 0): MotMonte[] => phrase.split(" ").map((mot, i) => ({ mot, debutSec: ms(depart + i * 0.5), finSec: ms(depart + i * 0.5 + 0.4) }));
/** La prise, puis le montage qui saute les rangs donnés (les mots se resserrent). */
const prise = (phrase: string): MotMonte[] => suite(phrase).map((m) => ({ ...m, priseSec: m.debutSec }));
const monter = (mots: MotMonte[], coupes: number[] = []): MotMonte[] => mots.filter((_, i) => !coupes.includes(i)).map((m, i) => ({ ...m, debutSec: ms(i * 0.5), finSec: ms(i * 0.5 + 0.4) }));
const sansPrise = (mots: MotMonte[]): MotMonte[] => mots.map((m) => ({ mot: m.mot, debutSec: m.debutSec, finSec: m.finSec }));

const DIX = "un deux trois quatre cinq six sept huit neuf dix";
const plaquette = (debut: number, fin: number, plus: Partial<ElementV4Plan> = {}): ElementV4Plan => ({ id: "Chrono", debut, fin, ...plus });

describe("A-07 · la plaquette suit son mot", () => {
  it("une coupe retirée avant elle : elle commence au même mot, à une autre seconde", () => {
    const avant = monter(prise(DIX));
    const apres = monter(prise(DIX), [2, 3]);
    const bloc = depuisElements([plaquette(3, 4.4)], avant, X); // 7e mot
    const r = recaler(bloc, avant, apres);
    expect(r.retirees).toEqual([]);
    const [e] = versTemps(r.bloc, apres);
    expect(apres[e.motIndex!].mot).toBe("sept");
    expect(e.debut).toBe(2);
    expect(e.fin).toBe(3.4);
  });

  it("sans instant de prise, la suite commune des mots suffit", () => {
    const avant = sansPrise(monter(prise(DIX)));
    const apres = sansPrise(monter(prise(DIX), [2, 3]));
    const r = recaler(depuisElements([plaquette(3, 4.4)], avant, X), avant, apres);
    expect(versTemps(r.bloc, apres)[0].debut).toBe(2);
  });

  it("une coupe remise : l'animation revient à sa première place", () => {
    const entiere = monter(prise(DIX));
    const coupee = monter(prise(DIX), [2, 3]);
    const aller = recaler(depuisElements([plaquette(3, 4.4)], entiere, X), entiere, coupee);
    const retour = recaler(aller.bloc, coupee, entiere);
    expect(versTemps(retour.bloc, entiere)[0]).toMatchObject({ debut: 3, fin: 4.4 });
  });

  it("mot jumeau : « on les envoie, on les relance » reste sur le second « on »", () => {
    for (const lire of [(m: MotMonte[]) => m, sansPrise]) {
      const avant = lire(monter(prise("on les envoie, on les relance")));
      const apres = lire(monter(prise("on les envoie, on les relance"), [0, 1, 2]));
      const r = recaler(depuisElements([plaquette(1.5, 2.9)], avant, X), avant, apres);
      expect(r.retirees).toEqual([]);
      expect(versTemps(r.bloc, apres)[0]).toMatchObject({ debut: 0, motIndex: 0 });
    }
  });

  it("« très très » : la plaquette sur le second garde son rang", () => {
    const avant = monter(prise("euh très très bien"));
    const apres = monter(prise("euh très très bien"), [0]);
    const r = recaler(depuisElements([plaquette(1, 1.9)], avant, X), avant, apres);
    expect(versTemps(r.bloc, apres)[0].motIndex).toBe(1);
  });

  it("mot de début coupé : plaquette retirée et dite, sans aucun texte dit", () => {
    const avant = monter(prise(DIX));
    const apres = monter(prise(DIX), [6]);
    const r = recaler(depuisElements([plaquette(1, 1.9), plaquette(3, 4.4)], avant, X), avant, apres);
    expect(r.bloc.plaquettes.map((p) => p.id)).toEqual(["p1"]);
    expect(r.retirees).toEqual([{ id: "p2", modele: "Chrono", raison: "mot-supprime" }]);
  });

  it("mot d'une ligne interne coupé : un texte non dit ne s'affiche pas", () => {
    const avant = monter(prise(DIX));
    const apres = monter(prise(DIX), [7]);
    const e = plaquette(3, 4.9, { lignes: [{ texte: "sept", a: 3 }, { texte: "huit", a: 3.5 }] });
    const r = recaler(depuisElements([e], avant, X), avant, apres);
    expect(r.bloc.plaquettes).toEqual([]);
    expect(r.retirees).toHaveLength(1);
  });

  it("mot de fin coupé : la plaquette finit sur le dernier mot encore là", () => {
    const avant = monter(prise(DIX));
    const apres = monter(prise(DIX), [8]);
    const r = recaler(depuisElements([plaquette(3, 4.4)], avant, X), avant, apres);
    expect(r.retirees).toEqual([]);
    expect(versTemps(r.bloc, apres)[0]).toMatchObject({ debut: 3, fin: 3.9 });
  });

  it("chevauchement après recalage : la seconde est repoussée, ou retirée si trop courte", () => {
    const avant = monter(prise(DIX));
    const apres = monter(prise(DIX), [3]);
    // La première garde son débordement de 0,6 s après son dernier mot : elle mord sur la seconde.
    const longue = (fin2: number) => {
      const bloc = depuisElements([plaquette(1, 2.5), plaquette(2.5, fin2)], avant, X);
      bloc.plaquettes[0] = { ...bloc.plaquettes[0], motFin: 2, decalageFinSec: 1.1 };
      return recaler(bloc, avant, apres);
    };
    const gardee = longue(4.4);
    const [a, b] = versTemps(gardee.bloc, apres);
    expect(b.debut).toBe(a.fin);
    expect(b.fin - b.debut).toBeGreaterThanOrEqual(0.8);
    const retiree = longue(3.2);
    expect(retiree.bloc.plaquettes.map((p) => p.id)).toEqual(["p1"]);
    expect(retiree.retirees.map((p) => p.id)).toEqual(["p2"]);
  });

  it("repoussée puis coupe remise : le report ne reste pas, la seconde revient à sa place", () => {
    const entiere = monter(prise(DIX));
    const coupee = monter(prise(DIX), [3]);
    const bloc = depuisElements([plaquette(1, 2.5), plaquette(2.5, 4.4)], entiere, X);
    bloc.plaquettes[0] = { ...bloc.plaquettes[0], motFin: 2, decalageFinSec: 1.1 };
    const aller = recaler(bloc, entiere, coupee);
    expect(versTemps(aller.bloc, coupee)[1].debut).toBe(2.5);
    expect(aller.bloc.plaquettes[1]).toMatchObject({ decalageDebutSec: bloc.plaquettes[1].decalageDebutSec, reportDebutSec: 0.5 });
    // Le report survit à l'enregistrement, et un recalage sur place le recalcule sans l'empiler.
    const lu = lireBlocAnimation(JSON.parse(JSON.stringify(aller.bloc)))!;
    expect(versTemps(lu, coupee)[1].debut).toBe(2.5);
    expect(recaler(lu, coupee, coupee).bloc).toEqual(aller.bloc);
    const retour = recaler(lu, coupee, entiere);
    expect(versTemps(retour.bloc, entiere)[1].debut).toBe(2.5);
    expect(retour.bloc.plaquettes[1].reportDebutSec).toBeUndefined();
  });

  it("au-delà de 4 000 mots sans instant de prise : bloc vide, tout est dit", () => {
    const long = suite(Array.from({ length: 4001 }, () => "mot").join(" "));
    const bloc = depuisElements([plaquette(0, 1)], long, X);
    const r = recaler(bloc, long, long);
    expect(r.bloc.plaquettes).toEqual([]);
    expect(r.retirees).toHaveLength(1);
  });
});

describe("A-07 · aller et retour", () => {
  it("20 éléments fabriqués : écart de 1 ms au plus, instants internes compris", () => {
    const mots = suite(Array.from({ length: 200 }, (_, i) => `m${i}`).join(" "), 0.0137);
    const elements = Array.from({ length: 20 }, (_, n) => {
      const d = ms(mots[n * 8 + 1].debutSec - 0.15);
      return plaquette(d, ms(d + 3.0517), {
        lignes: [{ texte: "a", a: ms(mots[n * 8 + 2].debutSec + 0.07) }],
        instants: [mots[n * 8 + 3].debutSec, ms(mots[n * 8 + 4].debutSec - 0.1)],
        verdict: { gagnant: "A", a: mots[n * 8 + 5].debutSec },
        depuisSec: 12.5,
        recherches: ["bureau"],
        mots: ["dit"],
      });
    });
    const copie = structuredClone(elements);
    const rendus = versTemps(depuisElements(elements, mots, X), mots);
    expect(elements).toEqual(copie);
    expect(rendus).toHaveLength(20);
    rendus.forEach((r, n) => {
      const e = elements[n];
      const ecarts = [r.debut - e.debut, r.fin - e.fin, r.lignes![0].a - e.lignes![0].a, r.instants![0] - e.instants![0], r.instants![1] - e.instants![1], r.verdict!.a - e.verdict!.a];
      for (const x of ecarts) expect(Math.abs(x)).toBeLessThanOrEqual(0.001);
      expect(r).toMatchObject({ id: "Chrono", depuisSec: 12.5, recherches: ["bureau"], mots: ["dit"], motIndex: n * 8 + 1 });
    });
  });

  it("`motIndex` valide l'emporte ; jamais d'instant négatif", () => {
    const mots = suite(DIX);
    const bloc = depuisElements([plaquette(0, 1.4, { motIndex: 1 })], mots, X);
    expect(bloc.plaquettes[0]).toMatchObject({ motDebut: 1, motFin: 2 });
    const tot = mots.map((m) => ({ ...m, debutSec: 0, finSec: 0.1 }));
    for (const e of versTemps(bloc, tot)) expect(Math.min(e.debut, e.fin)).toBeGreaterThanOrEqual(0);
  });

  it("mots trop courts : une ligne dite au début d'un mot reste sur CE mot", () => {
    const mots: MotMonte[] = [
      { mot: "on", debutSec: 1, finSec: 1.1 },
      { mot: "les", debutSec: 1.12, finSec: 1.2 },
    ];
    const bloc = depuisElements([plaquette(1, 2, { lignes: [{ texte: "on", a: 1 }] })], mots, X);
    expect(bloc.plaquettes[0].ancres[0].ancre).toEqual({ mot: 0, decalageSec: 0 });
  });
});

describe("A-07 · lecture d'un bloc", () => {
  const mots = suite(DIX);
  const bloc: BlocAnimation = depuisElements([plaquette(1, 2, { lignes: [{ texte: "a", a: 1 }] })], mots, X);

  it("relit ce qu'il a écrit, après un passage en JSON", () => {
    expect(lireBlocAnimation(JSON.parse(JSON.stringify(bloc)))).toEqual(bloc);
  });

  it("version 2, champ manquant, texte : null, aucune erreur levée", () => {
    const sans = structuredClone(bloc) as unknown as { plaquettes: Record<string, unknown>[] };
    delete sans.plaquettes[0].motFin;
    const double = { ...bloc, plaquettes: [bloc.plaquettes[0], bloc.plaquettes[0]] };
    for (const brut of [{ ...bloc, version: 2 }, sans, double, "texte", null, undefined, 12]) expect(lireBlocAnimation(brut)).toBeNull();
  });
});

describe("A-07 · les 9 prises du banc", () => {
  it("trois plaquettes par prise, une coupe retirée puis remise : moins d'une image d'écart", () => {
    for (const p of PRISES) {
      const entiere: MotMonte[] = p.mots.map((m) => ({ mot: m.texte, debutSec: m.debut, finSec: m.fin, priseSec: m.debut }));
      const coupees = new Set([1, 2]);
      const coupee = entiere
        .filter((_, i) => !coupees.has(i))
        .map((m, i) => (i < 1 ? m : { ...m, debutSec: ms(m.debutSec - 0.68), finSec: ms(m.finSec - 0.68) }));
      const rangs = [3, Math.floor(entiere.length / 2), entiere.length - 3];
      const elements = rangs.map((r) => plaquette(entiere[r].debutSec, entiere[r + 1].finSec));
      const aller = recaler(depuisElements(elements, entiere, X), entiere, coupee);
      for (const [etat, b] of [
        [coupee, aller.bloc],
        [entiere, recaler(aller.bloc, coupee, entiere).bloc],
      ] as const) {
        const rendus = versTemps(b, etat);
        expect(rendus).toHaveLength(3);
        rendus.forEach((e, n) => {
          const mot = etat.find((m) => m.priseSec === entiere[rangs[n]].priseSec)!;
          expect(Math.abs(e.debut - mot.debutSec)).toBeLessThan(0.033);
        });
      }
    }
  });
});

describe("D-06 · la raison reste avec la plaquette", () => {
  it("écrite puis relue ; un bloc sans raison se lit encore", () => {
    const mots = suite(DIX);
    const bloc = depuisElements([plaquette(3, 4.4)], mots, X);
    expect(lireBlocAnimation(bloc)).toEqual(bloc);
    const avec = { ...bloc, plaquettes: bloc.plaquettes.map((p) => ({ ...p, raison: "La durée se retient mieux." })) };
    expect(lireBlocAnimation(JSON.parse(JSON.stringify(avec)))?.plaquettes[0].raison).toBe("La durée se retient mieux.");
  });
});

describe("D-16 · la scène inventée voyage avec sa plaquette", () => {
  const scene: SceneInventee = {
    version: 1,
    pieces: [
      { id: "a", sorte: "mots", texte: "sept huit", case: { x: 0, y: 0, l: 4, h: 1 }, quand: 0, depuis: "place" },
      { id: "b", sorte: "icone", icone: "coche", case: { x: 0, y: 1, l: 1, h: 1 }, quand: 1, depuis: "place" },
    ],
    gestes: [{ type: "barrer", piece: "a", quand: 1 }],
  };
  const accord = { le: "2027-01-02T10:00:00.000Z", empreinte: empreinteScene(scene) };
  const element = { id: "scene-inventee", debut: 3, fin: 6.4, instants: [3.5, 4.5], scene, accord } as ElementV4Plan;

  it("après une coupe, chaque moment suit son mot ; scène et accord intacts", () => {
    const avant = monter(prise(DIX + " onze douze treize"));
    const apres = monter(prise(DIX + " onze douze treize"), [2, 3]);
    const bloc = lireBlocAnimation(JSON.parse(JSON.stringify(depuisElements([element], avant, X))))!;
    const r = recaler(bloc, avant, apres);
    expect(r.retirees).toEqual([]);
    const [e] = versTemps(r.bloc, apres);
    expect(e.debut).toBe(2);
    expect(e.instants).toEqual([2.5, 3.5]);
    expect(sceneAcceptee(e as { scene?: unknown; accord?: unknown })).toEqual(scene);
  });

  it("un mot montré par la scène est coupé : la scène est retirée et dite", () => {
    const avant = monter(prise(DIX + " onze douze treize"));
    const apres = monter(prise(DIX + " onze douze treize"), [6]);
    // « sept » est affiché mais ne porte aucun moment : seul le texte le tient.
    const tard = { ...element, debut: 2.5, instants: [3.5, 4.5] };
    const r = recaler(depuisElements([tard], avant, X), avant, apres);
    expect(r.retirees).toEqual([{ id: "p1", modele: "scene-inventee", raison: "mot-supprime" }]);
  });

  it("un mot non montré est coupé dans la scène : elle reste", () => {
    const avant = monter(prise(DIX + " onze douze treize"));
    const apres = monter(prise(DIX + " onze douze treize"), [10]);
    expect(recaler(depuisElements([element], avant, X), avant, apres).retirees).toEqual([]);
  });

  it("une scène illisible est oubliée sans perdre le bloc", () => {
    const bloc = depuisElements([element], monter(prise(DIX + " onze douze treize")), X);
    const lu = lireBlocAnimation({ ...bloc, plaquettes: [{ ...bloc.plaquettes[0], contenu: { instants: [3.5], scene: { version: 9 } } }] });
    expect(lu!.plaquettes[0].contenu).toEqual({ instants: [3.5] });
  });

  it("un bloc sans scène est relu à l'identique, à l'octet", () => {
    const bloc = depuisElements([plaquette(3, 4.4, { mots: ["sept"] })], monter(prise(DIX)), X);
    const texte = JSON.stringify(lireBlocAnimation(bloc));
    expect(JSON.stringify(lireBlocAnimation(JSON.parse(texte)))).toBe(texte);
    expect(texte).not.toMatch(/scene|accord/);
  });

  it("l'ancien format ne bouge pas", () => {
    expect(JSON.stringify(z.toJSONSchema(schemaSortieRealisateur))).not.toContain('"scene"');
  });
});
