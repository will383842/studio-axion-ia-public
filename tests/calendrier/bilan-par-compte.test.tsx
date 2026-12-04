/** D5 (= ST-3 point 6) : le bilan affiche une ligne par compte LinkedIn et Facebook (« 3/7 », « 7/7 »), « il manque N » en --brique. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BilanParCompte } from "@/components/calendrier/BilanSemaine";
import { comptesPourSemaine, entreeCompteur } from "@/components/calendrier/rangees-calendrier";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const canaux = [
  { id: "a:li:12345", nom: "Axion IA", service: "linkedin", genre: "page" },
  { id: "p:li:profil", nom: "Prénom Test", service: "linkedin", genre: "profile" },
];
const carte = (cle: string, compteId: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour: "2026-11-11", reseau: "linkedin", type: "image", etat: "programme", heure: "09:00", titre: cle, compteId, ...o });
const lot = [
  ...[1, 2, 3].map((n) => carte(`m${n}`, "a:li:12345")),
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => carte(`p${n}`, "p:li:profil")),
];

describe("comptesPourSemaine", () => {
  const comptes = comptesPourSemaine(canaux, lot.map(entreeCompteur), { du: "2026-11-09", au: "2026-11-15" });
  it("3 publications sur la page Axion IA et 7 sur le profil : 3/7 et 7/7, marque d'abord", () => {
    expect(comptes.map((c) => [c.famille, c.programme, c.objectif])).toEqual([["marque", 3, 7], ["personne", 7, 7]]);
  });
  it("une idée ne compte pas", () => {
    const c = comptesPourSemaine(canaux, [...lot, carte("x", "a:li:12345", { etat: "idee" })].map(entreeCompteur), { du: "2026-11-09", au: "2026-11-15" });
    expect(c[0].programme).toBe(3);
  });
  it("hors de la semaine : non compté", () => {
    const c = comptesPourSemaine(canaux, [carte("z", "a:li:12345", { jour: "2026-11-20" })].map(entreeCompteur), { du: "2026-11-09", au: "2026-11-15" });
    expect(c[0].programme).toBe(0);
  });
});

describe("BilanParCompte", () => {
  const comptes = comptesPourSemaine(canaux, lot.map(entreeCompteur), { du: "2026-11-09", au: "2026-11-15" });
  const html = renderToStaticMarkup(<BilanParCompte comptes={comptes} />);
  it("une ligne par compte avec « 3/7 » et « 7/7 »", () => {
    expect(html).toContain("Axion IA");
    expect(html).toContain("3/7");
    expect(html).toContain("7/7");
  });
  it("un compte sous son objectif : « il manque 4 » en --brique, pas de rouge vif ; complet : rien", () => {
    expect(html).toContain("il manque 4");
    expect(html).toContain("var(--brique)");
    expect(html).not.toContain("il manque 0");
    expect(html).not.toMatch(/blue|bleu|#f00\b|red/i);
  });
  it("un seul compte : rien à montrer", () => {
    expect(renderToStaticMarkup(<BilanParCompte comptes={comptes.slice(0, 1)} />)).toBe("");
  });
});
