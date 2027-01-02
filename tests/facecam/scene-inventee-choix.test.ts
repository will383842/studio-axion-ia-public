/** Fiche D-16, le juge : réponses enregistrées, textes inventés, aucun appel. */
import { describe, expect, it } from "vitest";
import { depuisElements, lireBlocAnimation, versTemps, type BlocAnimation, type MotMonte } from "@/domaine/facecam-animation";
import { MODELE_SCENE, schemaScene } from "@/domaine/scene-inventee";
import { consigneScene, jugerScene, messageScene, roleScene, schemaReponseScene, type ContexteScene } from "@/moteurs/montage-facecam/scene-inventee-choix";
import CAS from "../fixtures/scene-inventee/scenes.json";

const VIDE: BlocAnimation = { version: 1, moteur: "aucun", niveau: "dynamique", numeroStyle: 1, plaquettes: [] };
const contexte = (mots: MotMonte[], plus: Partial<ContexteScene> = {}): ContexteScene => ({ mots, dureeSec: mots.at(-1)!.finSec, niveau: "dynamique", occupes: [], bloc: VIDE, demandees: [], nomsInterdits: [], ...plus });
const codes = (r: ReturnType<typeof jugerScene>) => ("fautes" in r ? [...new Set(r.fautes.map((f) => f.code))] : []);
const copie = <T>(x: T): T => structuredClone(x);
type Brute = { mot: number; motFin: number; raison: string; pieces: Record<string, unknown>[]; gestes: Record<string, unknown>[] };
const bonne = (n: number, changer: (s: Brute) => void = () => {}) => {
  const c = copie(CAS.bonnes[n]);
  changer(c.reponse.scene as unknown as Brute);
  return c;
};
const juger = (c: ReturnType<typeof bonne>, plus: Partial<ContexteScene> = {}) => jugerScene(c.reponse, contexte(c.mots, plus));
const acceptee = (r: ReturnType<typeof jugerScene>) => {
  if (!("scene" in r)) throw new Error(JSON.stringify(r));
  return r;
};

describe("D-16 · le juge", () => {
  it.each(CAS.bonnes.map((c) => [c.nom, c] as const))("%s : acceptée, chaque moment sur son mot", (_nom, c) => {
    const r = acceptee(juger(c));
    expect(schemaScene.safeParse(r.scene).success).toBe(true);
    expect(r.remplace).toBeUndefined();
    expect(r.plaquette).toMatchObject({ modele: MODELE_SCENE, motDebut: c.reponse.scene.mot, motFin: c.reponse.scene.motFin, raison: c.reponse.scene.raison });
    const bloc = { ...VIDE, plaquettes: [r.plaquette] };
    expect(lireBlocAnimation(JSON.parse(JSON.stringify(bloc)))).toEqual(bloc);
    const [e] = versTemps(bloc, c.mots);
    expect(e.debut).toBe(c.mots[c.reponse.scene.mot].debutSec);
    expect(e.instants).toEqual(r.plaquette.contenu.instants);
    for (const t of e.instants!) expect(c.mots.some((m) => m.debutSec === t)).toBe(true);
    expect({ debut: e.debut, fin: e.fin, instants: e.instants, scene: r.scene }).toEqual(c.attendu);
  });

  it.each(CAS.mauvaises.map((c) => [c.code, c.nom, c] as const))("%s : %s", (code, _nom, c) => {
    const r = jugerScene(c.reponse, contexte(c.mots));
    expect(codes(r)).toContain(code);
    expect("scene" in r).toBe(false);
  });

  it("une mauvaise scène par code, de S1 à S9", () => {
    expect(CAS.mauvaises.map((c) => c.code)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"]);
  });

  it("le texte de la scène vaut les mots dits, sans la ponctuation de bord", () => {
    const c = bonne(1);
    c.mots[4].mot = "tard,";
    expect(acceptee(juger(c)).scene.pieces[0]).toMatchObject({ texte: "plus tard" });
  });

  it("« rien à inventer » n'est pas une faute, quel que soit le niveau", () => {
    expect(jugerScene({ scene: null }, contexte(CAS.bonnes[0].mots))).toEqual({ rien: true });
    expect(jugerScene({ scene: null }, contexte(CAS.bonnes[0].mots, { niveau: "sobre" }))).toEqual({ rien: true });
  });

  it("hors « Intense », ou réponse illisible : S1", () => {
    expect(codes(juger(bonne(1), { niveau: "equilibre" }))).toContain("S1");
    for (const brut of [undefined, "non", {}, { scene: 1 }]) expect(codes(jugerScene(brut, contexte(CAS.bonnes[0].mots)))).toEqual(["S1"]);
  });

  it("numéro hors du passage, quatre mots, « nombre » sans nombre dit : S2", () => {
    expect(codes(juger(bonne(1, (s) => Object.assign(s.pieces[1], { a: 14 }))))).toEqual(["S2"]);
    expect(codes(juger(bonne(1, (s) => Object.assign(s.pieces[1], { a: 12 }))))).toContain("S2");
    expect(codes(juger(bonne(1, (s) => Object.assign(s.pieces[0], { sorte: "nombre" }))))).toContain("S2");
  });

  it("superposées seulement après un geste : S3", () => {
    const r = juger(bonne(3, (s) => (s.gestes[0].vers = { x: 5, y: 0 })));
    expect(codes(r)).toEqual(["S3"]);
  });

  it("« ranger » ailleurs que dans une icône : S3", () => {
    expect(codes(juger(bonne(0, (s) => (s.gestes[0].dans = "b"))))).toContain("S3");
  });

  it("trois icônes sans geste passeraient pour une invention : S5", () => {
    const r = juger(
      bonne(2, (s) => {
        s.pieces[1] = { id: "t", sorte: "icone", icone: "bulle", case: { x: 0, y: 2, l: 1, h: 1 }, quand: 6, depuis: "place" };
        s.gestes = [];
      }),
    );
    expect(codes(r)).toEqual(["S5"]);
  });

  it("nom interdit, sans casse ni accent : S7", () => {
    expect(codes(juger(bonne(1), { nomsInterdits: ["Súite"] }))).toEqual(["S7"]);
  });

  it("lien qui traverse une pièce : S9 ; trop courte ou trop longue : S9", () => {
    const traverse = juger(bonne(2, (s) => Object.assign(s.pieces[1], { case: { x: 2, y: 1, l: 2, h: 1 } })));
    expect(codes(traverse)).toEqual(["S9"]);
    const longue = bonne(1);
    longue.mots[13].finSec = 8.5;
    expect(codes(juger(longue, { dureeSec: 20 }))).toEqual(["S9"]);
  });

  it("dernier geste trop près de la sortie : S9", () => {
    expect(codes(juger(bonne(1, (s) => (s.gestes[0].quand = 12))))).toEqual(["S9"]);
  });

  it("passage pris par une carte ou par une animation demandée : S6 ; choisie d'office : remplacée", () => {
    const c = bonne(1);
    expect(codes(juger(c, { occupes: [{ debutSec: 2, finSec: 3 }] }))).toEqual(["S6"]);
    const bloc = depuisElements([{ id: "Chrono", debut: 2, fin: 3.4 }], c.mots, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 1 });
    expect(codes(juger(c, { bloc, demandees: ["p1"] }))).toEqual(["S6"]);
    const r = acceptee(juger(c, { bloc }));
    expect(r.remplace).toBe("p1");
    expect(r.plaquette.id).toBe("p2");
    const deux = depuisElements([{ id: "Chrono", debut: 2, fin: 2.9 }, { id: "Chrono", debut: 4, fin: 4.9 }], c.mots, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 1 });
    expect(codes(juger(c, { bloc: deux }))).toEqual(["S6"]);
  });

  it("toutes les fautes d'un coup, cinq au plus, 200 signes chacune", () => {
    const r = juger(bonne(1, (s) => Object.assign(s, { gestes: [], mot: 0, motFin: 15 })), { nomsInterdits: ["tard", "suite"], occupes: [{ debutSec: 0, finSec: 9 }] });
    if (!("fautes" in r)) throw new Error("fautes attendues");
    expect(codes(r).length).toBeGreaterThan(2);
    expect(r.fautes.length).toBeLessThanOrEqual(5);
    for (const f of r.fautes) expect(f.message.length).toBeLessThanOrEqual(200);
  });
});

