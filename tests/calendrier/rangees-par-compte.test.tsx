/** D5 (= ST-3) : la grille Semaine range LinkedIn et Facebook par compte (marque puis personne), teinte douce, « + » qui passe le compte. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { entreeCompteur, rangeesDeCadence, type CompteRangee } from "@/components/calendrier/rangees-calendrier";
import { CIBLES_FORMAT_DEFAUT } from "@/domaine/cadence/cibles-format";

const AUJ = "2026-11-11";
const marque: CompteRangee = { compteId: "a:li:12345", service: "linkedin", famille: "marque", nom: "Axion IA", initiales: "AI", programme: 3, objectif: 7 };
const personne: CompteRangee = { compteId: "p:li:profil", service: "linkedin", famille: "personne", nom: "Prénom Test", initiales: "PT", programme: 7, objectif: 7 };
const carte = (cle: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour: "2026-11-11", reseau: "linkedin", type: "image", etat: "programme", heure: "09:00", titre: cle, ...o });
const entrees = [
  carte("m1", { compteId: marque.compteId, compteFamille: "marque" }),
  carte("p1", { compteId: personne.compteId, compteFamille: "personne" }),
  carte("i1", { reseau: "instagram" }),
];
const rendre = (comptes?: readonly CompteRangee[], lot = entrees) => {
  const rangees = rangeesDeCadence(CIBLES_FORMAT_DEFAUT, lot.map(entreeCompteur), ["linkedin", "instagram"], comptes);
  return { rangees, html: renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={lot} rangees={rangees} lienAjout={(j, r, c) => `/c?jour=${j}&ajout=${r}${c ? `&compte=${c}` : ""}`} />) };
};

describe("rangeesDeCadence avec comptes", () => {
  it("2 comptes LinkedIn : deux sous-groupes, marque puis personne ; la carte n'est que dans le sien", () => {
    const { rangees } = rendre([marque, personne]);
    const li = rangees.filter((r) => r.reseau === "linkedin");
    expect(li.map((r) => r.compteFamille)).toEqual(expect.arrayContaining(["marque", "personne"]));
    expect(li.findIndex((r) => r.compteFamille === "marque")).toBeLessThan(li.findIndex((r) => r.compteFamille === "personne"));
    const m = entrees[0];
    expect(li.filter((r) => r.accepte(m)).map((r) => r.compteFamille)).toEqual(["marque"]);
  });
  it("1 seul compte : aucun sous-groupe (pas de régression)", () => {
    const { rangees } = rendre([marque]);
    expect(rangees.every((r) => r.compteFamille === undefined)).toBe(true);
  });
  it("sans comptes : rangées d'avant, à l'identique", () => {
    const sans = rangeesDeCadence(CIBLES_FORMAT_DEFAUT, entrees.map(entreeCompteur), ["linkedin", "instagram"]);
    expect(sans.map((r) => r.id)).toEqual(rendre(undefined).rangees.map((r) => r.id));
  });
  it("Instagram n'a jamais de sous-groupe", () => {
    expect(rendre([marque, personne]).rangees.filter((r) => r.reseau === "instagram").every((r) => r.compteFamille === undefined)).toBe(true);
  });
  it("une carte « compte à choisir » va dans une rangée « Compte à choisir », seulement s'il y en a", () => {
    const sans = rendre([marque, personne]).rangees;
    expect(sans.some((r) => r.compteFamille === "a-choisir")).toBe(false);
    const avec = rendre([marque, personne], [...entrees, carte("c1", { compteFamille: "a-choisir" })]).rangees;
    expect(avec.filter((r) => r.compteFamille === "a-choisir").length).toBeGreaterThan(0);
  });
});

describe("GrilleSemaine par compte", () => {
  const { html } = rendre([marque, personne]);
  it("en-tête de sous-groupe : nom et « programmées/objectif cette semaine »", () => {
    expect(html).toMatch(/data-sous-groupe-compte="marque"/);
    expect(html).toMatch(/data-sous-groupe-compte="personne"/);
    expect(html).toContain("Axion IA");
    expect(html).toContain("Prénom Test");
    expect(html).toContain("3/7");
    expect(html).toContain("7/7");
    expect(html.indexOf('data-sous-groupe-compte="marque"')).toBeLessThan(html.indexOf('data-sous-groupe-compte="personne"'));
  });
  it("teinte douce par jetons et liseré, jamais de bleu", () => {
    expect(html).toContain("var(--compte-marque-doux)");
    expect(html).toContain("var(--compte-personne-doux)");
    expect(html).toContain("var(--compte-marque)");
    expect(html).not.toMatch(/blue|bleu/i);
  });
  it("le « + » d'un sous-groupe passe &compte=<id>", () => {
    expect(html).toContain("compte=a:li:12345");
    expect(html).toContain("compte=p:li:profil");
  });
  it("sans comptes : aucun sous-groupe dans le rendu", () => {
    expect(rendre(undefined).html).not.toContain("data-sous-groupe-compte");
  });
});
