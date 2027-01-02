/** D-10 · la capture : calcul du cadre et placement sur la phrase (pur). Textes inventés, aucune image. */
import { describe, expect, it } from "vitest";
import type { Cadre01, CaptureFacecam } from "@/domaine/captures-facecam";
import { recaler, type MotMonte } from "@/domaine/facecam-animation";
import { CAPTURE, cadreCapture, plaquettesCaptures } from "@/moteurs/montage-facecam/captures-animation";

const capture = (id: string, x: Partial<CaptureFacecam & { cle: string }> = {}): CaptureFacecam & { cle: string } => ({
  id, cle: `rangement/${id}`, fichierId: `f-${id}`, nom: "Capture 1", phrase: "mon tableau de bord", largeur: 1920, hauteur: 1080,
  rienACacher: false, zonesCachees: 1, valideLe: "2026-01-01T00:00:00.000Z", ...x,
});
const PHRASE = "bonjour à tous voici mon tableau de bord et il change tout pour votre équipe chaque matin";
const mots = (texte = PHRASE): MotMonte[] => texte.split(" ").map((mot, k) => ({ mot, debutSec: k * 0.5, finSec: k * 0.5 + 0.4, priseSec: k * 0.5 }));
const placer = (x: Partial<Parameters<typeof plaquettesCaptures>[0]> = {}) => plaquettesCaptures({ captures: [capture("a")], mots: mots(), dureeSec: 30, occupes: [], ...x });
const ZONE: Cadre01 = { x: 0.25, y: 0.25, l: 0.5, h: 0.25 };

describe("D-10 · cadreCapture : une ligne par cas", () => {
  it("avec zone : la zone, agrandie pour remplir le cadre", () => {
    const r = cadreCapture({ largeur: 1180, hauteur: 2556, zone: ZONE });
    expect(r.fenetre).toEqual(ZONE);
    expect(r.largeur).toBe(Math.floor((590 * 566) / 639));
    expect(r.hauteur).toBe(566);
    expect(r.texteLisible).toBe(true);
  });
  it("avec zone : jamais plus de 2 fois la taille d'origine", () => {
    expect(cadreCapture({ largeur: 400, hauteur: 300, zone: ZONE })).toMatchObject({ largeur: 400, hauteur: 150, texteLisible: true });
  });
  it("avec zone sur ordinateur : lisible à partir de 1,5 fois", () => {
    expect(cadreCapture({ largeur: 1920, hauteur: 1080, zone: ZONE }).texteLisible).toBe(false);
    expect(cadreCapture({ largeur: 1920, hauteur: 1080, zone: { x: 0, y: 0, l: 0.3, h: 0.3 } }).texteLisible).toBe(true);
  });
  it("debout, sans zone : le haut de l'écran, à 600 px de large", () => {
    const r = cadreCapture({ largeur: 1180, hauteur: 2556 });
    expect(r).toMatchObject({ largeur: 600, hauteur: 566, texteLisible: true });
    expect(r.fenetre).toMatchObject({ x: 0, y: 0, l: 1 });
    expect(r.fenetre.h).toBeCloseTo(566 / ((2556 * 600) / 1180), 5);
  });
  it("couchée, sans zone : l'écran entier ; 1920 px de large est dit illisible", () => {
    expect(cadreCapture({ largeur: 1920, hauteur: 1080 })).toEqual({ largeur: 929, hauteur: 522, fenetre: { x: 0, y: 0, l: 1, h: 1 }, texteLisible: false });
    expect(cadreCapture({ largeur: 620, hauteur: 300 }).texteLisible).toBe(true);
    expect(cadreCapture({ largeur: 621, hauteur: 300 }).texteLisible).toBe(false);
  });
  it("dimensions inconnues : l'image entière, sans déborder, rien d'affirmé", () => {
    expect(cadreCapture({ largeur: 1, hauteur: 1 })).toEqual({ largeur: 929, hauteur: 566, fenetre: { x: 0, y: 0, l: 1, h: 1 }, texteLisible: null });
  });
  it.each([[1920, 1080], [1180, 2556], [3000, 600], [200, 150], [800, 800], [600, 4000], [2560, 1440]])("%i × %i : proportions gardées, tout dans 929 × 566", (largeur, hauteur) => {
    for (const zone of [undefined, ZONE]) {
      const r = cadreCapture({ largeur, hauteur, zone });
      expect(r.largeur).toBeLessThanOrEqual(CAPTURE.largeurMax);
      expect(r.hauteur).toBeLessThanOrEqual(CAPTURE.hauteurMax);
      const montre = (largeur * r.fenetre.l) / (hauteur * r.fenetre.h);
      expect(Math.abs(r.largeur / r.hauteur / montre - 1)).toBeLessThan(0.01);
    }
  });
});

