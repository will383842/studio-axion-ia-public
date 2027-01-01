/** B-09b : raccord d'une reprise partielle et phrase improvisée. Mots fabriqués, aucune voix. */
import { describe, expect, it } from "vitest";
import { MOTS_NEUFS_MIN, passagesImprovises, RACCORD_BLANC_SEC, RACCORD_MOTS_MAX, reprisesPartielles } from "@/briques/coupes/raccord-reprise";
import { calculerCoupes } from "@/briques/coupes";
import { estHesitation, estMotInacheve } from "@/briques/coupes/texte";
import type { MotHorodate } from "@/domaine/types";
import { couper, lireVerites, noterPrise } from "../../../outils/banc-coupes/mesurer";

/** « | » : un blanc d'une demi-seconde. */
function dire(phrase: string): MotHorodate[] {
  let t = 0;
  return phrase.split(/\s+/).flatMap((mot) => {
    if (mot === "|") {
      t += 0.5;
      return [];
    }
    const m = { mot, debutSec: +t.toFixed(3), finSec: +(t + 0.3).toFixed(3) };
    t += 0.35;
    return [m];
  });
}
const tous = (mots: MotHorodate[]) => mots.map((_, i) => i).filter((i) => !estHesitation(mots[i].mot) && !estMotInacheve(mots[i].mot));
const texteDe = (mots: MotHorodate[], passages: number[][]) => passages.map((p) => p.map((i) => mots[i].mot).join(" "));
const juger = (phrase: string, texte?: string) => {
  const mots = dire(phrase);
  const r = reprisesPartielles(mots, tous(mots), texte);
  return { retirer: texteDe(mots, r.retirer), doutes: texteDe(mots, r.doutes), indices: r };
};
const TEXTE = "Vos factures partent en retard chaque mois.";

describe("reprisesPartielles", () => {
  it("les seuils de la fiche", () => {
    expect([RACCORD_BLANC_SEC, RACCORD_MOTS_MAX, MOTS_NEUFS_MIN]).toEqual([0.25, 8, 3]);
  });

  it("la fin redite : le premier « en retard » est coupé, le début unique reste", () => {
    for (const texte of [TEXTE, undefined]) {
      const r = juger("Vos factures partent en retard | en retard chaque mois.", texte);
      expect(r.retirer).toEqual(["en retard"]);
      expect(r.indices.retirer).toEqual([[3, 4]]);
      expect(r.doutes).toEqual([]);
    }
  });

  it("un seul mot redit, avec le texte : un seul « en »", () => {
    expect(juger("Vos factures partent en | en retard chaque mois.", TEXTE).indices.retirer).toEqual([[3]]);
  });

  it("le mot coupé est ignoré : la suite n'est entendue qu'une fois", () => {
    expect(juger("Vos factures partent en retard cha- | partent en retard chaque mois.", TEXTE).retirer).toEqual(["partent en retard"]);
  });

  it("une hésitation entre les deux essais ne gêne pas", () => {
    expect(juger("Vos factures partent en retard euh | en retard chaque mois.").retirer).toEqual(["en retard"]);
  });

  it("trois départs : les deux premiers sont retirés", () => {
    expect(juger("Les devis partent en retard | partent en retard | partent en retard chaque mois.").retirer).toEqual(["partent en retard", "partent en retard"]);
  });

  it("un essai court entre deux essais complets : « partent en retard » ne s'entend qu'une fois", () => {
    for (const texte of [TEXTE, undefined]) {
      const phrase = "partent en retard | partent en | partent en retard chaque mois.";
      const r = juger(phrase, texte);
      expect(r.retirer).toEqual(["partent en", "partent en retard"]);
      const retires = new Set(r.indices.retirer.flat());
      expect(dire(phrase).filter((_, i) => !retires.has(i)).map((m) => m.mot).join(" ")).toBe("partent en retard chaque mois.");
    }
  });

  it("la relecture du raccord ne note pas deux fois le même doute", () => {
    const r = juger("de | de la maison | de la maison neuve.");
    expect([r.retirer, r.doutes]).toEqual([["de la maison"], ["de"]]);
  });

  it("trois essais identiques : seul le dernier reste", () => {
    const essai = "Vos factures partent en retard chaque mois.";
    const r = juger(`${essai} | ${essai} | ${essai}`, essai);
    expect(r.retirer).toEqual([essai, essai]);
    expect(r.indices.retirer.flat()).toEqual(Array.from({ length: 14 }, (_, i) => i));
  });

  it("une phrase écrite deux fois dans le texte, dite deux fois : gardée deux fois", () => {
    const phrase = "Vos factures partent en retard chaque mois.";
    const r = juger(`${phrase} | ${phrase}`, `${phrase} ${phrase}`);
    expect([r.retirer, r.doutes]).toEqual([[], []]);
    const mots = dire(`${phrase} | ${phrase}`);
    expect(calculerCoupes({ mots, dureeSec: 10, texteValide: `${phrase} ${phrase}`, regles: { meilleurePrise: true } }).coupes.filter((c) => c.type === "reprise")).toEqual([]);
  });

  it("sans blanc, rien n'est touché", () => {
    expect(juger("Vos factures partent en retard en retard chaque mois.").retirer).toEqual([]);
  });

  it("une répétition écrite dans le texte est gardée", () => {
    const r = juger("C'est très | très important pour vous.", "C'est très très important pour vous.");
    expect([r.retirer, r.doutes]).toEqual([[], []]);
    const deux = juger("Un pas de plus | un pas de plus chaque jour.", "Un pas de plus, un pas de plus chaque jour.");
    expect([deux.retirer, deux.doutes]).toEqual([[], []]);
  });

  it("« vous | vous demandez » sans texte : gardé, ni coupe ni doute", () => {
    const r = juger("vous | vous demandez pourquoi.");
    expect([r.retirer, r.doutes]).toEqual([[], []]);
  });

  it("un seul mot sans texte : un doute, pas une coupe", () => {
    const r = juger("On parle de | de vos devis.");
    expect([r.retirer, r.doutes]).toEqual([[], ["de"]]);
  });

  it("après une fin de phrase, moins de trois mots : un doute", () => {
    const r = juger("Nous passons chez vous. | Chez vous on gagne du temps.", "Nous passons chez vous. On gagne du temps.");
    expect([r.retirer, r.doutes]).toEqual([[], ["chez vous."]]);
  });

  it("ne modifie pas ses entrées", () => {
    const mots = dire("Vos factures partent en retard | en retard chaque mois.");
    const gardes = tous(mots);
    const avant = JSON.stringify([mots, gardes]);
    reprisesPartielles(mots, gardes, TEXTE);
    expect(JSON.stringify([mots, gardes])).toBe(avant);
  });
});

