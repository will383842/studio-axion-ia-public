/**
 * B-09a : répétitions ratées coupées, mots voulus gardés. Fonctions pures de `repetitions-voulues.ts`, et essais de
 * garde sur `calculerCoupes` sans la règle (le comportement d'aujourd'hui).
 */
import { describe, expect, it } from "vitest";
import type { MotHorodate } from "@/domaine/types";
import { calculerCoupes } from "@/briques/coupes";
import { estRepetitionVoulue, jugerMarqueur, jugerMotDHesitation } from "@/briques/coupes/repetitions-voulues";

/** Mots posés à la suite (0,3 s par mot, 0,05 s entre deux) ; `pauses[i]` ajoute un blanc avant le mot d'indice i. */
function poser(texte: string, pauses: Record<number, number> = {}): MotHorodate[] {
  let t = 0;
  return texte.split(" ").map((mot, i) => {
    t += pauses[i] ?? 0;
    const m = { mot, debutSec: +t.toFixed(3), finSec: +(t + 0.3).toFixed(3) };
    t += 0.35;
    return m;
  });
}

const indices = (debut: number, fin: number) => Array.from({ length: fin - debut }, (_, k) => debut + k);

describe("estRepetitionVoulue, sans texte", () => {
  it.each([
    ["vous vous demandez pourquoi"],
    ["nous nous voyons demain"],
    ["vous vous en allez"],
    ["vous vous y rendez"],
    ["vous vous êtes trompés"],
    ["vous vous faites plaisir"],
    ["vous vous dites oui"],
    ["nous nous sommes vus"],
    ["Vous vous demandez, pourtant"],
  ])("« %s » : voulue", (texte) => {
    expect(estRepetitionVoulue(poser(texte), 0)).toBe("voulue");
  });

  it.each([["vous vous le dossier"], ["vous vous chez moi"], ["vous vous assez"], ["vous vous nez"], ["nous nous le point"], ["vous vous en"], ["vous vous"]])("« %s » : doute", (texte) => {
    expect(estRepetitionVoulue(poser(texte), 0)).toBe("doute");
  });

  it.each([["je je pense", 1], ["le le point", 1], ["très très important", 1], ["vous nous voyez", 1], ["il faut il faut partir", 2]] as const)("« %s » : ratée", (texte, taille) => {
    expect(estRepetitionVoulue(poser(texte), 0, undefined, taille)).toBe("ratee");
  });
});

describe("estRepetitionVoulue, avec le texte retrouvé", () => {
  it("le texte a la même répétition suivie du même mot : voulue", () => {
    expect(estRepetitionVoulue(poser("un très très grand projet"), 1, "C'est un très très grand projet.")).toBe("voulue");
    expect(estRepetitionVoulue(poser("il faut il faut partir"), 0, "Il faut, il faut partir.", 2)).toBe("voulue");
  });

  it("la répétition seule, suivie d'un autre mot : doute", () => {
    expect(estRepetitionVoulue(poser("un très très beau projet"), 1, "C'est un très très grand projet.")).toBe("doute");
    expect(estRepetitionVoulue(poser("très très"), 0, "C'est très très grand.")).toBe("doute");
  });

  it("répétition en fin de texte et fin de prise : voulue", () => {
    expect(estRepetitionVoulue(poser("merci très très"), 1, "Merci, très très.")).toBe("voulue");
  });

  it("répétition absente du texte : ratée, même pour « vous vous »", () => {
    expect(estRepetitionVoulue(poser("vous vous demandez"), 0, "Vous demandez un devis.")).toBe("ratee");
    expect(estRepetitionVoulue(poser("je je pense"), 0, "Je pense à vous.")).toBe("ratee");
  });
});

describe("jugerMotDHesitation", () => {
  const o = { silenceSec: 0.25 };

  it("un mot ordinaire ou « euh » : règle d'aujourd'hui", () => {
    expect(jugerMotDHesitation(poser("alors euh voilà"), 1, o)).toBeNull();
    expect(jugerMotDHesitation(poser("alors voilà"), 0, o)).toBeNull();
  });

  it.each(["ben", "bah", "hum", "bon"])("« %s » présent dans le texte : gardé", (mot) => {
    const mots = poser(`${mot} voilà`, { 1: 1 });
    expect(jugerMotDHesitation(mots, 0, { ...o, texteValide: `${mot}, voilà.` })).toBe("garde");
  });

  it("« Ben » absent du texte : coupé comme aujourd'hui, même collé", () => {
    expect(jugerMotDHesitation(poser("ben voilà"), 0, { ...o, texteValide: "Voilà." })).toBeNull();
  });

  it("sans texte, « ben » entre deux silences (début de prise compris) : coupé", () => {
    expect(jugerMotDHesitation(poser("oui ben voilà", { 1: 0.5, 2: 0.5 }), 1, o)).toBe("coupe");
    expect(jugerMotDHesitation(poser("ben voilà", { 1: 0.5 }), 0, o)).toBe("coupe");
    expect(jugerMotDHesitation(poser("voilà ben", { 1: 0.5 }), 1, o)).toBe("coupe");
  });

  it("sans texte, « ben » collé d'un côté : gardé", () => {
    expect(jugerMotDHesitation(poser("ben voilà"), 0, o)).toBe("garde");
    expect(jugerMotDHesitation(poser("oui ben voilà", { 1: 0.5 }), 1, o)).toBe("garde");
    expect(jugerMotDHesitation(poser("oui ben voilà", { 2: 0.5 }), 1, o)).toBe("garde");
  });

  it("« bon » : coupé seulement entre deux silences, avec un texte qui ne l'a pas ou sans texte", () => {
    const isole = poser("oui bon voilà", { 1: 0.5, 2: 0.5 });
    const colle = poser("un bon projet");
    for (const texteValide of [undefined, "Oui, voilà."]) {
      expect(jugerMotDHesitation(isole, 1, { ...o, texteValide })).toBe("coupe");
      expect(jugerMotDHesitation(colle, 1, { ...o, texteValide })).toBe("garde");
    }
  });
});

