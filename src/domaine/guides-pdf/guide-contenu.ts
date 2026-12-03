/**
 * GUIDES PDF (lot G1) · contenu d'un guide : schéma, JSON canonique, empreinte, contrôle du texte. Module PUR (zod et
 * node:crypto seulement) ; INERTE : rien ne l'appelle tant que la rédaction (G2) est éteinte.
 *
 * Le site recalcule la MÊME empreinte (JSON canonique NFC/UTF-8) et applique la MÊME liste de mots interdits : la liste est
 * exportée dans `tests/fixtures/guide-mots-interdits.json` (à copier à l'identique dans le site ; un test garde l'égalité).
 * Normalisation du contrôle : NFKD, sans accents, minuscules, apostrophes typographiques ramenées à l'apostrophe droite.
 * Le résultat d'un refus ne contient JAMAIS d'extrait du texte, seulement l'identifiant de la règle.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { REGLES_EXEMPTES_VALEUR_CHIFFRE, empreinteGuideV2, jsonCanoniqueGuideV2, schemaContenuGuideV2, textesControlesV2, type ContenuGuideV2 } from "./guide-contenu-v2";

export const BORNES_GUIDE = { sections: 20, titre: 120, paragraphes: 15, paragrapheCar: 1500, puces: 10, puceCar: 300, totalCar: 40_000 } as const;

/**
 * Caractères refusés partout : contrôle (C0, DEL, C1) et invisibles ou bidirectionnels (trait d'union conditionnel, marque
 * de lettre arabe, fillers hangul, sélecteurs de variation, étiquettes U+E0000–U+E007F, séparateur mongol, espaces de largeur nulle, marques gauche-droite, séparateurs de ligne et de
 * paragraphe, formatage bidirectionnel, joint de mot, opérateurs invisibles, BOM). Écrits en \uXXXX : jamais le caractère
 * lui-même dans le code. Ce même filtre sert au schéma ET au mot envoyé à Claude.
 */
const INTERDITS_CARACTERES =
  /[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\u{E0000}-\u{E0FFF}]|\p{Default_Ignorable_Code_Point}/u;

export function contientCaractereInterdit(s: string): boolean {
  return INTERDITS_CARACTERES.test(s);
}

const texte = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((s) => !contientCaractereInterdit(s), "caractère interdit")
    .refine((s) => s.isWellFormed(), "demi-caractère Unicode isolé");

export const schemaSectionGuide = z
  .object({
    titre: texte(BORNES_GUIDE.titre),
    paragraphes: z.array(texte(BORNES_GUIDE.paragrapheCar)).min(1).max(BORNES_GUIDE.paragraphes),
    puces: z.array(texte(BORNES_GUIDE.puceCar)).max(BORNES_GUIDE.puces),
  })
  .strict();

export const schemaContenuGuide = z
  .object({
    titre: texte(BORNES_GUIDE.titre),
    sections: z.array(schemaSectionGuide).min(1).max(BORNES_GUIDE.sections),
  })
  .strict()
  .refine((c) => longueurTotale(c) <= BORNES_GUIDE.totalCar, "texte trop long");

export type SectionGuide = z.infer<typeof schemaSectionGuide>;
export type ContenuGuide = { titre: string; sections: SectionGuide[] };

/** Un guide, v1 (titre + sections) ou v2 (livre, `schema: 2`). */
export type ContenuGuideTout = ContenuGuide | ContenuGuideV2;

export function estGuideV2(c: ContenuGuideTout): c is ContenuGuideV2 {
  return "schema" in c && c.schema === 2;
}

export type LectureContenuGuide = { ok: true; version: 1; contenu: ContenuGuide } | { ok: true; version: 2; contenu: ContenuGuideV2 } | { ok: false };

/** Lit un contenu brut : v2 seulement si `schema` vaut exactement 2, v1 si la clé `schema` est absente, sinon refus. */
export function lireContenuGuide(brut: unknown): LectureContenuGuide {
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) return { ok: false };
  if ("schema" in brut) {
    const a = schemaContenuGuideV2.safeParse(brut);
    return a.success ? { ok: true, version: 2, contenu: a.data } : { ok: false };
  }
  const a = schemaContenuGuide.safeParse(brut);
  return a.success ? { ok: true, version: 1, contenu: a.data } : { ok: false };
}

function longueurTotale(c: ContenuGuide): number {
  return c.titre.length + c.sections.reduce((n, s) => n + s.titre.length + s.paragraphes.reduce((a, p) => a + p.length, 0) + s.puces.reduce((a, p) => a + p.length, 0), 0);
}

/** JSON canonique : NFC, UTF-8, compact, clés dans l'ordre {titre, sections:[{titre, paragraphes, puces}]}. */
export function jsonCanoniqueGuide(c: ContenuGuideTout): string {
  if (estGuideV2(c)) return jsonCanoniqueGuideV2(c);
  const nfc = (s: string) => s.normalize("NFC");
  return JSON.stringify({
    titre: nfc(c.titre),
    sections: c.sections.map((s) => ({ titre: nfc(s.titre), paragraphes: s.paragraphes.map(nfc), puces: s.puces.map(nfc) })),
  });
}

/** Empreinte SHA-256 (hex minuscule) du JSON canonique. */
export function empreinteGuide(c: ContenuGuideTout): string {
  if (estGuideV2(c)) return empreinteGuideV2(c);
  return createHash("sha256").update(jsonCanoniqueGuide(c), "utf8").digest("hex");
}

