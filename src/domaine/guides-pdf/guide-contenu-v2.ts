/**
 * GUIDES PDF (livre, S1) · contenu v2 d'un guide : schéma strict, bornes, JSON canonique, empreinte. Module PUR (zod et
 * node:crypto seulement) ; INERTE : rien ne l'appelle tant que la rédaction v2 est éteinte.
 *
 * Le site recalcule la MÊME empreinte (JSON canonique NFC/UTF-8, clés dans l'ordre ci-dessous). Les contrôles de mots
 * interdits sont ceux de `guide-contenu.ts` ; seule `chiffres[].valeur` est exemptée des règles « % » (voir plus bas).
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { contientCaractereInterdit } from "./guide-contenu";

export const BORNES_GUIDE_V2 = {
  titre: 90,
  sousTitre: 160,
  promesse: 600,
  pourQui: 400,
  resumeMin: 3,
  resumeMax: 5,
  puceCar: 220,
  chiffresMax: 4,
  questionsMin: 6,
  questionsMax: 10,
  paliers: 3,
  chapitresMin: 4,
  chapitresMax: 7,
  paragraphesMin: 2,
  paragraphesMax: 8,
  paragrapheCar: 900,
  etapesMax: 7,
  encadresMin: 1,
  encadresMax: 4,
  aRetenirMin: 2,
  aRetenirMax: 4,
  metiersMin: 3,
  metiersMax: 5,
  modelesMin: 3,
  modelesMax: 6,
  modeleCar: 1500,
  checklistMin: 8,
  checklistMax: 15,
  checklistCar: 160,
  erreursMin: 5,
  erreursMax: 8,
  semaines: 4,
  actionsMin: 2,
  actionsMax: 4,
  faqMin: 5,
  faqMax: 8,
  glossaireMin: 6,
  glossaireMax: 12,
  conclusion: 900,
  totalMin: 28_000,
  totalMax: 60_000,
} as const;

const B = BORNES_GUIDE_V2;

const texte = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((s) => !contientCaractereInterdit(s), "caractère interdit")
    .refine((s) => s.isWellFormed(), "demi-caractère Unicode isolé");

/**
 * Texte d'un modèle (prompt, courriel, trame) : SEUL champ qui accepte le saut de ligne. Avant validation, `\r\n` et `\r`
 * deviennent `\n`, les tabulations des espaces, et plus de deux `\n` consécutifs sont ramenés à deux. Tous les autres
 * interdits (contrôles, invisibles, bidirectionnels…) restent refusés, `\n` excepté.
 */
export function normaliserTexteModele(s: string): string {
  return s.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/\n{3,}/g, "\n\n");
}

const texteModele = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? normaliserTexteModele(v) : v),
    z
      .string()
      .min(1)
      .max(max)
      .refine((s) => s.trim().length > 0, "texte vide")
      .refine((s) => !contientCaractereInterdit(s.replace(/\n/g, "")), "caractère interdit")
      .refine((s) => s.isWellFormed(), "demi-caractère Unicode isolé"),
  );

const liste = <T extends z.ZodTypeAny>(el: T, min: number, max: number) => z.array(el).min(min).max(max);

export const TYPES_ENCADRE = ["exemple", "attention", "astuce", "modele"] as const;
export const TYPES_MODELE = ["prompt", "courriel", "trame"] as const;

