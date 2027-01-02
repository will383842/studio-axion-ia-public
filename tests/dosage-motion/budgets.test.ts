/** D-05 : un niveau d'animation veut dire un nombre. Champ `animation.parMinute` absent = comme avant. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUDGETS_ANIMATION, choisirDansBudget, ELEMENT_MIN_SEC, nombrePermis, SANS_ANIMATION_AVANT_SEC, SANS_CHANGEMENT_MAX_SEC, type CandidatAnimation } from "@/briques/dosage-motion/budgets";
import { CRANS_PERMIS, DOSAGE_DEFAUT_CODE } from "@/briques/dosage-motion/crans";
import { LIBELLES_CRANS } from "@/components/dosage-motion/BoutonDosage";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { schemaAnimation } from "@/domaine/facecam-style/animation";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { budgetDuStyle, retireesAvecDosage } from "@/moteurs/montage-facecam/dosage";
import { cartesPosees, habillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { cartePosee } from "@/moteurs/montage-facecam/raccords";
import { signatureMontage, partiesARefaire } from "@/moteurs/montage-facecam/retouche";

const NIVEAUX: DosageMotion[] = ["aucun", "sobre", "equilibre", "dynamique"];
const animation = (id: string, debutSec: number, autres: Partial<CandidatAnimation> = {}): CandidatAnimation => ({ id, debutSec, finSec: debutSec + 2, ...autres });
const DIX = Array.from({ length: 10 }, (_, i) => animation(`a${i}`, 2 + i * 6));

function ecarts(gardes: CandidatAnimation[]): number[] {
  const l = [...gardes].sort((a, b) => a.debutSec - b.debutSec);
  return l.slice(1).map((c, i) => c.debutSec - l[i].finSec);
}

describe("le tableau des budgets, case par case", () => {
  it.each([
    ["aucun", { min: 0, max: 0 }, 0, { min: 0, max: 0 }, { min: 0, max: 0 }, 0],
    ["sobre", { min: 1, max: 2 }, 0, { min: 1, max: 1 }, { min: 0, max: 0 }, 2],
    ["equilibre", { min: 3, max: 4 }, 1, { min: 2, max: 2 }, { min: 1, max: 2 }, 3],
    ["dynamique", { min: 5, max: 6 }, 2, { min: 3, max: 4 }, { min: 3, max: 4 }, 3],
  ] as const)("%s", (niveau, parMinute, pleinEcran, motsEnGros, bruitages, ecranPartage) => {
    const b = BUDGETS_ANIMATION[niveau];
    expect(b.parMinute).toEqual(parMinute);
    expect(b.pleinEcranParMinute).toBe(pleinEcran);
    expect(b.motsEnGrosParMinute).toEqual(motsEnGros);
    expect(b.bruitagesParMinute).toEqual(bruitages);
    expect(b.ecranPartageMax).toBe(ecranPartage);
  });

  it("l'écart entre deux animations : 4, 3 et 2 secondes", () => {
    expect([BUDGETS_ANIMATION.sobre.ecartMinSec, BUDGETS_ANIMATION.equilibre.ecartMinSec, BUDGETS_ANIMATION.dynamique.ecartMinSec]).toEqual([4, 3, 2]);
    expect(SANS_ANIMATION_AVANT_SEC).toBe(1);
  });
});

describe("nombrePermis", () => {
  it("90 s en Posé : 2 à 3", () => expect(nombrePermis("sobre", 90)).toEqual({ min: 2, max: 3 }));
  it("dès 10 s, au moins une animation permise (sauf Aucune)", () => {
    expect(nombrePermis("sobre", 10).max).toBe(1);
    expect(nombrePermis("aucun", 60)).toEqual({ min: 0, max: 0 });
  });
  it.each([Number.NaN, 0, -5])("durée %s : rien", (d) => expect(nombrePermis("dynamique", d)).toEqual({ min: 0, max: 0 }));
});

describe("choisirDansBudget", () => {
  it("dix candidats en 60 s : 0, 2, 4 et 6 selon le niveau", () => {
    expect(NIVEAUX.map((n) => choisirDansBudget(DIX, n, 60).gardes.length)).toEqual([0, 2, 4, 6]);
  });

  it("chaque candidat est soit gardé, soit retiré", () => {
    const r = choisirDansBudget(DIX, "equilibre", 60);
    expect([...r.gardes, ...r.retires].map((c) => c.id).sort()).toEqual(DIX.map((c) => c.id).sort());
  });

  it("huit candidats sur dix au début : il en reste au moins un dans chaque moitié", () => {
    const l = [...Array.from({ length: 8 }, (_, i) => animation(`d${i}`, 1 + i * 2.4)), animation("f1", 40), animation("f2", 50)];
    for (const niveau of ["sobre", "equilibre", "dynamique"] as const) {
      const g = choisirDansBudget(l, niveau, 60).gardes;
      expect(g.some((c) => c.debutSec < 30)).toBe(true);
      expect(g.some((c) => c.debutSec >= 30)).toBe(true);
    }
  });

  it("jamais deux animations plus proches que l'écart du niveau", () => {
    const serres = Array.from({ length: 40 }, (_, i) => animation(`s${i}`, 1 + i * 1.5, { finSec: 2 + i * 1.5 }));
    for (const niveau of ["sobre", "equilibre", "dynamique"] as const) {
      const g = choisirDansBudget(serres, niveau, 61).gardes;
      expect(g.length).toBeGreaterThan(1);
      expect(Math.min(...ecarts(g))).toBeGreaterThanOrEqual(BUDGETS_ANIMATION[niveau].ecartMinSec);
    }
  });

  it("de part et d'autre d'une frontière de parts, l'écart tient aussi", () => {
    const l = [animation("a", 28, { finSec: 29.5 }), animation("b", 30.5)];
    expect(choisirDansBudget(l, "sobre", 60).gardes.map((c) => c.id)).toEqual(["a"]);
  });

  it("les animations déjà gardées comptent, ne sont ni rendues ni retirées, et l'écart est gardé autour d'elles", () => {
    const deja = [animation("m1", 10), animation("m2", 30)];
    const r = choisirDansBudget(DIX, "equilibre", 60, deja);
    expect(r.gardes).toHaveLength(2);
    expect([...r.gardes, ...r.retires].map((c) => c.id)).not.toContain("m1");
    expect(Math.min(...ecarts([...r.gardes, ...deja]))).toBeGreaterThanOrEqual(3);
  });

  it("le plein écran a son propre budget", () => {
    const pleins = DIX.map((c) => ({ ...c, pleinEcran: true }));
    expect(NIVEAUX.map((n) => choisirDansBudget(pleins, n, 60).gardes.length)).toEqual([0, 0, 1, 2]);
  });

  it("un titre à 0,2 s est gardé ; une carte à 0,2 s est retirée", () => {
    expect(choisirDansBudget([animation("t", 0.2, { titre: true })], "sobre", 60).gardes.map((c) => c.id)).toEqual(["t"]);
    expect(choisirDansBudget([animation("c", 0.2)], "sobre", 60).gardes).toEqual([]);
  });

  it("le minimum n'est jamais forcé : deux idées donnent deux animations, même en Intense", () => {
    expect(choisirDansBudget([animation("a", 5), animation("b", 30)], "dynamique", 60).gardes).toHaveLength(2);
  });

  it.each([Number.NaN, 0, -1])("durée %s : liste vide, aucune erreur", (d) => {
    expect(choisirDansBudget(DIX, "dynamique", d).gardes).toEqual([]);
  });
});

const reel = JSON.parse(readFileSync("tests/fixtures/img7747-v2-montage-reel.json", "utf-8")) as { mots: MotHorodate[] };
const MOTS = reel.mots.filter((m) => m.finSec <= 100);
const base = { pisteMonteeCle: "facecam/v-05/montage.mov", dureeSec: 100, mots: MOTS, prefixeCartes: "facecam/v-05/cartes" };
const NB_POSEES = cartesPosees(base).auto.length;
const carteDuMonteur = (id: string, debutSec: number) => cartePosee({ id, debutSec, finSec: debutSec + 3, disposition: "ecran-partage", modele: null, textes: [], description: "carte demandée" } as never)!;

describe("cartes automatiques du face caméra avec budget", () => {
  it("la vidéo témoin porte plus de cartes que le budget Posé", () => {
    expect(NB_POSEES).toBeGreaterThan(nombrePermis("sobre", 100).max);
  });

  it("sans budget : quatre crans et sans cran rendent la même chose qu'avant, même objet", () => {
    const r = ["auto-x"];
    for (const cran of [undefined, "equilibre", "dynamique"] as const) {
      expect(retireesAvecDosage(cran, r, base)).toBe(r);
      expect(retireesAvecDosage(cran, r, base, undefined)).toBe(r);
    }
    for (const cran of ["aucun", "sobre"] as const) expect(retireesAvecDosage(cran, r, base, undefined)).toEqual(retireesAvecDosage(cran, r, base));
  });

  it("en Posé : le nombre posé tient dans le budget, sans écart trop court ni carte masquée qui réapparaît", () => {
    const h = habillageFacecam({ ...base, cartesAutoRetirees: retireesAvecDosage("sobre", [], base, { niveau: "sobre" }) });
    expect(h.cartesAuto.length).toBeGreaterThan(0);
    expect(h.cartesAuto.length).toBeLessThanOrEqual(nombrePermis("sobre", 100).max);
    expect(Math.min(Infinity, ...ecarts(h.cartesAuto))).toBeGreaterThanOrEqual(4);
  });

  it("une carte déplacée puis retirée par le budget ne fait pas réapparaître la carte qu'elle masquait", () => {
    const vues = cartesPosees(base).vues;
    for (const deplacee of vues) {
      for (const cible of vues) {
        const entree = { ...base, cartesAuto: [{ cle: deplacee.cle, debutSec: cible.debutSec }] };
        const posees = cartesPosees({ ...entree, cartesAutoRetirees: retireesAvecDosage("sobre", [], entree, { niveau: "sobre" }) }).auto;
        expect(posees.length).toBeLessThanOrEqual(nombrePermis("sobre", 100).max);
        expect(Math.min(Infinity, ...ecarts(posees))).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("une carte du monteur compte dans le budget : il reste d'autant moins de place", () => {
    const entree = { ...base, cartes: [carteDuMonteur("m1", 5)] };
    const posees = cartesPosees({ ...entree, cartesAutoRetirees: retireesAvecDosage("sobre", [], entree, { niveau: "sobre" }) }).auto;
    expect(posees.length).toBeLessThanOrEqual(nombrePermis("sobre", 100).max - 1);
  });

  it("Aucune avec budget : comme le cran aucun", () => {
    expect(retireesAvecDosage("aucun", [], base, { niveau: "aucun" })).toEqual(retireesAvecDosage("aucun", [], base));
  });

  it("sous-titres identiques en Aucune et en Rythmé", () => {
    const segments = (n: DosageMotion) => habillageFacecam({ ...base, cartesAutoRetirees: retireesAvecDosage(n, [], base, { niveau: n }) }).entree.segments;
    expect(segments("aucun")).toEqual(segments("equilibre"));
  });

  it("trois cartes du monteur en Posé : les trois restent, aucune automatique", () => {
    const cartes = [carteDuMonteur("m1", 5), carteDuMonteur("m2", 40), carteDuMonteur("m3", 80)];
    const entree = { ...base, cartes };
    const h = habillageFacecam({ ...entree, cartesAutoRetirees: retireesAvecDosage("sobre", [], entree, { niveau: "sobre" }) });
    expect(h.cartes).toHaveLength(3);
    expect(h.cartesAuto).toHaveLength(0);
  });
});

const commande = (parMinute: boolean | undefined, cran: DosageMotion) =>
  ({ styles: { lut: null, styleVerrouille: { ...structuredClone(STYLE_NEUTRE), numero: 1, animation: { niveauParDefaut: cran, ...(parMinute === undefined ? {} : { parMinute }) } } } }) as unknown as CommandeFabrication;

describe("le réglage du style `animation.parMinute`", () => {
  it("absent ou false : aucun budget", () => {
    expect(budgetDuStyle(commande(undefined, "sobre"))).toBeUndefined();
    expect(budgetDuStyle(commande(false, "sobre"))).toBeUndefined();
    expect(budgetDuStyle({ styles: { lut: null } } as unknown as CommandeFabrication)).toBeUndefined();
  });

  it("allumé : le niveau de la commande", () => {
    expect(budgetDuStyle(commande(true, "dynamique"))).toEqual({ niveau: "dynamique" });
    expect(budgetDuStyle({ ...commande(true, "dynamique"), dosageMotion: { cran: "sobre", choisiPar: "video" } } as unknown as CommandeFabrication)).toEqual({ niveau: "sobre" });
  });

  it("le schéma l'accepte ; le neutre ne le porte pas", () => {
    expect(schemaAnimation.parse({ niveauParDefaut: "sobre", parMinute: true })).toEqual({ niveauParDefaut: "sobre", parMinute: true });
    expect("parMinute" in STYLE_NEUTRE.animation).toBe(false);
  });

  it("le changer fait refaire l'habillage et les plans, pas la passe image", () => {
    const signature = (p: boolean | undefined) => signatureMontage({ facecam: { passages: [] } }, commande(p, "sobre").styles!.styleVerrouille);
    expect([...partiesARefaire(signature(undefined), signature(true))].sort()).toEqual(["habillage", "plans"]);
  });
});

describe("les autres générateurs ne bougent pas", () => {
  it("crans, libellés et défauts figés", () => {
    const tous = ["aucun", "sobre", "equilibre", "dynamique"];
    const sansAucun = ["sobre", "equilibre", "dynamique"];
    expect(LIBELLES_CRANS).toStrictEqual({ aucun: "Aucun", sobre: "Sobre", equilibre: "Équilibré", dynamique: "Dynamique" });
    expect(CRANS_PERMIS).toStrictEqual({ avocat: tous, facecam: tous, "demo-facecam": tous, "tutoriel-outil": tous, "cas-concret": sansAucun, tableau: sansAucun, "image-video": sansAucun, "facecam-animee": ["dynamique"] });
    expect(DOSAGE_DEFAUT_CODE).toStrictEqual({ avocat: "equilibre", facecam: "equilibre", "demo-facecam": "equilibre", "tutoriel-outil": "equilibre", "cas-concret": "equilibre", tableau: "equilibre", "image-video": "equilibre", "facecam-animee": "dynamique" });
  });
});

it("X-35 : les seuils du rythme, provisoires", () => {
  expect(SANS_CHANGEMENT_MAX_SEC).toStrictEqual({ aucun: 10, sobre: 9, equilibre: 8, dynamique: 7 });
  expect(ELEMENT_MIN_SEC).toBe(1.5);
});
