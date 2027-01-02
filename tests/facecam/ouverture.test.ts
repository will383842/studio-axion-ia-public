/** X-33 : les débuts possibles sont tirés des mots dits, et contrôlés. Textes inventés, aucun appel. */
import { describe, expect, it } from "vitest";
import { controlerOuvertures, phrasesPossibles, roleOuverture, type ContexteOuverture } from "@/moteurs/montage-facecam/ouverture";
import type { MotMonteur } from "@/moteurs/montage-facecam/monteur/temps";

/** Une phrase de 6 mots dure 3 s ; une seconde de blanc entre deux phrases. `coupees` : numéros des phrases retirées. */
function prise(textes: string[], coupees: number[] = []) {
  const mots: MotMonteur[] = [];
  const phrases: { premier: number; dernier: number }[] = [];
  let t = 0;
  textes.forEach((texte, p) => {
    const premier = mots.length;
    for (const mot of texte.split(" ")) {
      mots.push({ index: mots.length, mot, debutPriseSec: t, finPriseSec: t + 0.45, monteeSec: coupees.includes(p) ? null : t });
      t += 0.5;
    }
    t += 1;
    phrases.push({ premier, dernier: mots.length - 1 });
  });
  return { mots, phrases };
}

const TEXTES = [
  "Bonjour à toutes et à tous.",
  "Votre équipe perd deux heures chaque jour.",
  "Une liste simple règle ce problème durablement.",
  "Donc on passe à la suite maintenant.",
  "Trois gestes suffisent pour bien démarrer demain.",
  "Vous gagnez du temps sans rien acheter.",
];
const P = prise(TEXTES);
const ctx = (plus: Partial<ContexteOuverture> = {}): ContexteOuverture => ({ ...P, nomsInterdits: ["Camille Exemple"], ...plus });
const proposition = (p: number, titre = "Deux heures perdues chaque jour") => ({ ...P.phrases[p], titre });
const lire = (...propositions: unknown[]) => controlerOuvertures({ propositions }, ctx());

describe("les phrases possibles", () => {
  it("entières, après les trois premières secondes, jamais la suite d'une autre", () => {
    expect(phrasesPossibles(P).map((p) => p.texte)).toEqual([TEXTES[1], TEXTES[2], TEXTES[4], TEXTES[5]]);
  });
  it("un passage coupé ne revient pas", () => {
    expect(phrasesPossibles(prise(TEXTES, [2])).map((p) => p.texte)).toEqual([TEXTES[1], TEXTES[4], TEXTES[5]]);
  });
  it("un passage douteux est écarté", () => {
    const m = P.mots[P.phrases[2].premier];
    expect(phrasesPossibles({ ...P, doutes: [{ debutSec: m.debutPriseSec, finSec: m.finPriseSec }] }).map((p) => p.texte)).not.toContain(TEXTES[2]);
  });
  it("trop courte, trop longue", () => {
    const x = prise(["Un début assez long pour passer.", "Oui bien sûr.", "un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze."]);
    expect(phrasesPossibles(x)).toEqual([]);
  });
});

