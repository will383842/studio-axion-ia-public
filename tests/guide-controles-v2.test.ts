import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { controlerGuideComplet } from "@/domaine/guides-pdf/controles-guide";
import { controlerGuideV2, estimerPagesV2, lireSeuilDiagnostic, SEUILS_CONTROLE_V2 } from "@/domaine/guides-pdf/controles-guide-v2";
import { BORNES_GUIDE_V2, longueurTotaleV2, type ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import type { EntreeReferentiel } from "@/domaine/guides-pdf/referentiel-chiffres";

const FIXTURE = JSON.parse(readFileSync("tests/fixtures/guide-v2-exemple.json", "utf8")) as { contenu: ContenuGuideV2 };
const clone = (): ContenuGuideV2 => structuredClone(FIXTURE.contenu);
const MAINTENANT = new Date("2026-12-03T10:00:00Z");

const ENTREE: EntreeReferentiel = {
  id: "essai-un",
  valeur: "42 %",
  libelle: "Part d'entreprises de l'exemple",
  source: "Source d'essai",
  url: "https://www.insee.fr/fr/statistiques/essai",
  datePublication: "2025-06-15",
  verifieLe: "2026-11-01",
  themes: ["essai"],
};
const REF = [ENTREE];
const chiffre = (e: EntreeReferentiel = ENTREE) => ({ ref: e.id, valeur: e.valeur, libelle: e.libelle, source: e.source, url: e.url, datePublication: e.datePublication });

const codes = (c: ContenuGuideV2, referentiel: readonly EntreeReferentiel[] = REF) => controlerGuideV2(c, { maintenant: MAINTENANT, referentiel }).defauts.map((d) => d.code);

/** Ramène un texte à `n` caractères exactement : coupe ou allonge le dernier mot (aucun espace, aucun chiffre ajouté). */
const caler = (t: string, n: number): string => (t.length >= n ? t.slice(0, n).trimEnd().padEnd(n, "e") : t + "e".repeat(n - t.length));
const textesChapitre = (ch: ContenuGuideV2["chapitres"][number]) => longueurTotaleV2({ ...clone(), chapitres: [ch] }) - longueurTotaleV2({ ...clone(), chapitres: [] });

/** Fixe la longueur cumulée de plusieurs textes à `cible` : rogne les premiers (5 caractères au moins chacun) ou allonge le premier. */
function cibler(textes: string[], cible: number): string[] {
  const out = [...textes];
  let exces = out.reduce((n, t) => n + t.length, 0) - cible;
  for (let i = 0; i < out.length && exces > 0; i++) {
    const coupe = Math.min(exces, out[i].length - 5);
    out[i] = out[i].slice(0, out[i].length - coupe);
    exces -= coupe;
  }
  if (exces < 0) out[0] = caler(out[0], out[0].length - exces);
  return out;
}

/** Mots tous distincts (aucune phrase répétée), sans chiffre. */
const phraseDe = (n: number, k: number): string => Array.from({ length: n }, (_, i) => `m${String.fromCharCode(97 + (k % 26))}${String.fromCharCode(97 + Math.floor(k / 26) % 26)}${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`).join(" ") + ".";

/** Remplace tous les textes de prose du guide par des phrases de `n` mots. */
function toutEnPhrasesDe(c: ContenuGuideV2, n: number): void {
  let k = 0;
  const p = () => phraseDe(n, k++);
  c.promesse = p();
  c.pourQui = p();
  c.diagnostic.consigne = p();
  for (const ch of c.chapitres) {
    ch.intro = p();
    ch.paragraphes = ch.paragraphes.map(p);
    ch.etapes.forEach((e) => (e.texte = p()));
    ch.encadres.forEach((e) => (e.texte = p()));
  }
  for (const e of c.exemplesMetiers) [e.situation, e.demarche, e.effetObserve] = [p(), p(), p()];
  c.erreurs.forEach((e) => (e.correction = p()));
  c.faq.forEach((f) => (f.reponse = p()));
  c.conclusion = p();
}

/** Fixe la longueur totale (en jouant sur la conclusion). */
function avecTotal(c: ContenuGuideV2, total: number): ContenuGuideV2 {
  let exces = longueurTotaleV2(c) - total;
  for (const ch of c.chapitres) {
    for (let i = 0; i < ch.paragraphes.length && exces > 0; i++) {
      const coupe = Math.min(exces, ch.paragraphes[i].length - 50);
      ch.paragraphes[i] = ch.paragraphes[i].slice(0, ch.paragraphes[i].length - coupe);
      exces -= coupe;
    }
  }
  if (exces < 0) c.conclusion = caler(c.conclusion, c.conclusion.length - exces);
  expect(longueurTotaleV2(c)).toBe(total);
  return c;
}

/** Un contrôle « à N » : passe au seuil, refusé à un de moins. */
function seuil(code: string, aSeuil: (c: ContenuGuideV2) => void, dessous: (c: ContenuGuideV2) => void) {
  const a = clone();
  aSeuil(a);
  expect(codes(a), `au seuil, « ${code} » ne doit pas être signalé`).not.toContain(code);
  const b = clone();
  dessous(b);
  expect(codes(b), `sous le seuil, « ${code} » doit être signalé`).toContain(code);
}

describe("S2 · la fixture v2 passe tous les contrôles", () => {
  it("controlerGuideV2 : aucun défaut", () => {
    expect(controlerGuideV2(FIXTURE.contenu, { maintenant: MAINTENANT }).defauts).toEqual([]);
  });
  it("controlerGuideComplet (aiguillage) : v2 acceptée", () => {
    const r = controlerGuideComplet(FIXTURE.contenu, { maintenant: MAINTENANT });
    expect(r.defauts).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it("estimerPagesV2 = 5 + total ÷ 2300, entre 12 et 20 pour la fixture", () => {
    expect(estimerPagesV2(23_000)).toBe(15);
    const p = estimerPagesV2(longueurTotaleV2(FIXTURE.contenu));
    expect(p).toBeGreaterThanOrEqual(12);
    expect(p).toBeLessThanOrEqual(20);
  });
});

describe("S2 · aiguillage : le v1 reste inchangé", () => {
  const V1 = { titre: "Guide d'essai", sections: [1, 2, 3].map((n) => ({ titre: `Partie ${n}`, paragraphes: ["Un texte simple et utile."], puces: [] })) };
  it("v1 correct : ok, sans défaut", () => {
    expect(controlerGuideComplet(V1)).toEqual({ ok: true, defauts: [] });
  });
  it("v1 : mêmes défauts qu'avant (section manquante, % interdit)", () => {
    const court = controlerGuideComplet({ titre: "Essai", sections: [{ titre: "Seule", paragraphes: ["Texte."], puces: [] }] });
    expect(court.defauts.map((d) => d.code)).toEqual(["sections-insuffisantes"]);
    const pct = controlerGuideComplet({ ...V1, sections: [{ titre: "A", paragraphes: ["Gagnez 30 % de temps."], puces: [] }, ...V1.sections.slice(1)] });
    expect(pct.defauts.map((d) => d.code)).toContain("mot-interdit-guide");
  });
  it("v2 par l'aiguillage : un défaut de livre est remonté", () => {
    const c = clone();
    c.faq = c.faq.slice(0, 4);
    expect(controlerGuideComplet(c, { maintenant: MAINTENANT }).defauts.map((d) => d.code)).toContain("faq-nombre");
  });
  it("v2 par l'aiguillage : un mot interdit est remonté une seule fois", () => {
    const c = clone();
    c.chapitres[0].paragraphes[0] += " Une promesse garantie.";
    const d = controlerGuideComplet(c, { maintenant: MAINTENANT }).defauts.filter((x) => x.code === "mot-interdit-guide");
    expect(d).toHaveLength(1);
  });
});

describe("S2 · seuils de densité (au seuil : passe ; un de moins : refusé)", () => {
  it("longueur totale ≥ 28000", () => {
    seuil("longueur-trop-courte", (c) => avecTotal(c, BORNES_GUIDE_V2.totalMin), (c) => avecTotal(c, BORNES_GUIDE_V2.totalMin - 1));
  });
  it("longueur totale ≤ 60000 (bornée aussi par les pages)", () => {
    const c = avecTotal(clone(), 60_001);
    expect(codes(c)).toContain("longueur-trop-longue");
  });
  it("pages estimées ≤ 20 : total 34500 passe, 34501 refusé", () => {
    const max = (SEUILS_CONTROLE_V2.pagesMax - SEUILS_CONTROLE_V2.pagesFixes) * SEUILS_CONTROLE_V2.carParPage;
    seuil("pages-hors-bornes", (c) => avecTotal(c, max), (c) => avecTotal(c, max + 1));
  });
  it("chapitres : 4 à 7", () => {
    seuil("chapitres-nombre", (c) => (c.chapitres = c.chapitres.slice(0, 4)), (c) => (c.chapitres = c.chapitres.slice(0, 3)));
    const c = clone();
    c.chapitres.push(structuredClone(c.chapitres[0]));
    expect(codes(c)).toContain("chapitres-nombre");
  });
  it("paragraphes par chapitre : 2 à 8", () => {
    seuil("paragraphes-nombre", (c) => (c.chapitres[1].paragraphes = c.chapitres[1].paragraphes.slice(0, 2)), (c) => (c.chapitres[1].paragraphes = c.chapitres[1].paragraphes.slice(0, 1)));
    const c = clone();
    c.chapitres[0].paragraphes = Array.from({ length: 9 }, () => "Relisez ce point.");
    expect(codes(c)).toContain("paragraphes-nombre");
  });
  it("chapitre ≥ 1500 caractères", () => {
    const calerChapitre = (n: number) => (c: ContenuGuideV2) => {
      const ch = c.chapitres[6];
      const autres = textesChapitre(ch) - ch.paragraphes.reduce((a, t) => a + t.length, 0);
      ch.paragraphes = cibler(ch.paragraphes, n - autres);
      expect(textesChapitre(ch)).toBe(n);
    };
    seuil("chapitre-trop-court", calerChapitre(SEUILS_CONTROLE_V2.chapitreCarMin), calerChapitre(SEUILS_CONTROLE_V2.chapitreCarMin - 1));
  });
  it("encadrés par chapitre : 1 à 4", () => {
    seuil("encadres-nombre", (c) => (c.chapitres[2].encadres = c.chapitres[2].encadres.slice(0, 1)), (c) => (c.chapitres[2].encadres = []));
    const c = clone();
    c.chapitres[0].encadres = Array.from({ length: 5 }, () => structuredClone(clone().chapitres[0].encadres[0]));
    expect(codes(c)).toContain("encadres-nombre");
  });
  it("à retenir par chapitre : 2 à 4", () => {
    seuil("a-retenir-nombre", (c) => (c.chapitres[0].aRetenir = c.chapitres[0].aRetenir.slice(0, 2)), (c) => (c.chapitres[0].aRetenir = c.chapitres[0].aRetenir.slice(0, 1)));
  });
  it("FAQ : 5 à 8 questions, réponses ≥ 200 caractères", () => {
    seuil("faq-nombre", (c) => (c.faq = c.faq.slice(0, 5)), (c) => (c.faq = c.faq.slice(0, 4)));
    const c = clone();
    c.faq.push(structuredClone(c.faq[0]), structuredClone(c.faq[1]), structuredClone(c.faq[2]));
    expect(codes(c)).toContain("faq-nombre");
    const rep = (n: number) => (c: ContenuGuideV2) => {
      c.faq[3].reponse = caler(c.faq[3].reponse, n);
    };
    seuil("faq-reponse-courte", rep(SEUILS_CONTROLE_V2.faqReponseCarMin), rep(SEUILS_CONTROLE_V2.faqReponseCarMin - 1));
  });
  it("glossaire : 6 à 12 termes", () => {
    seuil("glossaire-nombre", (c) => (c.glossaire = c.glossaire.slice(0, 6)), (c) => (c.glossaire = c.glossaire.slice(0, 5)));
    const c = clone();
    c.glossaire = Array.from({ length: 13 }, () => structuredClone(clone().glossaire[0]));
    expect(codes(c)).toContain("glossaire-nombre");
  });
  it("check-list : 8 à 15 éléments", () => {
    seuil("checklist-nombre", (c) => (c.checklist = c.checklist.slice(0, 8)), (c) => (c.checklist = c.checklist.slice(0, 7)));
    const c = clone();
    c.checklist = Array.from({ length: 16 }, () => "Relisez ce point.");
    expect(codes(c)).toContain("checklist-nombre");
  });
  it("plan de trente jours : exactement 4 semaines de 2 à 4 actions", () => {
    seuil("plan30-semaines", () => undefined, (c) => (c.plan30 = c.plan30.slice(0, 3)));
    const c = clone();
    c.plan30.push(structuredClone(c.plan30[0]));
    expect(codes(c)).toContain("plan30-semaines");
    seuil("plan30-actions", (c) => (c.plan30[0].actions = c.plan30[0].actions.slice(0, 2)), (c) => (c.plan30[0].actions = c.plan30[0].actions.slice(0, 1)));
  });
  it("erreurs : 5 à 8, correction ≥ 80 caractères", () => {
    seuil("erreurs-nombre", (c) => (c.erreurs = c.erreurs.slice(0, 5)), (c) => (c.erreurs = c.erreurs.slice(0, 4)));
    const corr = (n: number) => (c: ContenuGuideV2) => {
      c.erreurs[0].correction = caler(c.erreurs[0].correction, n);
    };
    seuil("erreur-correction-courte", corr(SEUILS_CONTROLE_V2.erreurCorrectionCarMin), corr(SEUILS_CONTROLE_V2.erreurCorrectionCarMin - 1));
  });
  it("exemples de métiers : 3 métiers distincts, chacun ≥ 400 caractères", () => {
    seuil("metiers-pas-distincts", (c) => (c.exemplesMetiers = c.exemplesMetiers.slice(0, 3)), (c) => {
      c.exemplesMetiers = c.exemplesMetiers.slice(0, 3);
      c.exemplesMetiers[2].metier = c.exemplesMetiers[0].metier.toUpperCase();
    });
    seuil("exemples-nombre", () => undefined, (c) => (c.exemplesMetiers = c.exemplesMetiers.slice(0, 2)));
    const ex = (n: number) => (c: ContenuGuideV2) => {
      const e = c.exemplesMetiers[0];
      [e.situation, e.demarche, e.effetObserve] = cibler([e.situation, e.demarche, e.effetObserve], n) as [string, string, string];
    };
    seuil("exemple-trop-court", ex(SEUILS_CONTROLE_V2.exempleCarMin), ex(SEUILS_CONTROLE_V2.exempleCarMin - 1));
  });
  it("modèles : 3 de 250 caractères ou plus, dont 1 prompt", () => {
    const mod = (n: number) => (c: ContenuGuideV2) => {
      c.modeles = c.modeles.slice(0, 3);
      c.modeles[0].texte = caler(c.modeles[0].texte, n);
      c.modeles[1].texte = caler(c.modeles[1].texte, 250);
      c.modeles[2].texte = caler(c.modeles[2].texte, 250);
    };
    seuil("modeles-trop-courts", mod(SEUILS_CONTROLE_V2.modelesCarMin), mod(SEUILS_CONTROLE_V2.modelesCarMin - 1));
    seuil("modeles-nombre", () => undefined, (c) => (c.modeles = c.modeles.slice(0, 2)));
    seuil("modele-prompt-absent", () => undefined, (c) => c.modeles.forEach((m) => (m.type = "trame")));
  });
  it("diagnostic : 6 à 10 questions", () => {
    seuil("diagnostic-questions-nombre", (c) => (c.diagnostic.questions = c.diagnostic.questions.slice(0, 6)), (c) => (c.diagnostic.questions = c.diagnostic.questions.slice(0, 5)));
  });
});

describe("S2 · cohérence du diagnostic : tranches de lecture sans chevauchement", () => {
  it("lecture des seuils en toutes lettres", () => {
    expect(lireSeuilDiagnostic("Moins de trois réponses oui")).toEqual({ min: 0, max: 2 });
    expect(lireSeuilDiagnostic("Entre trois et cinq réponses oui")).toEqual({ min: 3, max: 5 });
    expect(lireSeuilDiagnostic("Plus de cinq réponses oui")).toEqual({ min: 6, max: Infinity });
    expect(lireSeuilDiagnostic("De six à huit")).toEqual({ min: 6, max: 8 });
    expect(lireSeuilDiagnostic("Au moins sept réponses")).toEqual({ min: 7, max: Infinity });
    expect(lireSeuilDiagnostic("Le reste")).toBeNull();
  });
  it("tranches qui se touchent sans se recouvrir : passe", () => {
    const c = clone();
    c.diagnostic.lecture[0].seuil = "Moins de trois réponses oui";
    c.diagnostic.lecture[1].seuil = "Entre trois et cinq réponses oui";
    c.diagnostic.lecture[2].seuil = "Plus de cinq réponses oui";
    expect(codes(c)).toEqual([]);
  });
  it("une valeur commune à deux tranches (cinq) : refusé", () => {
    const c = clone();
    c.diagnostic.lecture[2].seuil = "Cinq réponses oui ou plus";
    expect(codes(c)).toContain("diagnostic-chevauchement");
  });
  it("tranche contenue dans une autre : refusé", () => {
    const c = clone();
    c.diagnostic.lecture[1].seuil = "Entre deux et quatre réponses oui";
    expect(codes(c)).toContain("diagnostic-chevauchement");
  });
  it("seuil illisible ou nombre de paliers faux : refusé", () => {
    const c = clone();
    c.diagnostic.lecture[1].seuil = "Dans la moyenne";
    expect(codes(c)).toContain("diagnostic-seuil-illisible");
    seuil("diagnostic-paliers", () => undefined, (c2) => (c2.diagnostic.lecture = c2.diagnostic.lecture.slice(0, 2)));
  });
});

describe("S2 · lisibilité", () => {
  it("aucune phrase de plus de 45 mots : 45 passe, 46 refusé", () => {
    const phrase = (n: number) => Array.from({ length: n }, () => "mot").join(" ") + ".";
    const poser = (n: number) => (c: ContenuGuideV2) => {
      c.conclusion = phrase(n);
    };
    seuil("phrase-trop-longue", (c) => {
      poser(45)(c);
      avecTotal(c, 30_000);
    }, (c) => {
      poser(46)(c);
      avecTotal(c, 30_000);
    });
  });
  it("moyenne de 25 mots par phrase au plus : 25 passe, 30 refusé", () => {
    seuil("phrases-trop-longues-en-moyenne", (c) => toutEnPhrasesDe(c, SEUILS_CONTROLE_V2.motsParPhraseMoyenneMax), (c) => toutEnPhrasesDe(c, 30));
    const c = clone();
    toutEnPhrasesDe(c, 30);
    expect(codes(c)).not.toContain("phrase-trop-longue");
  });
  it("phrase de 12 mots répétée : refusé ; de 11 mots répétée : permis", () => {
    const phrase = (n: number) => Array.from({ length: n }, (_, i) => `mot${"abcdefghijklmnop"[i]}`).join(" ") + ".";
    const doubler = (n: number) => (c: ContenuGuideV2) => {
      c.chapitres[0].paragraphes[0] += ` ${phrase(n)}`;
      c.chapitres[1].paragraphes[0] += ` ${phrase(n)}`;
    };
    seuil("phrase-repetee", doubler(11), doubler(12));
  });
});

describe("S2 · cohérence : glossaire et interdits nouveaux", () => {
  it("un terme du glossaire absent du corps : refusé", () => {
    const c = clone();
    c.glossaire[0].terme = "zygomatique";
    expect(codes(c)).toContain("glossaire-terme-absent");
  });
  it("le terme présent seulement dans le glossaire ne compte pas", () => {
    const c = clone();
    c.glossaire[0] = { terme: "zygomatique", definition: "Une définition courte du terme zygomatique." };
    expect(codes(c)).toContain("glossaire-terme-absent");
  });
  it("URL dans le texte libre : refusé (https, http, www)", () => {
    for (const u of ["https://exemple.org/page", "http://exemple.org", "www.exemple.org"]) {
      const c = clone();
      c.chapitres[0].paragraphes[0] += ` Voyez ${u} pour la suite.`;
      expect(codes(c), u).toContain("url-dans-le-texte");
    }
  });
  it("le guide qui se dit rédigé par une IA : refusé", () => {
    for (const m of ["Ce guide a été généré avec soin.", "Le présent document rédigé par un outil.", "Ce texte écrit à la machine."]) {
      const c = clone();
      c.conclusion += ` ${m}`;
      expect(codes(c), m).toContain("ia-autrice");
    }
    const c = clone();
    c.conclusion += " Ce guide vous accompagne pas à pas.";
    expect(codes(c)).not.toContain("ia-autrice");
  });
});

describe("S2 · chiffres : « % » ou chiffre interdits hors chiffres[]", () => {
  it("« % » accepté dans chiffres[].valeur, refusé dans un paragraphe", () => {
    const a = clone();
    a.chiffres = [chiffre()];
    expect(codes(a)).toEqual([]);
    const b = clone();
    b.chiffres = [chiffre()];
    b.chapitres[0].paragraphes[0] += " Cela concerne 42 % des cas.";
    expect(codes(b)).toEqual(expect.arrayContaining(["pourcentage-hors-chiffres", "chiffre-hors-chiffres"]));
  });
  it("un chiffre isolé dans un paragraphe, une FAQ ou un modèle : refusé", () => {
    for (const poser of [(c: ContenuGuideV2) => (c.chapitres[2].paragraphes[1] += " Comptez 3 relances."), (c: ContenuGuideV2) => (c.faq[0].reponse += " En 2 jours."), (c: ContenuGuideV2) => (c.modeles[0].texte += " Version 2.")]) {
      const c = clone();
      poser(c);
      expect(codes(c)).toContain("chiffre-hors-chiffres");
    }
  });
  it("« % » dans le libellé d'un chiffre : refusé ; chiffre dans la source : permis", () => {
    const e = { ...ENTREE, libelle: "Part de 42 % des entreprises" };
    const a = clone();
    a.chiffres = [chiffre(e)];
    expect(codes(a, [e])).toContain("pourcentage-hors-chiffres");
    const f = { ...ENTREE, source: "Étude de l'Insee, 2025" };
    const b = clone();
    b.chiffres = [chiffre(f)];
    expect(codes(b, [f])).toEqual([]);
  });
});

describe("S2 · chaque chiffre est relié au référentiel", () => {
  it("égal à l'entrée : passe", () => {
    const c = clone();
    c.chiffres = [chiffre()];
    expect(codes(c)).toEqual([]);
  });
  it("référence inconnue ou référentiel vide : refusé", () => {
    const c = clone();
    c.chiffres = [chiffre()];
    expect(codes(c, [])).toContain("chiffre-ref-inconnue");
    c.chiffres[0].ref = "autre";
    expect(codes(c)).toContain("chiffre-ref-inconnue");
  });
  it("chaque champ doit être strictement égal à l'entrée", () => {
    for (const champ of ["valeur", "libelle", "source", "url", "datePublication"] as const) {
      const c = clone();
      c.chiffres = [{ ...chiffre(), [champ]: champ === "url" ? "https://www.insee.fr/fr/autre" : champ === "datePublication" ? "2025-06-16" : `${ENTREE[champ]}.` }];
      expect(codes(c), champ).toContain("chiffre-different-referentiel");
    }
  });
  it("référence en double : refusé", () => {
    const c = clone();
    c.chiffres = [chiffre(), chiffre()];
    expect(codes(c)).toContain("chiffre-ref-en-double");
  });
  it("au plus 4 chiffres", () => {
    const refs = Array.from({ length: 5 }, (_, i) => ({ ...ENTREE, id: `essai-${"abcde"[i]}` }));
    const c = clone();
    c.chiffres = refs.slice(0, 4).map((e) => chiffre(e));
    expect(codes(c, refs)).toEqual([]);
    c.chiffres = refs.map((e) => chiffre(e));
    expect(codes(c, refs)).toContain("chiffres-nombre");
  });
  it("date de publication : 36 mois au plus (horloge injectée)", () => {
    const avecDate = (d: string) => {
      const e = { ...ENTREE, datePublication: d };
      const c = clone();
      c.chiffres = [chiffre(e)];
      return codes(c, [e]);
    };
    expect(avecDate("2023-12-03")).toEqual([]);
    expect(avecDate("2023-12-02")).toContain("chiffre-trop-ancien");
    expect(avecDate("2026-12-04")).toContain("chiffre-date-invalide");
    expect(avecDate("2025-02-30")).toContain("chiffre-date-invalide");
    expect(avecDate("hier")).toContain("chiffre-date-invalide");
    const e = { ...ENTREE, datePublication: "2023-12-03" };
    const c = clone();
    c.chiffres = [chiffre(e)];
    expect(controlerGuideV2(c, { maintenant: new Date("2026-12-04T00:00:00Z"), referentiel: [e] }).defauts.map((d) => d.code)).toContain("chiffre-trop-ancien");
  });
  it("URL : https sur un domaine autorisé", () => {
    const test = (url: string) => {
      const e = { ...ENTREE, url };
      const c = clone();
      c.chiffres = [chiffre(e)];
      return codes(c, [e]);
    };
    expect(test("https://www.insee.fr/fr/statistiques/essai")).toEqual([]);
    expect(test("https://cnil.fr/essai")).toEqual([]);
    expect(test("http://www.insee.fr/essai")).toContain("chiffre-url-refusee");
    expect(test("https://insee.fr.exemple.org/essai")).toContain("chiffre-url-refusee");
    expect(test("https://exemple.org/essai")).toContain("chiffre-url-refusee");
  });
});

describe("S2 · le résultat ne contient jamais d'extrait du texte", () => {
  it("messages sans texte du guide", () => {
    const c = clone();
    c.chapitres[0].paragraphes[0] += " Secret-à-ne-pas-citer 3.";
    const r = controlerGuideV2(c, { maintenant: MAINTENANT });
    expect(JSON.stringify(r)).not.toContain("Secret");
  });
});
