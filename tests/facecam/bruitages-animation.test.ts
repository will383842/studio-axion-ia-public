/** D-11, étapes 5 à 8 : les sons des animations, posés au mixage, sous la voix. Sons fabriqués et sons de la banque. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { PALETTE } from "@/briques/bruitages/palette";
import * as dosage from "@/briques/dosage-motion/budgets";
import { depuisElements, type MotMonte } from "@/domaine/facecam-animation";
import { avancerReexportFacecam, completerAvecDeclinaisons, etatRepriseFormats } from "@/moteurs/montage-facecam/declinaisons";
import { TOURS_MAX } from "./aide-chaine";
import type { Travail } from "@/domaine/types";
import { bruitagesDemandes, bruitagesDesAnimations, commandeAvecVerre, phraseBruitages } from "@/moteurs/montage-facecam/effets-chaine";
import { mesurerEcarts, poserBruitages } from "../../studio-rendu/src/son/bruitages";
import { jusquAuBout, scenarioAnime } from "./animation-chaine.test";
import type { OutilsMontage } from "@/briques/composition/montage";
import type { CommandeFabrication } from "@/domaine/types";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { avancerHabillagesFormats } from "@/moteurs/montage-facecam/declinaisons";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const mots: MotMonte[] = Array.from({ length: 120 }, (_, i) => ({ mot: "alors", debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const motsAvec = (rang: number, mot: string) => mots.map((m, i) => (i === rang ? { ...m, mot } : m));
const bloc = (debuts: number[], niveau: "sobre" | "equilibre" | "dynamique" = "dynamique") =>
  depuisElements(debuts.map((debut) => ({ id: "Chrono", debut, fin: debut + 2 })), mots, { moteur: "plaquettes-v4", niveau, numeroStyle: 1 });
const base = { entrees: { facecamBruitages: 1 }, style: { niveau: "discrets" as const, volume: 0 }, mots, dureeSec: 60 };

describe("D-11 · les bruitages des animations", () => {
  it("sans la marque figée, ou style « aucun » : aucun son", () => {
    expect(bruitagesDesAnimations({ ...base, entrees: {}, bloc: bloc([5]) })).toEqual({ places: [], retires: 0 });
    expect(bruitagesDesAnimations({ ...base, style: { niveau: "aucun", volume: 0 }, bloc: bloc([5]) })).toEqual({ places: [], retires: 0 });
    expect(bruitagesDesAnimations({ ...base, bloc: null })).toEqual({ places: [], retires: 0 });
  });

  it("un son à l'image où la plaquette se pose, 18 dB sous la voix ; « marqués » ajoute 2 dB, jamais au-delà de -12", () => {
    const [son] = bruitagesDesAnimations({ ...base, bloc: bloc([5]) }).places;
    expect(son!.debutSec).toBeGreaterThan(5);
    expect(son!.debutSec).toBeLessThan(6);
    expect(son!.gainDb).toBe(-18);
    const gain = (niveau: "discrets" | "marques", volume: number) => bruitagesDesAnimations({ ...base, style: { niveau, volume }, bloc: bloc([5]) }).places[0]!.gainDb;
    expect(gain("marques", 0)).toBe(-16);
    expect(gain("marques", 6)).toBe(-12);
    expect(gain("discrets", -6)).toBe(-24);
  });

  it("« Posé » reste muet ; en mode uni le son suit l'entrée unie", () => {
    expect(bruitagesDesAnimations({ ...base, bloc: bloc([5], "sobre") }).places).toEqual([]);
    const uni = bruitagesDesAnimations({ ...base, mouvementUni: true, bloc: bloc([5]) }).places[0]!;
    expect(uni.debutSec).toBeCloseTo(5 + 11 / 30, 5);
  });

  it("un chiffre dit n'est jamais couvert", () => {
    const parle = motsAvec(11, "45 %"); // de 5,5 s à 5,9 s
    expect(bruitagesDesAnimations({ ...base, mots: parle, bloc: bloc([5.3]) })).toEqual({ places: [], retires: 1 });
  });

  it("le son demandé au monteur passe d'abord : à moins de 3 s, le nôtre tombe et il est compté", () => {
    const deja = bruitagesDemandes([{ id: "m1", famille: "impact", monteeSec: 6 } as never], 60);
    expect(bruitagesDesAnimations({ ...base, bloc: bloc([5]), dejaPoses: deja })).toEqual({ places: [], retires: 1 });
  });

  it("le nombre par minute vient des budgets d'animation", () => {
    const debuts = [2, 8, 14, 20, 26, 32, 38, 44, 50];
    const n = bruitagesDesAnimations({ ...base, bloc: bloc(debuts) }).places.length;
    expect(n).toBeLessThanOrEqual(dosage.BUDGETS_ANIMATION.dynamique.bruitagesParMinute.max);
    expect(n).toBeGreaterThan(0);
  });

  it("les médias de la palette sont joints à la commande ; sans son de la palette, la commande est la même", () => {
    const { places } = bruitagesDesAnimations({ ...base, bloc: bloc([5]) });
    const c = commandeAvecVerre({ medias: {} as Record<string, never> }, { bruitages: places } as never);
    const s = PALETTE.find((p) => p.id === places[0]!.elementId)!;
    expect(c.medias![s.id]).toEqual({ cle: s.cle, mime: "audio/wav", dureeSec: s.dureeSec });
    const intacte = { medias: {} };
    expect(commandeAvecVerre(intacte, { bruitages: [] } as never)).toBe(intacte);
  });

  it("le bilan : rien quand aucun son n'était prévu", () => {
    expect(phraseBruitages({ places: [], retires: 0 })).toBe("");
    const un = bruitagesDesAnimations({ ...base, bloc: bloc([5]) }).places;
    expect(phraseBruitages({ places: [un[0]!, un[0]!], retires: 1 })).toBe("2 bruitages posés ; 1 retiré pour ne pas couvrir un chiffre ou un autre son.");
    expect(phraseBruitages({ places: un, retires: 0 })).toBe("1 bruitage posé.");
    expect(phraseBruitages({ places: [], retires: 2 })).toBe("Aucun bruitage posé ; 2 retirés pour ne pas couvrir un chiffre ou un autre son.");
  });

  it("au mixage, l'écart mesuré avec une voix fabriquée suit le volume (18, 12 et 24 dB)", () => {
    const voix = Float32Array.from({ length: 48_000 * 2 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 300 * i) / 48_000));
    const wav = readFileSync(resolve("public/bruitages/chiffre-1.wav"));
    const debut = wav.indexOf("data") + 8;
    const canaux = wav.readUInt16LE(22);
    const pcm = Float32Array.from({ length: Math.floor((wav.length - debut) / (2 * canaux)) }, (_, i) => wav.readInt16LE(debut + 2 * canaux * i) / 32768);
    for (const [volume, ecart] of [[0, 18], [6, 12], [-6, 24]] as const) {
      const gainDb = bruitagesDesAnimations({ ...base, style: { niveau: "discrets", volume }, bloc: bloc([5]) }).places[0]!.gainDb;
      const mix = Float32Array.from(voix);
      const { piste } = poserBruitages(mix, voix, [{ pcm, debutSec: 0.5, gainDb, passeHautHz: 120 }]);
      expect(mesurerEcarts(voix, piste, [0.5]).ecartsDb[0]).toBeCloseTo(ecart, 0);
    }
  });
});

describe("D-11 · les sons du monteur et des effets dans les autres formats", () => {
  const joue = async (entrees: Record<string, unknown>) => {
    const monteur = { son: { bruitages: [{ id: "bru1", nom: "impact", monteeSec: 2, famille: "impact" }] } };
    const s = scenarioAnime({ formats: ["1:1"], entrees: { facecamMonteur: monteur, ...entrees } });
    s.commande.styles.styleVerrouille!.bruitages = { niveau: "discrets", volume: 0 };
    const etat = await jusquAuBout(s);
    const noms = (b: { elementId: string }[] | undefined) => (b ?? []).map((x) => x.elementId);
    const carre = s.rendus.filter((r) => r.operation === "composition" && r.idRendu.includes("1-1") );
    return { etat, vertical: noms(etat.habillage!.base.bruitages), carre: noms(etat.declinaisons!.habillages!["1:1"]!.base.bruitages), demandes: JSON.stringify(carre) };
  };

  it("avec la marque : le son demandé au monteur est aussi au format carré, une seule fois", async () => {
    const r = await joue({ facecamBruitages: 1 });
    expect(r.vertical).toContain("bruit-impact-1");
    expect(r.carre.filter((n) => n === "bruit-impact-1")).toHaveLength(1);
    expect(r.etat.declinaisons!.sonsCommuns?.map((b) => b.elementId)).toEqual(["bruit-impact-1"]);
  });

  it("sans la marque : le carré reste muet comme avant, et l'état ne gagne aucun champ", async () => {
    const r = await joue({});
    expect(r.vertical).toContain("bruit-impact-1");
    expect(r.carre).toEqual([]);
    expect(r.etat.declinaisons).not.toHaveProperty("sonsCommuns");
  });

  it("un effet raté n'y laisse pas son son ; tant qu'il se rend, la composition du format attend", async () => {
    const son = (planId: string) => ({ elementId: "bruit-impact-1", declencheur: "impact", debutSec: 2, dureeSec: 0.16, gainDb: -12, planId });
    const base = { plans: [], segments: [], dureeSec: 10, bruitages: [son("fx-rate"), son("bru1")] };
    const etatDe = (statut: string) =>
      ({ habillage: { cartes: [], base: {}, effets: [{ id: "fx-rate", statut }] }, declinaisons: { version: 1, ratios: ["1:1"], source: { largeur: 1080, hauteur: 1920 }, plans: {}, cadrages: {}, cartes: {}, habillages: { "1:1": { cartes: [], base: structuredClone(base), alertesControle: [] } } } }) as unknown as EtatChaine;
    const c = { entrees: { facecamBruitages: 1 } } as unknown as CommandeFabrication;
    const outils = {} as OutilsMontage;
    const enCours = etatDe("soumise");
    await avancerHabillagesFormats(enCours, c, { travailId: "t", versionId: "v" }, outils);
    expect(enCours.declinaisons!.habillages!["1:1"]!.composition).toBeUndefined();
    const rate = etatDe("echec");
    // La composition elle-même n'est pas l'objet : les outils vides la font échouer après le tri des sons.
    await avancerHabillagesFormats(rate, c, { travailId: "t", versionId: "v" }, outils).catch(() => {});
    expect(rate.declinaisons!.habillages!["1:1"]!.base.bruitages!.map((b) => b.planId)).toEqual(["bru1"]);
  });
});

describe("D-11 · un format ajouté après coup garde les bruitages", () => {
  async function ajoute(entrees: Record<string, unknown>) {
    const monteur = { son: { bruitages: [{ id: "bru1", nom: "impact", monteeSec: 9, famille: "impact" }] } };
    const noms = (b: { elementId: string }[] | undefined) => (b ?? []).map((x) => x.elementId).sort();
    const prepare = (formats?: string[]) => {
      const s = scenarioAnime({ ...(formats ? { formats } : {}), entrees: { facecamMonteur: monteur, ...entrees } });
      s.commande.styles.styleVerrouille!.bruitages = { niveau: "discrets", volume: 0 };
      return s;
    };
    const avant = await jusquAuBout(prepare(["1:1"]));
    const s = prepare();
    const etat = await jusquAuBout(s);
    const fabrication = completerAvecDeclinaisons({ sorties: [], noteQualite: { globale: 1, alertes: [] }, lignesReelles: [], projetMontage: {} } as never, etat);
    const chaine = etatRepriseFormats(JSON.parse(JSON.stringify(fabrication.projetMontage)), ["1:1"])!;
    let travail = { id: "t-2", type: "reexport", etapes: [], creeLe: new Date(0).toISOString(), parametres: { chaine } } as unknown as Travail;
    for (let i = 0; i < TOURS_MAX; i++) {
      const r = await avancerReexportFacecam(travail, s.commande, s.deps, i * 5_000);
      travail = r.travail;
      if (r.resultat) return { fabrique: noms(avant.declinaisons!.habillages!["1:1"]!.base.bruitages), ajoute: noms((travail.parametres!.chaine as EtatChaine).declinaisons!.habillages!["1:1"]!.base.bruitages) };
    }
    throw new Error("format ajouté jamais fini");
  }

  it("avec la marque : les mêmes sons que fabriqué d'emblée, plaquettes comprises", async () => {
    const r = await ajoute({ facecamBruitages: 1 });
    expect(r.fabrique).toEqual(["bruit-impact-1", "souffle-1"]);
    expect(r.ajoute).toEqual(r.fabrique);
  });

  it("sans la marque : muet comme avant", async () => {
    expect((await ajoute({})).ajoute).toEqual([]);
  });
});