const schemaChiffre = z
  .object({
    ref: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    valeur: texte(60),
    libelle: texte(200),
    source: texte(200),
    url: z.string().max(300).regex(/^https:\/\/[^\s]+$/),
    datePublication: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

const schemaEtape = z.object({ titre: texte(120), texte: texte(600) }).strict();
const schemaEncadre = z.object({ type: z.enum(TYPES_ENCADRE), titre: texte(120), texte: texte(B.paragrapheCar) }).strict();

const schemaChapitre = z
  .object({
    titre: texte(B.titre),
    intro: texte(500),
    paragraphes: liste(texte(B.paragrapheCar), B.paragraphesMin, B.paragraphesMax),
    etapes: liste(schemaEtape, 0, B.etapesMax),
    encadres: liste(schemaEncadre, B.encadresMin, B.encadresMax),
    aRetenir: liste(texte(B.puceCar), B.aRetenirMin, B.aRetenirMax),
  })
  .strict();

const schemaDiagnostic = z
  .object({
    consigne: texte(400),
    questions: liste(texte(200), B.questionsMin, B.questionsMax),
    lecture: liste(z.object({ seuil: texte(100), texte: texte(400) }).strict(), B.paliers, B.paliers),
  })
  .strict();

const schemaBaseV2 = z
  .object({
    schema: z.literal(2),
    titre: texte(B.titre),
    sousTitre: texte(B.sousTitre),
    edition: z.string().regex(/^\d{4}$/),
    promesse: texte(B.promesse),
    pourQui: texte(B.pourQui),
    resume: liste(texte(B.puceCar), B.resumeMin, B.resumeMax),
    chiffres: liste(schemaChiffre, 0, B.chiffresMax),
    diagnostic: schemaDiagnostic,
    chapitres: liste(schemaChapitre, B.chapitresMin, B.chapitresMax),
    exemplesMetiers: liste(
      z.object({ metier: texte(80), situation: texte(B.paragrapheCar), demarche: texte(B.paragrapheCar), effetObserve: texte(B.paragrapheCar) }).strict(),
      B.metiersMin,
      B.metiersMax,
    ),
    modeles: liste(z.object({ titre: texte(120), usage: texte(300), texte: texteModele(B.modeleCar), type: z.enum(TYPES_MODELE) }).strict(), B.modelesMin, B.modelesMax),
    checklist: liste(texte(B.checklistCar), B.checklistMin, B.checklistMax),
    erreurs: liste(z.object({ erreur: texte(160), correction: texte(600) }).strict(), B.erreursMin, B.erreursMax),
    plan30: liste(z.object({ objectif: texte(120), actions: liste(texte(200), B.actionsMin, B.actionsMax) }).strict(), B.semaines, B.semaines),
    faq: liste(z.object({ question: texte(200), reponse: texte(B.paragrapheCar) }).strict(), B.faqMin, B.faqMax),
    glossaire: liste(z.object({ terme: texte(60), definition: texte(300) }).strict(), B.glossaireMin, B.glossaireMax),
    conclusion: texte(B.conclusion),
  })
  .strict();

export type ChiffreGuide = z.infer<typeof schemaChiffre>;
export type ContenuGuideV2 = z.infer<typeof schemaBaseV2>;

export const schemaContenuGuideV2 = schemaBaseV2
  .refine((c) => longueurTotaleV2(c) >= B.totalMin, "texte trop court")
  .refine((c) => longueurTotaleV2(c) <= B.totalMax, "texte trop long");

/** Tous les textes du guide dans l'ordre canonique, sans les champs techniques (ref, url, date, type, édition, schéma). */
function textesRedigesV2(c: ContenuGuideV2): string[] {
  return [
    c.titre,
    c.sousTitre,
    c.promesse,
    c.pourQui,
    ...c.resume,
    ...c.chiffres.flatMap((x) => [x.valeur, x.libelle, x.source]),
    c.diagnostic.consigne,
    ...c.diagnostic.questions,
    ...c.diagnostic.lecture.flatMap((l) => [l.seuil, l.texte]),
    ...c.chapitres.flatMap((ch) => [
      ch.titre,
      ch.intro,
      ...ch.paragraphes,
      ...ch.etapes.flatMap((e) => [e.titre, e.texte]),
      ...ch.encadres.flatMap((e) => [e.titre, e.texte]),
      ...ch.aRetenir,
    ]),
    ...c.exemplesMetiers.flatMap((e) => [e.metier, e.situation, e.demarche, e.effetObserve]),
    ...c.modeles.flatMap((m) => [m.titre, m.usage, m.texte]),
    ...c.checklist,
    ...c.erreurs.flatMap((e) => [e.erreur, e.correction]),
    ...c.plan30.flatMap((s) => [s.objectif, ...s.actions]),
    ...c.faq.flatMap((f) => [f.question, f.reponse]),
    ...c.glossaire.flatMap((g) => [g.terme, g.definition]),
    c.conclusion,
  ];
}

/** Longueur totale du texte rédigé, en caractères (les chiffres du référentiel comptent comme du texte). */
export function longueurTotaleV2(c: ContenuGuideV2): number {
  return textesRedigesV2(c).reduce((n, t) => n + t.length, 0);
}

/** Règles de `REGLES_MOTS_INTERDITS` qui ne s'appliquent PAS à `chiffres[].valeur` (le seul endroit où « % » est permis). */
export const REGLES_EXEMPTES_VALEUR_CHIFFRE: readonly string[] = ["pourcentage", "pour-cent"];

/** Textes soumis au contrôle des mots interdits : `general` (toutes les règles) et `valeursChiffres` (règles « % » exemptées). */
export function textesControlesV2(c: ContenuGuideV2): { general: string[]; valeursChiffres: string[] } {
  const sansValeurs = textesRedigesV2({ ...c, chiffres: [] });
  const chiffres = c.chiffres.flatMap((x) => [x.libelle, x.source]);
  return { general: [...sansValeurs, ...chiffres], valeursChiffres: c.chiffres.map((x) => x.valeur) };
}

/** JSON canonique v2 : NFC, UTF-8, compact, clés dans l'ordre de la spécification (jamais celui de l'entrée). */
export function jsonCanoniqueGuideV2(c: ContenuGuideV2): string {
  const n = (s: string) => s.normalize("NFC");
  const l = (a: readonly string[]) => a.map(n);
  return JSON.stringify({
    schema: 2,
    titre: n(c.titre),
    sousTitre: n(c.sousTitre),
    edition: n(c.edition),
    promesse: n(c.promesse),
    pourQui: n(c.pourQui),
    resume: l(c.resume),
    chiffres: c.chiffres.map((x) => ({ ref: n(x.ref), valeur: n(x.valeur), libelle: n(x.libelle), source: n(x.source), url: n(x.url), datePublication: n(x.datePublication) })),
    diagnostic: {
      consigne: n(c.diagnostic.consigne),
      questions: l(c.diagnostic.questions),
      lecture: c.diagnostic.lecture.map((p) => ({ seuil: n(p.seuil), texte: n(p.texte) })),
    },
    chapitres: c.chapitres.map((ch) => ({
      titre: n(ch.titre),
      intro: n(ch.intro),
      paragraphes: l(ch.paragraphes),
      etapes: ch.etapes.map((e) => ({ titre: n(e.titre), texte: n(e.texte) })),
      encadres: ch.encadres.map((e) => ({ type: e.type, titre: n(e.titre), texte: n(e.texte) })),
      aRetenir: l(ch.aRetenir),
    })),
    exemplesMetiers: c.exemplesMetiers.map((e) => ({ metier: n(e.metier), situation: n(e.situation), demarche: n(e.demarche), effetObserve: n(e.effetObserve) })),
    modeles: c.modeles.map((m) => ({ titre: n(m.titre), usage: n(m.usage), texte: n(m.texte), type: m.type })),
    checklist: l(c.checklist),
    erreurs: c.erreurs.map((e) => ({ erreur: n(e.erreur), correction: n(e.correction) })),
    plan30: c.plan30.map((s) => ({ objectif: n(s.objectif), actions: l(s.actions) })),
    faq: c.faq.map((f) => ({ question: n(f.question), reponse: n(f.reponse) })),
    glossaire: c.glossaire.map((g) => ({ terme: n(g.terme), definition: n(g.definition) })),
    conclusion: n(c.conclusion),
  });
}

/** Empreinte SHA-256 (hex minuscule) du JSON canonique v2. */
export function empreinteGuideV2(c: ContenuGuideV2): string {
  return createHash("sha256").update(jsonCanoniqueGuideV2(c), "utf8").digest("hex");
}
