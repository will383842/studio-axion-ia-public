/** C-11 : large, moyen et serré avec une seule caméra. Règles pures, puis `realiser` et `appliquerZooms`. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { plansDuFormat } from "@/briques/formats-facecam/cadrage";
import { appliquerZooms, controlerRealisation, realiser, type EntreeRealisation, type PisteVisage, type PlanCamera, type TaillePlan } from "@/briques/realisation";
import { AGRANDISSEMENT_MAX, agrandissementReel, choisirTaille, serrePossible, SERRE_UN_SUR, tailleMaxPermise } from "@/briques/realisation/choix-taille";
import type { MotHorodate } from "@/domaine/types";

const QUATRE_K = { largeur: 3840, hauteur: 2160 };
const SORTIE = { largeur: 1080, hauteur: 1920 };

/** 60 s de parole, un mot important sur deux, une phrase tous les six mots. */
const MOTS: MotHorodate[] = Array.from({ length: 120 }, (_, i) => ({
  mot: `${i % 2 ? "intelligence" : "et"}${i % 6 === 5 ? "." : ""}`,
  debutSec: i * 0.5,
  finSec: i * 0.5 + 0.4,
})) as MotHorodate[];
const GARDES = [{ debutSec: 0, finSec: 11 }, { debutSec: 12, finSec: 23.5 }, { debutSec: 24, finSec: 41 }, { debutSec: 42, finSec: 60 }];

type Echantillon = PisteVisage["echantillons"][number];
function piste(o: { echantillon?: (t: number) => Partial<Echantillon>; mains?: PisteVisage["mains"] } = {}): PisteVisage {
  const echantillons = Array.from({ length: 601 }, (_, i): Echantillon => ({ t: i * 0.1, yeuxX: 0.5, yeuxY: 0.34, boite: [0.45, 0.25, 0.1, 0.2], bouche: 0.2, confiance: 1, ...o.echantillon?.(i * 0.1) }));
  return { version: 1, largeurSource: 3840, hauteurSource: 2160, imagesParSec: 25, echantillons, ...(o.mains ? { mains: o.mains } : {}), visageTrouvePct: 100 };
}

const entree = (o: Partial<EntreeRealisation> = {}): EntreeRealisation => ({ gardes: GARDES, mots: MOTS, piste: piste(), source: QUATRE_K, ...o });
const tailles = (plans: PlanCamera[]) => plans.map((p) => p.taille);
const serres = (plans: PlanCamera[]) => plans.filter((p) => p.taille === 130).length;

describe("C-11 · la taille permise par la prise", () => {
  it("agrandissement réel en 9:16", () => {
    const a = (largeur: number, hauteur: number, taille: TaillePlan) => +agrandissementReel(taille, { largeur, hauteur }, SORTIE).toFixed(2);
    expect([a(3840, 2160, 100), a(3840, 2160, 130), a(2160, 3840, 130), a(1080, 1920, 115), a(1080, 1920, 130), a(2560, 1440, 115), a(1920, 1080, 130)]).toEqual([0.89, 1.16, 0.65, 1.15, 1.3, 1.53, 2.31]);
    expect(AGRANDISSEMENT_MAX).toBe(1.16);
  });

  it("130 seulement si la prise le permet ; 115 reste toujours permis", () => {
    expect(tailleMaxPermise(130, QUATRE_K, SORTIE)).toBe(130);
    expect(tailleMaxPermise(130, { largeur: 2160, hauteur: 3840 }, SORTIE)).toBe(130);
    for (const [largeur, hauteur] of [[2560, 1440], [1920, 1080], [1080, 1920]]) {
      expect(tailleMaxPermise(130, { largeur, hauteur }, SORTIE)).toBe(115);
      expect(tailleMaxPermise(115, { largeur, hauteur }, SORTIE)).toBe(115);
    }
    expect(tailleMaxPermise(100, QUATRE_K, SORTIE)).toBe(115);
  });
});

describe("C-11 · le plan serré refusé", () => {
  const cadre = { x: 1453, y: 170, largeur: 934, hauteur: 1662 };
  const visage = piste().echantillons.slice(0, 20);
  const ok = { cadre, source: QUATRE_K, visage };

  it("visage au centre : permis", () => expect(serrePossible(ok)).toBe(true));
  it("aucune piste, ou visage jamais trouvé", () => {
    expect(serrePossible({ cadre, source: QUATRE_K })).toBe(false);
    expect(serrePossible({ ...ok, visage: visage.map((v) => ({ ...v, confiance: 0 })) })).toBe(false);
  });
  it("front, menton ou joue hors du cadre", () => {
    for (const boite of [[0.45, 0.05, 0.1, 0.3], [0.45, 0.4, 0.1, 0.5], [0.3, 0.25, 0.2, 0.2]] as [number, number, number, number][]) {
      expect(serrePossible({ ...ok, visage: visage.map((v) => ({ ...v, boite })) }), String(boite)).toBe(false);
    }
  });
  it("yeux hors de 28 à 40 % de la hauteur", () => {
    for (const yeuxY of [0.25, 0.42]) expect(serrePossible({ ...ok, visage: visage.map((v) => ({ ...v, yeuxY })) }), String(yeuxY)).toBe(false);
  });
  it("main levée coupée ; main sous le menton ou bien dans le cadre : sans effet", () => {
    const main = (x: number, y: number) => ({ ...ok, mains: [{ t: 1, x, y, ouverte: true }] });
    expect(serrePossible(main(0.62, 0.3))).toBe(false);
    expect(serrePossible(main(0.62, 0.7))).toBe(true);
    expect(serrePossible(main(0.5, 0.3))).toBe(true);
    // Au bord du cadre serré : la paume dépasserait.
    expect(serrePossible(main((cadre.x + 10) / 3840, 0.3))).toBe(false);
  });
});

