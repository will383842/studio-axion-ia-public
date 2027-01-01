/** X-22a — décision « un aperçu léger fait-il gagner du temps ? » sur des mesures fabriquées. Aucun média, aucun calcul lourd. */
import { describe, expect, it } from "vitest";
import { CIBLE_PART, SCENARIOS, SEUIL_PART, decider, tableauMarkdown } from "../../outils/mesure-apercu/decider.mjs";

type Taille = "normale" | "reduite";
type Prise = "60s" | "180s";
interface Mesure { etape: string; taille: Taille; prise: Prise; essai: 1 | 2 | 3; dureeSec: number; picMo: number; erreur?: string }

const ETAPES = ["texte", "visages", "son", "passe", "cadrage", "calage", "cartes", "composition", "controle"];
/** Pareilles aux deux tailles : mesurées une seule fois. */
const COMMUNES = ["texte", "visages", "son", "calage"];

/** Des mesures complètes : chaque étape à deux tailles dure 100 s en normale et `part(...)` × 100 s en réduite ; les communes 5 s. */
function mesures(part: (etape: string, prise: Prise) => number = () => 0.4, reduction = 5): Mesure[] {
  const liste: Mesure[] = [];
  for (const prise of ["60s", "180s"] as const) {
    for (const essai of [1, 2, 3] as const) {
      for (const etape of ETAPES) {
        liste.push({ etape, taille: "normale", prise, essai, dureeSec: COMMUNES.includes(etape) ? 5 : 100, picMo: 2000 });
        if (!COMMUNES.includes(etape)) liste.push({ etape, taille: "reduite", prise, essai, dureeSec: 100 * part(etape, prise), picMo: 800 });
      }
      liste.push({ etape: "reduction", taille: "reduite", prise, essai, dureeSec: reduction, picMo: 500 });
    }
  }
  return liste;
}

/** Les trois essais d'une étape prennent ces durées. */
const avecEssais = (liste: Mesure[], etape: string, taille: Taille, durees: number[]) =>
  liste.map((m) => (m.etape === etape && m.taille === taille && m.prise === "60s" ? { ...m, dureeSec: durees[m.essai - 1]! } : m));

describe("mesure de l'aperçu : scénarios et seuils", () => {
  it("les retouches (B et C) décident ; la première vidéo et le visage changé sont pour information", () => {
    expect(SEUIL_PART).toBe(0.5);
    expect(CIBLE_PART).toBe(0.35);
    expect(Object.fromEntries(Object.entries(SCENARIOS).map(([n, s]) => [n, s.decide]))).toEqual({ A: false, B: true, C: true, D: false });
    expect(SCENARIOS.A.etapes).toEqual(ETAPES);
    expect(SCENARIOS.B.etapes).toEqual(["son", "cadrage", "calage", "cartes", "composition", "controle"]);
    expect(SCENARIOS.C.etapes).toEqual(["cartes", "composition", "controle"]);
    expect(SCENARIOS.D.etapes).toEqual(["passe", "cadrage", "composition", "controle"]);
  });

  it("tout à 0,4 : on continue", () => {
    const r = decider(mesures());
    expect(r.verdict).toBe("continuer");
    expect(r.parScenario["60s"].C.part).toBeCloseTo(0.4);
    // Les étapes communes (son, calage) comptent des deux côtés : la part de B est plus haute que 0,4.
    expect(r.parScenario["60s"].B.part).toBeCloseTo((5 + 5 + 4 * 40) / 410);
  });

  it("B à 0,55 sur la prise de 180 s : on arrête", () => {
    // son + calage = 10 s communes ; les quatre autres à 53,875 s : 225,5 / 410 = 0,55.
    const r = decider(mesures((_, prise) => (prise === "180s" ? 0.53875 : 0.4)));
    expect(r.parScenario["180s"].B.part).toBeCloseTo(0.55);
    expect(r.verdict).toBe("arreter");
    expect(r.raisons.join(" ")).toContain("B");
  });

  it("A à 0,8 avec B et C à 0,4 : on continue (la première vidéo ne décide pas)", () => {
    const base = mesures((e) => (e === "passe" ? 3 : 0.1), 5);
    const r = decider(base);
    expect(r.parScenario["60s"].A.part).toBeGreaterThan(0.5);
    expect(r.parScenario["60s"].B.part).toBeLessThanOrEqual(0.5);
    expect(r.verdict).toBe("continuer");
  });

  it("une étape absente ne compte pas zéro : non concluant", () => {
    const r = decider(mesures().filter((m) => !(m.etape === "cartes" && m.taille === "reduite" && m.prise === "60s")));
    expect(r.verdict).toBe("non-concluant");
    expect(r.parScenario["60s"].C.part).toBeNull();
    expect(r.raisons.join(" ")).toContain("cartes");
  });

  it("un essai absent ou en erreur, une prise absente : non concluant", () => {
    expect(decider(mesures().filter((m) => !(m.etape === "son" && m.essai === 3))).verdict).toBe("non-concluant");
    expect(decider(mesures().map((m) => (m.etape === "cadrage" && m.essai === 2 ? { ...m, erreur: "panne" } : m))).verdict).toBe("non-concluant");
    expect(decider(mesures().filter((m) => m.prise !== "180s")).verdict).toBe("non-concluant");
    expect(decider([]).verdict).toBe("non-concluant");
  });

  it("un essai chanceux ne décide pas : 10, 10 et 20 s, non concluant", () => {
    const r = decider(avecEssais(mesures(), "composition", "reduite", [10, 10, 20]));
    expect(r.verdict).toBe("non-concluant");
    expect(r.raisons.join(" ")).toContain("composition");
    // À 25 % d'écart au plus, la médiane compte.
    expect(decider(avecEssais(mesures(), "composition", "reduite", [40, 44, 50])).parScenario["60s"].C.reduit).toBeCloseTo(40 + 44 + 40);
  });

  it("le bruit d'une étape très courte (moins d'une seconde d'écart) ne bloque pas la décision", () => {
    expect(decider(avecEssais(mesures(), "controle", "reduite", [0.04, 0.05, 0.09])).verdict).toBe("continuer");
  });

  it("le temps de réduire la prise compte dans la passe image réduite", () => {
    const sans = decider(mesures(undefined, 0)).parScenario["60s"].D;
    const avec = decider(mesures(undefined, 30)).parScenario["60s"].D;
    expect(avec.reduit! - sans.reduit!).toBeCloseTo(30);
    expect(avec.normal).toBeCloseTo(sans.normal!);
  });

  it("un pic de mémoire plus haut que celui de la vidéo finale : on ne continue pas", () => {
    const r = decider(mesures().map((m) => (m.etape === "cartes" && m.taille === "reduite" ? { ...m, picMo: 2500 } : m)));
    expect(r.verdict).toBe("arreter");
    expect(r.raisons.join(" ")).toContain("mémoire");
  });
});

describe("mesure de l'aperçu : tableau", () => {
  it("sans mesure : « mesure non faite » et aucun chiffre", () => {
    const texte = tableauMarkdown([]);
    expect(texte).toContain("mesure non faite");
    expect(texte).not.toMatch(/\d/);
  });

  it("avec des mesures : les parts et le verdict en toutes lettres", () => {
    const texte = tableauMarkdown(mesures());
    expect(texte).not.toContain("mesure non faite");
    expect(texte).toContain("0,40");
    expect(texte).toContain("Verdict : continuer");
  });
});