describe("D-16 · la consigne, le message, le rôle", () => {
  it("la consigne est fixe, courte, et nomme la grille, les icônes et les gestes", () => {
    const c = consigneScene();
    expect(consigneScene()).toBe(c);
    expect(c.length).toBeLessThan(5000);
    for (const t of ["6", "4", "coche", "appel", "deplacer", "ranger", "relier", "barrer", '{"scene":null}', "120", "zoom", "orbite"]) expect(c).toContain(t);
  });

  it("ses deux exemples passent le juge, le troisième répond null", () => {
    const blocs = [...consigneScene().matchAll(/^Mots : (.+)\nRéponse : (.+)$/gm)];
    expect(blocs).toHaveLength(3);
    const juges = blocs.map(([, phrase, reponse]) => {
      const mots = phrase.split(" ").map((x, i) => ({ mot: x.replace(/^\d+:/, ""), debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
      return jugerScene(JSON.parse(reponse), contexte(mots));
    });
    expect(juges.map((r) => ("scene" in r ? "scene" : "rien" in r ? "rien" : JSON.stringify(r)))).toEqual(["scene", "scene", "rien"]);
  });

  it("le message porte les mots numérotés, les passages pris et les animations choisies, rien d'autre", () => {
    const { mots } = bonne(1);
    const bloc = depuisElements([{ id: "Chrono", debut: 2, fin: 3.4 }], mots, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 1 });
    const m = messageScene(contexte(mots, { bloc, demandees: ["p1"], occupes: [{ debutSec: 6, finSec: 6.9 }], nomsInterdits: ["Dupont"] }));
    expect(m).toContain("0:Avant 1:on");
    expect(m).toContain("12 à 13");
    expect(m).toMatch(/Chrono.*4 à 6.*demandée/);
    expect(m).not.toContain("Dupont");
    expect(messageScene(contexte(mots), [{ code: "S5", message: "aucun geste" }])).toContain("S5 aucun geste");
  });

  it("le rôle : écriture, effort bas, simulation sans scène", () => {
    const r = roleScene();
    expect(r).toMatchObject({ effort: "low", maxTokens: 6000, consigne: consigneScene() });
    expect(r.schema).toBe(schemaReponseScene);
    expect(schemaReponseScene.parse(r.simuler({} as never))).toEqual({ scene: null });
  });
});

describe("RELECTURE-93 · un nom de deux lettres", () => {
  it("un nom entier de deux lettres ne s'affiche pas ; le morceau de deux lettres d'un nom plus long ne compte pas", () => {
    const c = bonne(1);
    const affiche = JSON.parse(JSON.stringify(c.reponse)) as { scene: { raison: string } };
    affiche.scene.raison = `${affiche.scene.raison} Li`;
    expect(codes(juger({ ...c, reponse: affiche as never }, { nomsInterdits: ["Li"] }))).toEqual(["S7"]);
    expect(codes(juger({ ...c, reponse: affiche as never }, { nomsInterdits: ["Li Zzzzz"] }))).toEqual([]);
  });
});