export interface RegleMotInterdit {
  id: string;
  description: string;
  /** Expression régulière (drapeau `u`) appliquée au texte NORMALISÉ. */
  motif: string;
  exemples: string[];
}

/** Liste unique, dans l'ordre d'application. Copie exacte dans le site (fixture partagée). */
export const REGLES_MOTS_INTERDITS: RegleMotInterdit[] = [
  { id: "abonne", description: "abonné, abonnement, désabonner, réabonnement… (dire « suivre le compte »)", motif: "abonn", exemples: ["abonné", "abonnement", "désabonner", "réabonnement"] },
  { id: "grenoble", description: "Grenoble", motif: "grenoble", exemples: ["Grenoble"] },
  { id: "aucun-gain-garanti", description: "« Aucun gain garanti »", motif: "aucun\\s+gain\\s+garanti", exemples: ["Aucun gain garanti"] },
  { id: "garanti", description: "garanti, garantie, garantissons…", motif: "\\bgaranti", exemples: ["garanti", "garantissons"] },
  { id: "certifie", description: "certifié, certification…", motif: "\\bcertifi", exemples: ["certifiée", "certification"] },
  { id: "qualiopi", description: "Qualiopi", motif: "qualiopi", exemples: ["Qualiopi"] },
  { id: "tutoiement", description: "tutoiement : tu, toi, te, ta, tes, t', ton compte/entreprise/activité/site/équipe/métier/guide", motif: "\\b(?:tu|toi|te|ta|tes)\\b|\\bt'|\\bton\\s+(?:compte|entreprise|activite|site|equipe|metier|guide)\\b", exemples: ["Tu peux", "pour toi", "je t'explique", "ton entreprise", "Ton activité"] },
  { id: "pourcentage", description: "promesse chiffrée : %", motif: "%", exemples: ["30 %"] },
  { id: "euro", description: "promesse chiffrée : €", motif: "€", exemples: ["100 €"] },
  { id: "x-fois", description: "promesse chiffrée : « x fois » (la lettre x)", motif: "\\bx\\s*fois\\b", exemples: ["x fois mieux", "x fois plus"] },
  { id: "double", description: "promesse chiffrée : doubler, tripler…", motif: "\\b(?:doubl|tripl)", exemples: ["doubler", "triplé"] },
  { id: "euros-mot", description: "promesse chiffrée : « euro(s) », « eur »", motif: "\\beuros?\\b|\\beur\\b", exemples: ["100 euros", "un euro", "50 EUR"] },
  { id: "pour-cent", description: "promesse chiffrée : « pour cent », « pourcent »", motif: "\\bpour\\s*cent\\b|\\bpourcent", exemples: ["trente pour cent", "dix pourcent"] },
  { id: "n-fois-plus", description: "promesse chiffrée : « deux fois plus », « dix fois mieux »…", motif: "\\b(?:\\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|vingt|cent|mille)\\s*fois\\s+(?:plus|mieux|moins)", exemples: ["deux fois plus", "dix fois mieux", "cent fois moins", "3 fois plus", "10 fois mieux"] },
  { id: "multiplicateur", description: "promesse chiffrée : « x2 », « x10 », « 3x », « ×5 » collés (« 1080 x 1920 », « x64 », « Max 3 » restent permis)", motif: "\\bx(?!(?:64|86)\\b)\\d+\\b|\\b\\d+x\\b|(?<!\\d\\s*)\\u00D7\\s*\\d", exemples: ["x2", "x10", "3x", "\u00D75"] },
];

/** NFKD, sans accents, minuscules, apostrophes droites. */
export function normaliserPourControle(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036F]/g, "")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .toLowerCase();
}

const REGLES_COMPILEES = REGLES_MOTS_INTERDITS.map((r) => ({ id: r.id, re: new RegExp(r.motif, "u") }));

export type ResultatControleTexte = { ok: true } | { ok: false; regle: string };

/** Contrôle tous les textes du guide (titre, titres de section, paragraphes, puces). Aucun extrait dans le refus. */
export function controlerTexteGuide(c: ContenuGuideTout): ResultatControleTexte {
  if (estGuideV2(c)) return controlerTexteGuideV2(c);
  const textes = [c.titre, ...c.sections.flatMap((s) => [s.titre, ...s.paragraphes, ...s.puces])].map(normaliserPourControle);
  for (const r of REGLES_COMPILEES) if (textes.some((t) => r.re.test(t))) return { ok: false, regle: r.id };
  return { ok: true };
}

/** v2 : toutes les règles sur tous les textes ; `chiffres[].valeur` est exemptée des règles « % » (pourcentage, pour-cent) seulement. */
function controlerTexteGuideV2(c: ContenuGuideV2): ResultatControleTexte {
  const { general, valeursChiffres } = textesControlesV2(c);
  const generaux = general.map(normaliserPourControle);
  const valeurs = valeursChiffres.map(normaliserPourControle);
  for (const r of REGLES_COMPILEES) {
    if (generaux.some((t) => r.re.test(t))) return { ok: false, regle: r.id };
    if (!REGLES_EXEMPTES_VALEUR_CHIFFRE.includes(r.id) && valeurs.some((t) => r.re.test(t))) return { ok: false, regle: r.id };
  }
  return { ok: true };
}