describe("C-11 · les règles d'enchaînement", () => {
  const base = { type: "punch-in" as const, important: false, debutPhrase: false, maxi: 130 as TaillePlan, serreOk: true };
  const choix = (passees: TaillePlan[], o: Partial<Parameters<typeof choisirTaille>[0]> = {}) => choisirTaille({ passees, ...base, ...o });

  it("1. une phrase après une coupe : large (moyen si le plan d'avant est déjà large)", () => {
    expect(choix([115], { type: "coupe", debutPhrase: true, important: true })).toBe(100);
    expect(choix([100], { type: "coupe", debutPhrase: true })).toBe(115);
  });
  it("2. mot important : serré, sauf refus ou plan serré dans les trois d'avant", () => {
    expect(choix([115], { important: true })).toBe(130);
    expect(choix([115], { important: true, serreOk: false })).toBe(100);
    expect(choix([100], { important: true, serreOk: false })).toBe(115);
    expect(choix([130, 100, 115], { important: true })).toBe(100);
    expect(choix([130, 100, 115, 100], { important: true })).toBe(130);
    expect(SERRE_UN_SUR).toBe(4);
    expect(choix([115], { important: true, maxi: 115 })).toBe(100);
  });
  it("3 et 4. le reste : moyen, ou large après un moyen ; jamais deux fois la même taille", () => {
    expect([choix([100]), choix([115]), choix([130]), choix([])]).toEqual([115, 100, 115, 100]);
  });
  it("5. le remplacement de la paire ne passe pas devant l'ouverture de phrase en large", () => {
    expect(choix([100, 115, 100, 115], { type: "coupe", debutPhrase: true })).toBe(100);
  });
  it("5. jamais trois fois de suite la même paire", () => {
    expect(choix([100, 115, 100, 115])).toBe(130);
    expect(choix([100, 115, 100, 115], { serreOk: false })).toBe(100);
  });
});