describe("jugerMarqueur", () => {
  const o = { silenceSec: 0.25 };
  const juger = (mots: MotHorodate[], passage: number[], marqueur: number[]) => {
    const apres = marqueur[marqueur.length - 1] + 1;
    return jugerMarqueur(mots, passage, marqueur, indices(apres, Math.min(mots.length, apres + 12)), o);
  };

  it("« vous attendez un retour » : doute, rien n'est coupé", () => {
    const mots = poser("Envoyez le devis. vous attendez un retour", { 3: 1 });
    expect(juger(mots, indices(0, 7), [4])).toBe("doute");
  });

  it.each(["je recommence", "je reprends", "on recommence", "on reprend", "je refais"])("« pardon, %s » : ratée, sans autre preuve", (fort) => {
    const mots = poser(`Nous aidons les pardon, ${fort}.`);
    expect(juger(mots, indices(0, mots.length), [3])).toBe("ratee");
  });

  it("marqueur au milieu d'une phrase, « je recommence » juste après : ratée", () => {
    const mots = poser("Nous aidons pardon je recommence nous aidons les artisans");
    expect(juger(mots, indices(0, 3), [2])).toBe("ratee");
  });

  it("« je reprends » dans la phrase suivante ne compte pas", () => {
    const mots = poser("Vous attendez un retour. Ensuite je reprends la main.");
    expect(juger(mots, indices(0, 4), [1])).toBe("doute");
  });

  it("silence et reprise de mots : ratée", () => {
    const mots = poser("Nous aidons les attends, nous aidons les artisans", { 4: 0.6 });
    expect(juger(mots, indices(0, 4), [3])).toBe("ratee");
  });

  it("silence avant le marqueur et reprise : ratée", () => {
    const mots = poser("Nous aidons les zut nous aidons les artisans", { 3: 0.6 });
    expect(juger(mots, indices(0, 4), [3])).toBe("ratee");
  });

  it("reprise sans silence, ou silence sans reprise : doute", () => {
    expect(juger(poser("Nous aidons les mince nous aidons les artisans"), indices(0, 4), [3])).toBe("doute");
    expect(juger(poser("Nous aidons les mince voici une autre idée", { 4: 0.6 }), indices(0, 4), [3])).toBe("doute");
  });

  it("les mots repris doivent revenir dans l'ordre", () => {
    const mots = poser("Nous aidons attends, aidons nous", { 3: 0.6 });
    expect(juger(mots, indices(0, 3), [2])).toBe("doute");
  });

  it("« non pardon » : les deux mots du marqueur ne comptent pas", () => {
    const mots = poser("Nous aidons non pardon nous aidons les artisans", { 4: 0.6 });
    expect(juger(mots, indices(0, 4), [2, 3])).toBe("ratee");
  });

  it("passage d'un seul mot hors marqueur : ce mot doit revenir", () => {
    expect(juger(poser("Nous attends, nous aidons", { 2: 0.6 }), [0, 1], [1])).toBe("ratee");
    expect(juger(poser("Nous attends, vous aidez", { 2: 0.6 }), [0, 1], [1])).toBe("doute");
  });

  it("aucun mot hors marqueur : doute, même avec un silence", () => {
    expect(juger(poser("Pardon. voici la suite", { 1: 0.6 }), [0], [0])).toBe("doute");
  });
});

/** Gardes : ce que la règle ne doit pas changer. Vertes avant et après ; ici sans `fauxPositifs`. */
describe("B-09a · gardes sur calculerCoupes", () => {
  const dit = (texte: string, pauses: Record<number, number> = {}) => {
    const mots = poser(texte, pauses);
    const plan = calculerCoupes({ mots, dureeSec: mots[mots.length - 1].finSec + 0.5 });
    return mots.filter((m) => plan.gardes.some((g) => (m.debutSec + m.finSec) / 2 >= g.debutSec && (m.debutSec + m.finSec) / 2 <= g.finSec)).map((m) => m.mot).join(" ");
  };

  it("« je je » et « le le point » sont coupés", () => {
    expect(dit("Alors je je pense à le le point.")).toBe("Alors je pense à le point.");
  });

  it("« pardon, je recommence » coupe toujours", () => {
    expect(dit("Nous aidons les. Pardon, je recommence. Nous aidons les artisans.", { 3: 1, 6: 1 })).toBe("Nous aidons les artisans.");
  });

  it("« euh » est toujours coupé", () => {
    expect(dit("Nous aidons euh les artisans.")).toBe("Nous aidons les artisans.");
  });
});
