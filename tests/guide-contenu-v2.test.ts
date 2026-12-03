import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { empreinteGuide, jsonCanoniqueGuide, lireContenuGuide, controlerTexteGuide, type ContenuGuide } from "@/domaine/guides-pdf/guide-contenu";
import { BORNES_GUIDE_V2, empreinteGuideV2, jsonCanoniqueGuideV2, longueurTotaleV2, schemaContenuGuideV2, type ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import { DOMAINES_AUTORISES, REFERENTIEL_CHIFFRES, hydraterChiffres, urlSourceAutorisee, type EntreeReferentiel } from "@/domaine/guides-pdf/referentiel-chiffres";
import { controlerRelecture, controlerRelectureTout, corpsContenuGuide } from "@/domaine/guides-pdf/guide-fabrique";

const FIXTURE = JSON.parse(readFileSync("tests/fixtures/guide-v2-exemple.json", "utf8")) as { contenu: ContenuGuideV2; sha256: string };
const clone = (): ContenuGuideV2 => structuredClone(FIXTURE.contenu);

const V1: ContenuGuide = {
  titre: "Guide de l’essai",
  sections: [
    { titre: "Étape un", paragraphes: ["Premier paragraphe, à relire.", "Second « paragraphe »."], puces: ["Une puce", "Autre puce"] },
    { titre: "Étape deux", paragraphes: ["Texte seul."], puces: [] },
  ],
};
const EMPREINTE_V1 = "9c545807feb53583e1e672a2ad7efc0df971e9338955ddb9f8d4a5407c33b67c";

const ok = (c: unknown) => schemaContenuGuideV2.safeParse(c).success;

describe("S1 · compatibilité v1 : l'empreinte ne bouge pas", () => {
  it("empreinte et canonique v1 identiques à avant l'aiguillage", () => {
    expect(empreinteGuide(V1)).toBe(EMPREINTE_V1);
    expect(jsonCanoniqueGuide(V1)).toBe('{"titre":"Guide de l’essai","sections":[{"titre":"Étape un","paragraphes":["Premier paragraphe, à relire.","Second « paragraphe »."],"puces":["Une puce","Autre puce"]},{"titre":"Étape deux","paragraphes":["Texte seul."],"puces":[]}]}');
  });
  it("lireContenuGuide : v1 sans schema, v2 avec schema:2, le reste refusé", () => {
    const a = lireContenuGuide(V1);
    expect(a.ok && a.version).toBe(1);
    const b = lireContenuGuide(clone());
    expect(b.ok && b.version).toBe(2);
    expect(lireContenuGuide({ schema: 3 }).ok).toBe(false);
    expect(lireContenuGuide(null).ok).toBe(false);
    expect(lireContenuGuide({ ...V1, extra: 1 }).ok).toBe(false);
  });
});

describe("S1 · fixture v2 complète", () => {
  it("passe le schéma strict, 28000 caractères au moins, sha256 de la fixture exact", () => {
    const p = schemaContenuGuideV2.safeParse(FIXTURE.contenu);
    expect(p.success).toBe(true);
    expect(longueurTotaleV2(FIXTURE.contenu)).toBeGreaterThanOrEqual(28_000);
    expect(longueurTotaleV2(FIXTURE.contenu)).toBeLessThanOrEqual(60_000);
    expect(empreinteGuideV2(FIXTURE.contenu)).toBe(FIXTURE.sha256);
    expect(empreinteGuide(FIXTURE.contenu)).toBe(FIXTURE.sha256);
  });
  it("sans chiffre (hors édition), sans règle interdite (toutes familles), sans URL", () => {
    const { schema: _s, edition: _e, ...reste } = FIXTURE.contenu;
    const sansEdition = JSON.stringify(reste).replace(/"plan30":/, "");
    expect(sansEdition).not.toMatch(/[0-9]/);
    expect(controlerTexteGuide(FIXTURE.contenu)).toEqual({ ok: true });
    expect(sansEdition).not.toMatch(/https?:|www\./i);
  });
});

describe("S1 · JSON canonique v2", () => {
  it("clés dans l'ordre du schéma, stable et indépendant de l'ordre d'entrée", () => {
    const c = clone();
    const canon = jsonCanoniqueGuideV2(c);
    expect(Object.keys(JSON.parse(canon))).toEqual(["schema", "titre", "sousTitre", "edition", "promesse", "pourQui", "resume", "chiffres", "diagnostic", "chapitres", "exemplesMetiers", "modeles", "checklist", "erreurs", "plan30", "faq", "glossaire", "conclusion"]);
    expect(Object.keys(JSON.parse(canon).chapitres[0])).toEqual(["titre", "intro", "paragraphes", "etapes", "encadres", "aRetenir"]);
    expect(Object.keys(JSON.parse(canon).diagnostic)).toEqual(["consigne", "questions", "lecture"]);
    const melange = Object.fromEntries(Object.entries(c).reverse()) as unknown as ContenuGuideV2;
    expect(jsonCanoniqueGuideV2(melange)).toBe(canon);
    expect(jsonCanoniqueGuideV2(clone())).toBe(canon);
    expect(createHash("sha256").update(canon, "utf8").digest("hex")).toBe(empreinteGuideV2(c));
  });
  it("NFC : un texte décomposé et son équivalent composé ont la même empreinte", () => {
    const a = clone();
    const b = clone();
    a.conclusion = "Café.";
    b.conclusion = "Café.";
    expect(empreinteGuideV2(a)).toBe(empreinteGuideV2(b));
  });
  it("une modification change l'empreinte", () => {
    const c = clone();
    c.titre = c.titre + " bis";
    expect(empreinteGuideV2(c)).not.toBe(FIXTURE.sha256);
  });
});

describe("S1 · bornes v2 refusées", () => {
  it("rappel des bornes", () => {
    expect(BORNES_GUIDE_V2).toMatchObject({ titre: 90, sousTitre: 160, promesse: 600, pourQui: 400, puceCar: 220, paragrapheCar: 900, modeleCar: 1500, checklistCar: 160, conclusion: 900, totalMin: 28_000, totalMax: 60_000 });
  });
  it("titre, sous-titre, promesse, pour qui, conclusion", () => {
    for (const [k, max] of [["titre", 90], ["sousTitre", 160], ["promesse", 600], ["pourQui", 400], ["conclusion", 900]] as const) {
      const long = clone();
      (long as unknown as Record<string, unknown>)[k] = "a".repeat(max + 1);
      expect(ok(long), k).toBe(false);
    }
  });
  it("édition : quatre chiffres exactement ; schema : 2 seulement ; clé inconnue refusée", () => {
    expect(ok({ ...clone(), edition: "26" })).toBe(false);
    expect(ok({ ...clone(), edition: "2026a" })).toBe(false);
    expect(ok({ ...clone(), schema: 1 })).toBe(false);
    expect(ok({ ...clone(), extra: "x" })).toBe(false);
  });
  it("résumé 3 à 5 puces de 220", () => {
    const c = clone();
    c.resume = c.resume.slice(0, 2);
    expect(ok(c)).toBe(false);
    c.resume = [...FIXTURE.contenu.resume, "a", "b"];
    expect(ok(c)).toBe(false);
    const d = clone();
    d.resume[0] = "a".repeat(221);
    expect(ok(d)).toBe(false);
  });
  it("chapitres 4 à 7, paragraphes 2 à 8 de 900, étapes 0 à 7, encadrés 1 à 4, à retenir 2 à 4", () => {
    const c = clone();
    c.chapitres = c.chapitres.slice(0, 3);
    expect(ok(c)).toBe(false);
    const d = clone();
    d.chapitres = [...d.chapitres, structuredClone(d.chapitres[0])];
    expect(ok(d)).toBe(false);
    const e = clone();
    e.chapitres[0].paragraphes = [e.chapitres[0].paragraphes[0]];
    expect(ok(e)).toBe(false);
    const f = clone();
    f.chapitres[0].paragraphes[0] = "a".repeat(901);
    expect(ok(f)).toBe(false);
    const g = clone();
    g.chapitres[0].etapes = Array.from({ length: 8 }, () => ({ titre: "t", texte: "x" }));
    expect(ok(g)).toBe(false);
    const h = clone();
    h.chapitres[0].encadres = [];
    expect(ok(h)).toBe(false);
    const i = clone();
    i.chapitres[0].aRetenir = ["un"];
    expect(ok(i)).toBe(false);
    const j = clone();
    j.chapitres[0].encadres[0].type = "autre" as never;
    expect(ok(j)).toBe(false);
  });
  it("diagnostic : 6 à 10 questions, exactement 3 paliers", () => {
    const a = clone();
    a.diagnostic.questions = a.diagnostic.questions.slice(0, 5);
    expect(ok(a)).toBe(false);
    const b = clone();
    b.diagnostic.questions = Array.from({ length: 11 }, () => "Une question ?");
    expect(ok(b)).toBe(false);
    const c = clone();
    c.diagnostic.lecture = c.diagnostic.lecture.slice(0, 2);
    expect(ok(c)).toBe(false);
  });
  it("métiers 3 à 5, modèles 3 à 6 de 1500, checklist 8 à 15 de 160, erreurs 5 à 8, faq 5 à 8, glossaire 6 à 12", () => {
    const n = (k: keyof ContenuGuideV2, nb: number) => {
      const c = clone() as unknown as Record<string, unknown[]>;
      const base = c[k as string];
      c[k as string] = Array.from({ length: nb }, (_, i) => structuredClone(base[i % base.length]));
      return c;
    };
    const cas: [keyof ContenuGuideV2, number, number][] = [["exemplesMetiers", 3, 5], ["modeles", 3, 6], ["checklist", 8, 15], ["erreurs", 5, 8], ["faq", 5, 8], ["glossaire", 6, 12]];
    for (const [k, min, max] of cas) {
      expect(ok(n(k, min - 1)), `${k} -1`).toBe(false);
      expect(ok(n(k, max + 1)), `${k} +1`).toBe(false);
    }
    const m = clone();
    m.modeles[0].texte = "a".repeat(1501);
    expect(ok(m)).toBe(false);
    const l = clone();
    l.checklist[0] = "a".repeat(161);
    expect(ok(l)).toBe(false);
  });
  it("plan30 : exactement 4 semaines de 2 à 4 actions", () => {
    const a = clone();
    a.plan30 = a.plan30.slice(0, 3);
    expect(ok(a)).toBe(false);
    const b = clone();
    b.plan30 = [...b.plan30, structuredClone(b.plan30[0])];
    expect(ok(b)).toBe(false);
    const c = clone();
    c.plan30[0].actions = ["une seule"];
    expect(ok(c)).toBe(false);
    const d = clone();
    d.plan30[0].actions = ["a", "b", "c", "d", "e"];
    expect(ok(d)).toBe(false);
  });
  it("chiffres : 0 à 4", () => {
    const c = clone();
    const un = { ref: "r", valeur: "12", libelle: "l", source: "s", url: "https://www.insee.fr/x", datePublication: "2025-01-01" };
    c.chiffres = Array.from({ length: 5 }, () => un);
    expect(ok(c)).toBe(false);
    c.chiffres = Array.from({ length: 4 }, () => un);
    expect(ok(c)).toBe(true);
  });
  it("total : moins de 28000 refusé, plus de 60000 refusé", () => {
    const court = clone();
    court.chapitres = court.chapitres.slice(0, 4);
    court.chapitres[0].paragraphes = court.chapitres[0].paragraphes.slice(0, 2);
    court.glossaire = court.glossaire.slice(0, 6);
    court.faq = court.faq.slice(0, 5);
    court.exemplesMetiers = court.exemplesMetiers.slice(0, 3);
    expect(longueurTotaleV2(court)).toBeLessThan(28_000);
    expect(ok(court)).toBe(false);
    const long = clone();
    for (const ch of long.chapitres) ch.paragraphes = ch.paragraphes.concat(Array.from({ length: 8 - ch.paragraphes.length }, () => "a".repeat(900)));
    long.modeles = Array.from({ length: 6 }, () => ({ ...long.modeles[0], texte: "b".repeat(1500) }));
    expect(longueurTotaleV2(long)).toBeGreaterThan(60_000);
    expect(ok(long)).toBe(false);
  });
  it("caractères interdits et demi-caractères refusés", () => {
    const a = clone();
    a.conclusion = "Texte‮caché";
    expect(ok(a)).toBe(false);
    const b = clone();
    b.conclusion = "Texte\uD800";
    expect(ok(b)).toBe(false);
  });
});

describe("S1 · « % » : seulement dans chiffres[].valeur", () => {
  const chiffre = { ref: "ref-test", valeur: "42 %", libelle: "Part d'entreprises concernées", source: "Source test", url: "https://www.insee.fr/x", datePublication: "2025-06-01" };
  it("accepté dans chiffres[].valeur", () => {
    const c = clone();
    c.chiffres = [chiffre];
    expect(ok(c)).toBe(true);
    expect(controlerTexteGuide(c)).toEqual({ ok: true });
  });
  it("refusé dans un paragraphe, une puce, un libellé de chiffre", () => {
    const a = clone();
    a.chiffres = [chiffre];
    a.chapitres[1].paragraphes[0] = "Gagnez 30 % de temps.";
    expect(controlerTexteGuide(a)).toEqual({ ok: false, regle: "pourcentage" });
    const b = clone();
    b.chiffres = [{ ...chiffre, libelle: "Part de 42 %" }];
    expect(controlerTexteGuide(b)).toEqual({ ok: false, regle: "pourcentage" });
    const c = clone();
    c.resume[0] = "Un gain de dix pour cent.";
    expect(controlerTexteGuide(c)).toEqual({ ok: false, regle: "pour-cent" });
  });
  it("les autres règles s'appliquent aussi à la valeur d'un chiffre", () => {
    const c = clone();
    c.chiffres = [{ ...chiffre, valeur: "100 €" }];
    expect(controlerTexteGuide(c)).toEqual({ ok: false, regle: "euro" });
  });
  it("le refus ne contient aucun extrait du texte", () => {
    const c = clone();
    c.conclusion = "Je t'explique la suite.";
    const r = controlerTexteGuide(c);
    expect(r).toEqual({ ok: false, regle: "tutoiement" });
    expect(JSON.stringify(r)).not.toContain("suite");
  });
});

describe("S1 · référentiel de chiffres", () => {
  const entree: EntreeReferentiel = { id: "e1", valeur: "42 %", libelle: "Libellé", source: "Source", url: "https://www.insee.fr/a", datePublication: "2025-05-01", verifieLe: "2026-11-01", themes: ["devis"] };
  it("référentiel rempli (S1b) ; domaines autorisés", () => {
    expect(REFERENTIEL_CHIFFRES.length).toBeGreaterThan(0);
    for (const e of REFERENTIEL_CHIFFRES) expect(urlSourceAutorisee(e.url), e.id).toBe(true);
    expect([...DOMAINES_AUTORISES]).toEqual(["insee.fr", "bpifrance-lelab.fr", "francenum.gouv.fr", "ec.europa.eu", "cnil.fr", "economie.gouv.fr", "oecd.org"]);
  });
  it("urlSourceAutorisee : https et domaine (ou sous-domaine) autorisé seulement", () => {
    expect(urlSourceAutorisee("https://www.insee.fr/fr/statistiques/1")).toBe(true);
    expect(urlSourceAutorisee("https://insee.fr/x")).toBe(true);
    expect(urlSourceAutorisee("http://www.insee.fr/x")).toBe(false);
    expect(urlSourceAutorisee("https://insee.fr.exemple.com/x")).toBe(false);
    expect(urlSourceAutorisee("https://exemple-insee.fr/x")).toBe(false);
    expect(urlSourceAutorisee("https://user@insee.fr/x")).toBe(false);
    expect(urlSourceAutorisee("pas une url")).toBe(false);
  });
  it("hydraterChiffres : copie exacte du référentiel, refs inconnues ou en double refusées", () => {
    const r = hydraterChiffres(["e1"], [entree]);
    expect(r).toEqual({ ok: true, chiffres: [{ ref: "e1", valeur: "42 %", libelle: "Libellé", source: "Source", url: "https://www.insee.fr/a", datePublication: "2025-05-01" }] });
    expect(hydraterChiffres([], [entree])).toEqual({ ok: true, chiffres: [] });
    expect(hydraterChiffres(["zz"], [entree])).toEqual({ ok: false, raison: "ref_inconnue" });
    expect(hydraterChiffres(["e1", "e1"], [entree])).toEqual({ ok: false, raison: "ref_en_double" });
    expect(hydraterChiffres(["a", "b", "c", "d", "e"], [entree])).toEqual({ ok: false, raison: "trop_de_refs" });
    expect(hydraterChiffres(["e1"])).toEqual({ ok: false, raison: "ref_inconnue" });
  });
});

describe("S1 · fabrique : corps et relecture v1/v2", () => {
  it("corps v1 inchangé", () => {
    expect(corpsContenuGuide("gde-abc123def456", 2, V1)).toEqual({ code: "gde-abc123def456", version: 2, sha256Texte: EMPREINTE_V1, titre: V1.titre, sections: V1.sections });
  });
  it("corps v2 = {code, version, sha256Texte, schema:2, livre}", () => {
    const c = corpsContenuGuide("gde-abc123def456", 3, FIXTURE.contenu);
    expect(c).toEqual({ code: "gde-abc123def456", version: 3, sha256Texte: FIXTURE.sha256, schema: 2, livre: FIXTURE.contenu });
  });
  it("controlerRelectureTout : v1 et v2 acceptés, empreinte recalculée", () => {
    const a = controlerRelectureTout(V1);
    expect(a.ok && a.empreinte).toBe(EMPREINTE_V1);
    const b = controlerRelectureTout(FIXTURE.contenu);
    expect(b.ok && b.empreinte).toBe(FIXTURE.sha256);
  });
  it("controlerRelectureTout : forme invalide et mot interdit refusés, sans extrait", () => {
    expect(controlerRelectureTout({ schema: 2, titre: "x" })).toEqual({ ok: false, raison: "texte_invalide" });
    expect(controlerRelectureTout(null)).toEqual({ ok: false, raison: "texte_invalide" });
    const c = clone();
    c.conclusion = "Un gain de 30 % est possible.";
    expect(controlerRelectureTout(c)).toEqual({ ok: false, raison: "texte_refuse", regle: "pourcentage" });
  });
  it("controlerRelecture (écran actuel) : v1 comme avant, v2 refusé tant que l'écran n'est pas passé au livre", () => {
    const a = controlerRelecture(V1);
    expect(a.ok && a.empreinte).toBe(EMPREINTE_V1);
    expect(controlerRelecture(FIXTURE.contenu)).toEqual({ ok: false, raison: "texte_invalide" });
  });
});