describe("les contrôles de la réponse", () => {
  it("la phrase est écrite par le code, jamais recopiée", () => {
    const { bonnes, refus } = lire({ ...proposition(1), phrase: "Une phrase jamais dite." });
    expect(refus).toEqual([]);
    expect(bonnes).toHaveLength(1);
    expect(bonnes[0]).toMatchObject({ premierMot: P.phrases[1].premier, dernierMot: P.phrases[1].dernier, phrase: TEXTES[1], titre: "Deux heures perdues chaque jour" });
    expect(bonnes[0].debutPriseSec).toBe(P.mots[P.phrases[1].premier].debutPriseSec);
  });
  it.each([
    ["numéros hors de la prise", { premier: 900, dernier: 905 }, "mot-absent"],
    ["numéros inversés", { premier: P.phrases[1].dernier, dernier: P.phrases[1].premier }, "mot-absent"],
    ["à cheval sur deux phrases", { premier: P.phrases[1].premier + 2, dernier: P.phrases[2].premier + 2 }, "phrase-coupee"],
    ["dans les trois premières secondes", P.phrases[0], "deja-au-debut"],
    ["la suite d'une autre", P.phrases[3], "suite-d-une-autre"],
  ])("%s : écartée", (_nom, bornes, code) => {
    expect(lire({ ...bornes, titre: "Une liste qui aide" })).toEqual({ bonnes: [], refus: [code] });
  });
  it.each([
    ["un chiffre jamais dit", "Gagnez 80 % de temps", "chiffre-absent"],
    ["un tutoiement", "Gagne ton temps chaque jour", "tutoiement"],
    ["un nom", "Camille Exemple, formation", "titre"],
    ["plus de six mots", "Une liste simple pour gagner du temps", "titre"],
    ["un titre vide", "", "titre"],
  ])("%s : la proposition entière est écartée", (_nom, titre, code) => {
    expect(lire(proposition(1, titre))).toEqual({ bonnes: [], refus: [code] });
  });
  it("deux qui se recouvrent : la première seule ; deux bonnes sur cinq : deux rendues", () => {
    const r = lire(proposition(1), proposition(1, "Votre équipe perd du temps"), proposition(3), proposition(4, "Trois gestes pour démarrer"), { premier: 900, dernier: 901, titre: "Rien de dit" });
    expect(r.bonnes.map((o) => o.phrase)).toEqual([TEXTES[1], TEXTES[4]]);
    expect(r.refus).toEqual(["doublon", "suite-d-une-autre", "mot-absent"]);
  });
  it("cinq au plus ; une réponse illisible ne rend rien", () => {
    const x = prise(["Un début assez long pour passer.", ...Array.from({ length: 7 }, (_, i) => `Voici une idée utile numéro ${["a", "b", "c", "d", "e", "f", "g"][i]}.`)]);
    const r = controlerOuvertures({ propositions: x.phrases.slice(1).map((p) => ({ ...p, titre: "Une idée bien utile" })) }, { ...x, nomsInterdits: [] });
    expect(r.bonnes).toHaveLength(5);
    expect(controlerOuvertures("n'importe quoi", ctx())).toEqual({ bonnes: [], refus: [] });
  });
  it("le rôle rend des numéros de mots, et rien en simulation", () => {
    expect(roleOuverture.schema!.parse({ propositions: [{ premier: 1, dernier: 4, titre: "x y" }] }).propositions).toHaveLength(1);
    expect(roleOuverture.simuler({ contexte: {}, variable: "" })).toEqual({ propositions: [] });
  });
});

describe("X-33 · retouches après relecture", () => {
  it.each(["Parce que cela change tout pour vous.", "Parce qu'une liste règle ce problème durablement."])("%s : jamais un début", (texte) => {
    const x = prise([TEXTES[0], texte]);
    expect(phrasesPossibles(x)).toEqual([]);
  });
  it.each(["Je t’explique tout", "Je t'explique tout", "Ce qui t'attend"])("%s : tutoiement, écarté", (titre) => {
    expect(lire(proposition(1, titre)).refus).toEqual(["tutoiement"]);
  });
  it("un chiffre en lettres dans le titre doit être dit dans la prise", () => {
    expect(lire(proposition(1, "Gagnez trente heures par semaine")).refus).toEqual(["chiffre-absent"]);
    expect(lire(proposition(1, "Deux heures perdues chaque jour")).refus).toEqual([]);
    expect(controlerOuvertures({ propositions: [proposition(1, "Cinq minutes suffisent")] }, { ...prise([...TEXTES, "Il faut 5 minutes environ."]), nomsInterdits: [] }).refus).toEqual([]);
  });
  it("le début de la phrase dans la vidéo montée est donné à côté du temps de la prise", () => {
    const decale = { ...P, mots: P.mots.map((m) => ({ ...m, monteeSec: m.monteeSec === null ? null : m.monteeSec - 1 })) };
    const { bonnes } = controlerOuvertures({ propositions: [proposition(2)] }, { ...decale, nomsInterdits: [] });
    expect(bonnes[0].debutMonteeSec).toBe(bonnes[0].debutPriseSec - 1);
  });
});