describe("D-10 · plaquettesCaptures : sur la phrase", () => {
  it("commence au premier mot de la phrase, 3,2 s, avec sa lecture", () => {
    const r = placer();
    expect(r.absentes).toEqual([]);
    expect(r.lectures).toEqual({ "capture/a": "rangement/a" });
    expect(r.plaquettes).toHaveLength(1);
    const p = r.plaquettes[0];
    expect(p).toMatchObject({ id: "c1", modele: "capture-inclinee", motDebut: 4, decalageDebutSec: 0, contenu: { medias: ["capture/a"] } });
    const { bloc } = recaler({ version: 1, moteur: "plaquettes-v4", niveau: "sobre", numeroStyle: 1, plaquettes: r.plaquettes }, mots(), mots());
    expect(bloc.plaquettes).toHaveLength(1);
  });
  it("coupe remise avant elle : toujours sur son mot", () => {
    const avant = mots();
    const p = placer({ mots: avant }).plaquettes[0];
    const apres = [{ mot: "euh", debutSec: 0, finSec: 0.4, priseSec: 100 }, ...avant.map((m) => ({ ...m, debutSec: m.debutSec + 1, finSec: m.finSec + 1 }))];
    const { bloc } = recaler({ version: 1, moteur: "plaquettes-v4", niveau: "sobre", numeroStyle: 1, plaquettes: [p] }, avant, apres);
    expect(apres[bloc.plaquettes[0].motDebut].mot).toBe("mon");
  });
  it("sans validation ou retirée : aucune plaquette, aucune lecture", () => {
    for (const x of [{ valideLe: "" }, { zonesCachees: 0 }, { retireLe: "2026-01-02" }]) {
      expect(placer({ captures: [capture("a", x)] })).toEqual({ plaquettes: [], lectures: {}, absentes: [] });
    }
  });
  it("phrase introuvable : dite, jamais posée au hasard", () => {
    expect(placer({ captures: [capture("a", { phrase: "un agenda partagé" })] })).toEqual({ plaquettes: [], lectures: {}, absentes: [{ id: "a", raison: "introuvable" }] });
  });
  it("un passage pris au moment du mot : pas de place", () => {
    const r = placer({ occupes: [{ debutSec: 1, finSec: 3 }] });
    expect(r.plaquettes).toEqual([]);
    expect(r.lectures).toEqual({});
    expect(r.absentes).toEqual([{ id: "a", raison: "pas-de-place" }]);
  });
  it("un passage suit : raccourcie jusqu'à 2,1 s, en dessous pas de place", () => {
    const dits = mots();
    const p = placer({ mots: dits, occupes: [{ debutSec: 4.2, finSec: 6 }] }).plaquettes[0];
    expect(dits[p.motFin].finSec + p.decalageFinSec).toBeCloseTo(4.2, 3);
    expect(placer({ occupes: [{ debutSec: 4, finSec: 6 }] }).absentes).toEqual([{ id: "a", raison: "pas-de-place" }]);
  });
  it("la vidéo finit trop tôt : pas de place", () => {
    expect(placer({ dureeSec: 3.5 }).absentes).toEqual([{ id: "a", raison: "pas-de-place" }]);
  });
  it("deux captures proches : jamais deux objets, numérotées dans le temps", () => {
    const proches = placer({ captures: [capture("b", { phrase: "il change tout" }), capture("a")] });
    expect(proches.plaquettes.map((p) => [p.id, p.contenu.medias])).toEqual([["c1", ["capture/a"]]]);
    expect(proches.absentes).toEqual([{ id: "b", raison: "pas-de-place" }]);
    const loin = placer({ captures: [capture("b", { phrase: "chaque matin" }), capture("a")] });
    expect(loin.plaquettes.map((p) => [p.id, p.contenu.medias])).toEqual([["c1", ["capture/a"]], ["c2", ["capture/b"]]]);
  });
});

describe("X-23a · cadreCapture avec limites", () => {
  it("la capture tient dans la boîte donnée ; sans limites, comme avant", () => {
    const boite = { largeurMax: 1000, hauteurMax: 630 };
    expect(cadreCapture({ largeur: 1920, hauteur: 1080 }, boite)).toMatchObject({ largeur: 1000, hauteur: 562, texteLisible: false });
    expect(cadreCapture({ largeur: 1180, hauteur: 2556 }, { largeurMax: 400, hauteurMax: 630 }).largeur).toBe(400);
    expect(cadreCapture({ largeur: 1920, hauteur: 1080 })).toMatchObject({ largeur: 929, hauteur: 522 });
  });
});
