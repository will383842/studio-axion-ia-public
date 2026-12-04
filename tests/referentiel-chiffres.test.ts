import { describe, expect, it } from "vitest";
import { REGLES_MOTS_INTERDITS, contientCaractereInterdit, normaliserPourControle } from "@/domaine/guides-pdf/guide-contenu";
import { REGLES_EXEMPTES_VALEUR_CHIFFRE } from "@/domaine/guides-pdf/guide-contenu-v2";
import { CHIFFRES_MAX, REFERENTIEL_CHIFFRES, hydraterChiffres, urlSourceAutorisee } from "@/domaine/guides-pdf/referentiel-chiffres";

const MOIS_MAX = 36;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Date du jour (UTC) au format AAAA-MM-JJ : le test échoue dès qu'une entrée dépasse 36 mois, pour forcer sa mise à jour. */
const aujourdHui = (): string => new Date().toISOString().slice(0, 10);

function moinsMois(jour: string, mois: number): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - mois);
  return d.toISOString().slice(0, 10);
}

const dateValide = (s: string): boolean => DATE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const reglesTexte = REGLES_MOTS_INTERDITS.map((r) => ({ id: r.id, re: new RegExp(r.motif, "u") }));
const reglesValeur = reglesTexte.filter((r) => !REGLES_EXEMPTES_VALEUR_CHIFFRE.includes(r.id));
const violations = (s: string, regles: typeof reglesTexte): string[] => regles.filter((r) => r.re.test(normaliserPourControle(s))).map((r) => r.id);

describe("S1b · référentiel des chiffres vérifiés", () => {
  const limite = moinsMois(aujourdHui(), MOIS_MAX);

  it("identifiants uniques et au format ref", () => {
    const ids = REFERENTIEL_CHIFFRES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
  });

  it.each(REFERENTIEL_CHIFFRES.map((e) => [e.id, e] as const))("%s : https, domaine autorisé", (_id, e) => {
    expect(e.url.startsWith("https://")).toBe(true);
    expect(e.url.length).toBeLessThanOrEqual(300);
    expect(urlSourceAutorisee(e.url)).toBe(true);
  });

  it.each(REFERENTIEL_CHIFFRES.map((e) => [e.id, e] as const))("%s : publiée il y a 36 mois au plus, vérifiée après publication", (_id, e) => {
    expect(dateValide(e.datePublication)).toBe(true);
    expect(dateValide(e.verifieLe)).toBe(true);
    expect(e.datePublication >= limite).toBe(true);
    expect(e.datePublication <= e.verifieLe).toBe(true);
    expect(e.verifieLe <= aujourdHui()).toBe(true);
  });

  it.each(REFERENTIEL_CHIFFRES.map((e) => [e.id, e] as const))("%s : textes conformes (bornes, mots interdits, % seulement dans la valeur)", (_id, e) => {
    expect(e.valeur.length).toBeGreaterThan(0);
    expect(e.valeur.length).toBeLessThanOrEqual(60);
    expect(e.libelle.length).toBeGreaterThan(0);
    expect(e.libelle.length).toBeLessThanOrEqual(200);
    expect(e.source.length).toBeGreaterThan(0);
    expect(e.source.length).toBeLessThanOrEqual(200);
    for (const s of [e.valeur, e.libelle, e.source]) expect(contientCaractereInterdit(s)).toBe(false);
    expect(violations(e.valeur, reglesValeur)).toEqual([]);
    expect(violations(e.libelle, reglesTexte)).toEqual([]);
    expect(violations(e.source, reglesTexte)).toEqual([]);
    expect(e.themes.length).toBeGreaterThan(0);
  });

  it("chaque entrée s'hydrate à l'identique", () => {
    for (const e of REFERENTIEL_CHIFFRES) {
      expect(hydraterChiffres([e.id])).toEqual({ ok: true, chiffres: [{ ref: e.id, valeur: e.valeur, libelle: e.libelle, source: e.source, url: e.url, datePublication: e.datePublication }] });
    }
    expect(CHIFFRES_MAX).toBe(4);
  });

  it("les gardes refusent une entrée fautive", () => {
    expect(urlSourceAutorisee("http://www.insee.fr/fr/statistiques/1")).toBe(false);
    expect(urlSourceAutorisee("https://exemple.com/insee.fr")).toBe(false);
    expect(moinsMois("2026-12-03", MOIS_MAX)).toBe("2023-12-03");
    expect(dateValide("2025-02-30")).toBe(false);
    expect(violations("Part des entreprises : 30 %", reglesTexte)).toContain("pourcentage");
    expect(violations("26 %", reglesValeur)).toEqual([]);
  });
});