describe("C-11 · realiser", () => {
  it("sans réglage, à 100 ou à 115 : plans strictement identiques, jamais au-dessus de 115", () => {
    const reference = realiser(entree());
    expect(Math.max(...tailles(reference.plans))).toBe(115);
    for (const agrandissementMaxPct of [100, 115] as const) expect(realiser(entree({ agrandissementMaxPct }))).toStrictEqual(reference);
  });

  it("à 130 sur une 4K : des plans serrés, un sur quatre au plus, jamais à moins de trois plans d'écart", () => {
    const p = realiser(entree({ agrandissementMaxPct: 130 }));
    const t = tailles(p.plans);
    expect(serres(p.plans)).toBeGreaterThan(0);
    expect(serres(p.plans)).toBeLessThanOrEqual(Math.ceil(t.length / SERRE_UN_SUR));
    t.forEach((x, i) => x === 130 && expect(t.slice(i + 1, i + 4)).not.toContain(130));
    for (let i = 5; i < t.length; i++) expect(t.slice(i - 5, i + 1), `plan ${i}`).not.toEqual([t[i - 1], t[i], t[i - 1], t[i], t[i - 1], t[i]]);
    const controle = controlerRealisation(p);
    expect(controle.ecartsInsuffisants).toEqual([]);
    expect(controle.grammaire).toEqual([]);
    expect(realiser(entree({ agrandissementMaxPct: 130 }))).toStrictEqual(p);
  });

  it("jamais 130 sur une prise trop petite, avec un grain fort ou sans piste du visage", () => {
    for (const o of [{ source: { largeur: 2560, hauteur: 1440 } }, { source: { largeur: 1920, hauteur: 1080 } }, { source: { largeur: 1080, hauteur: 1920 } }, { grainFort: true }, { piste: null }]) {
      expect(serres(realiser(entree({ agrandissementMaxPct: 130, ...o })).plans), JSON.stringify(o)).toBe(0);
    }
  });

  it("menton coupé, main levée coupée ou visage perdu : aucun serré", () => {
    for (const p of [
      piste({ echantillon: () => ({ boite: [0.4, 0.2, 0.2, 0.75] }) }),
      piste({ mains: Array.from({ length: 600 }, (_, i) => ({ t: i * 0.1, x: 0.66, y: 0.3, ouverte: true })) }),
      piste({ echantillon: () => ({ confiance: 0 }) }),
    ]) expect(serres(realiser(entree({ agrandissementMaxPct: 130, piste: p })).plans)).toBe(0);
  });

  it("visage au bord de la prise : le cadre reste dans la source et contient le visage", () => {
    const p = piste({ echantillon: () => ({ yeuxX: 0.03, boite: [0, 0.25, 0.06, 0.2] }) });
    for (const x of realiser(entree({ agrandissementMaxPct: 130, piste: p })).plans) {
      expect(x.cadre.x).toBeGreaterThanOrEqual(0);
      expect(x.cadre.x + x.cadre.largeur).toBeLessThanOrEqual(3840);
      expect(x.cadre.x + x.cadre.largeur).toBeGreaterThanOrEqual(0.06 * 3840);
    }
  });

  it("cadre fixe dans un plan : un seul cadre par plan, aucun zoom progressif dans la chaîne", () => {
    for (const x of realiser(entree({ agrandissementMaxPct: 130 })).plans) {
      expect(Object.keys(x.cadre).sort()).toEqual(["hauteur", "largeur", "x", "y"]);
      expect(Object.values(x.cadre).every(Number.isFinite)).toBe(true);
      expect(Object.keys(x).filter((k) => /cadre/i.test(k))).toEqual(["cadre"]);
    }
    expect(readFileSync("src/moteurs/montage-facecam/chaine.ts", "utf8")).not.toMatch(/mouvements-continus/);
  });

  it("les autres formats reprennent la taille, visage dans l'image", () => {
    const p = realiser(entree({ agrandissementMaxPct: 130 })).plans;
    const large = plansDuFormat("16:9", p, QUATRE_K, piste());
    expect(large.map((x) => x.taille)).toEqual(tailles(p));
    for (const x of large) {
      expect(x.cadre.x).toBeGreaterThanOrEqual(0);
      expect(x.cadre.x + x.cadre.largeur).toBeLessThanOrEqual(3840);
      expect(x.cadre.y).toBeLessThanOrEqual(0.25 * 2160);
      expect(x.cadre.y + x.cadre.hauteur).toBeGreaterThanOrEqual(0.45 * 2160);
    }
  });
});

describe("C-11 · le zoom demandé au chat", () => {
  const plan = (debutSec: number, finSec: number, taille: TaillePlan): PlanCamera => ({ debutSec, finSec, priseDebutSec: debutSec, priseFinSec: finSec, taille, cadre: { x: 1453, y: 170, largeur: 934, hauteur: 1662 }, ouverture: "punch-in", yeuxHauteur: 0.34 });

  const zoomer = (plans: PlanCamera[], p?: PisteVisage | null) => appliquerZooms(plans, [{ debutSec: 3, finSec: 6 }], QUATRE_K, 9 / 16, 130, p);

  it("il prend la taille donnée, ses voisins de même taille repassent à 100", () => {
    const sortie = zoomer([plan(0, 3, 130), plan(3, 6, 115), plan(6, 9, 130)], piste());
    expect(tailles(sortie)).toEqual([100, 130, 100]);
    expect(sortie[1].zoomDemande).toBe(true);
  });

  it("visage ou mains refusés, ou aucune piste : 115, et les voisins à 115 repassent à 100", () => {
    const plans = [plan(0, 3, 115), plan(3, 6, 100), plan(6, 9, 115)];
    const mainLevee = piste({ mains: Array.from({ length: 90 }, (_, i) => ({ t: i * 0.1, x: 0.66, y: 0.3, ouverte: true })) });
    const mentonCoupe = piste({ echantillon: () => ({ boite: [0.4, 0.2, 0.2, 0.75] }) });
    for (const p of [mainLevee, mentonCoupe, null, undefined]) {
      const sortie = zoomer(plans, p);
      expect(tailles(sortie)).toEqual([100, 115, 100]);
      expect(sortie[1].cadre).not.toEqual(zoomer(plans, piste())[1].cadre);
    }
  });

  it("un zoom à cheval sur deux plans, refusé sur la seconde partie : tout le passage à 115", () => {
    const tard = piste({ mains: Array.from({ length: 30 }, (_, i) => ({ t: 5 + i * 0.1, x: 0.66, y: 0.3, ouverte: true })) });
    const sortie = appliquerZooms([plan(0, 4, 100), plan(4, 9, 100)], [{ debutSec: 2, finSec: 7 }], QUATRE_K, 9 / 16, 130, tard);
    expect(sortie.filter((x) => x.zoomDemande).map((x) => [x.debutSec, x.finSec, x.taille])).toEqual([[2, 7, 115]]);
  });

  it("sans taille donnée : 115, comme aujourd'hui", () => {
    expect(tailles(appliquerZooms([plan(0, 3, 100)], [{ debutSec: 0, finSec: 3 }], QUATRE_K))).toEqual([115]);
  });
});