describe("passagesImprovises", () => {
  const juge = (avant: string, suite: string) => {
    const mots = dire(`${avant} | ${suite}`);
    const n = dire(avant).length;
    const passage = Array.from({ length: n }, (_, i) => i);
    return passagesImprovises(mots, [passage], mots.map((_, i) => i).slice(n));
  };

  it("une phrase finie avec trois mots neufs est gardée", () => {
    expect(juge("Vos factures partent souvent trop tard.", TEXTE)).toEqual([[0, 1, 2, 3, 4, 5]]);
  });

  it("un début abandonné reste coupé", () => {
    expect(juge("Vos factures partent en…", TEXTE)).toEqual([]);
    expect(juge("Vos factures partent bien souvent trop", TEXTE)).toEqual([]);
  });

  it("deux mots neufs ne suffisent pas, les hésitations ne comptent pas", () => {
    expect(juge("Vos factures partent euh souvent tard.", TEXTE)).toEqual([]);
  });

  it("au-delà des 40 mots gardés qui suivent, un mot redit compte comme neuf", () => {
    const loin = `${Array.from({ length: 40 }, () => "bla").join(" ")} ${TEXTE}`;
    expect(juge("Vos factures partent.", loin)).toEqual([[0, 1, 2]]);
    expect(juge("Vos factures partent.", TEXTE)).toEqual([]);
  });
});

describe("meilleure prise (règle existante, à allumer au branchement)", () => {
  const texte = "Vos devis vous prennent trop de temps chaque semaine.";
  const mots = dire("Vos devis euh vous prennent trop de temps chaque semaine. | | Vos devis vous prennent trop de temps chaque semaine. | | Vos devis vous prennent euh trop de temps chaque semaine.");

  it("le 2e essai, sans hésitation, est gardé en entier ; les deux autres sont coupés", () => {
    const plan = calculerCoupes({ mots, dureeSec: 20, texteValide: texte, regles: { meilleurePrise: true } });
    const garde = (i: number) => plan.gardes.some((g) => g.debutSec <= mots[i].debutSec && g.finSec >= mots[i].finSec);
    const deuxieme = mots.map((_, i) => i).slice(10, 19);
    expect(deuxieme.every(garde)).toBe(true);
    expect(mots.map((_, i) => i).filter((i) => !deuxieme.includes(i)).some(garde)).toBe(false);
  });
});

describe("trois essais identiques, par la meilleure prise", () => {
  it("à égalité, le 3e est gardé", () => {
    const essai = "Vos devis vous prennent trop de temps chaque semaine.";
    const mots = dire(`${essai} | | ${essai} | | ${essai}`);
    const plan = calculerCoupes({ mots, dureeSec: 20, texteValide: essai, regles: { meilleurePrise: true } });
    const garde = (i: number) => plan.gardes.some((g) => g.debutSec <= mots[i].debutSec && g.finSec >= mots[i].finSec);
    expect(mots.map((_, i) => i).filter(garde)).toEqual([18, 19, 20, 21, 22, 23, 24, 25, 26]);
  });
});

describe("banc : les 12 prises de synthèse", () => {
  const verites = lireVerites();

  it.each(["sans texte", "avec texte"])("le raccord ne retire aucun mot voulu, %s", (cas) => {
    expect(verites).toHaveLength(12);
    for (const v of verites) {
      const mots = v.mots.map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec }));
      const texte = cas === "avec texte" ? v.mots.filter((m) => m.role === "voulu").map((m) => m.texte).join(" ") : undefined;
      const coupes = texte ? calculerCoupes({ mots, dureeSec: v.dureeSec, texteValide: texte }).coupes : couper(v);
      const gardes = mots.map((_, i) => i).filter((i) => !coupes.some((c) => c.debutSec < mots[i].finSec - 0.08 && c.finSec > mots[i].debutSec + 0.08));
      const ajoutees = reprisesPartielles(mots, gardes, texte).retirer.map((p) => ({ debutSec: mots[p[0]].debutSec, finSec: mots[p[p.length - 1]].finSec }));
      const eteint = noterPrise(v, coupes);
      const allume = noterPrise(v, [...coupes, ...ajoutees]);
      expect(allume.motsRetiresATort, v.nom).toBeLessThanOrEqual(eteint.motsRetiresATort);
      expect(allume.motsRognes, v.nom).toBeLessThanOrEqual(eteint.motsRognes);
    }
  });
});
