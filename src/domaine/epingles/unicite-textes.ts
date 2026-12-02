/**
 * RÈGLES D'UNICITÉ DES TEXTES d'une épingle (règles 15 à 19 du contrôle avant départ).
 * Consigne : chaque épingle a son texte, son angle et son accroche, jamais le même gabarit d'une publication à l'autre,
 * ni un texte identique à celui de la page du site (contenu dupliqué, contenu à faible valeur).
 * PUR : aucune lecture, aucune horloge. Mesure simple et déterministe : ensemble de trigrammes de mots (sans accents,
 * sans ponctuation, en minuscules), indice de Jaccard. Donnée absente (description vide, page non lue) = règle sautée, jamais un blocage.
 */

/** Règle 15 : description proche de celle d'une autre épingle validée, programmée ou publiée la même semaine ou le même mois. */
export const SEUIL_AUTRES_BLOQUANT = 0.7;
export const SEUIL_AUTRES_AVERTISSEMENT = 0.5;
/** Règle 16 : description proche de la meta description ou du début du texte de la page cible. */
export const SEUIL_PAGE_BLOQUANT = 0.8;
export const SEUIL_PAGE_AVERTISSEMENT = 0.6;
/** Règle 17 : nombre de premiers mots comparés pour repérer un gabarit recopié. */
export const MOTS_GABARIT = 12;
/**
 * Règle 16 (test d'inclusion) : pour une description courte (5 à 12 mots), plus de cette part de ses trigrammes présents
 * dans la meta description ou dans le début de la page = recopie (le Jaccard seul la dilue). Bloquant.
 */
export const SEUIL_INCLUSION_PAGE_BLOQUANT = 0.8;
export const MOTS_INCLUSION_MIN = 5;
export const MOTS_INCLUSION_MAX = 12;
/**
 * Règle 16 : fenêtre comparée dans le texte de la page = autant de mots que la description, avec ce plancher.
 * (Un plancher plus haut que la description diluait le Jaccard : une description courte recopiée n'était pas détectée.)
 */
export const MOTS_DEBUT_PAGE_MIN = 12;
/** Règle 16 : le « début » du texte de la page = ses premiers mots (titres compris), on y fait glisser la fenêtre. */
export const ZONE_DEBUT_PAGE_MOTS = 300;

export const REGLE_SIMILARITE_AUTRES = 15;
export const REGLE_SIMILARITE_PAGE = 16;
export const REGLE_GABARIT = 17;
export const REGLE_JARGON = 18;
export const REGLE_FORMULE_GENERIQUE = 19;

/** Mots techniques qui doivent être accompagnés d'un bénéfice dans la même phrase (racines, sans accents). */
export const MOTS_JARGON: readonly string[] = ["automatisation", "integration", "workflow", "agent"];
/** Noms de métier courants où « agent » / « intégration » n'est pas du jargon (sans accents, minuscules). Le pluriel est accepté. */
export const METIERS_COURANTS: readonly string[] = ["agent immobilier", "agent commercial", "agent d assurance", "agent general", "agent de maitrise", "integration fiscale"];
/** Mot à bannir tel quel. */
export const MOT_JARGON_SEUL = "chamboulement";
/** Un bénéfice nommé : l'une de ces racines (sans accents) dans la même phrase suffit. */
export const RACINES_BENEFICE: readonly string[] = [
  "gagn", "gain", "econom", "temps", "heure", "minute", "reduir", "reduct", "moins", "simplifi", "evit", "plus vite", "rapide", "rapidement",
  "client", "vente", "chiffre d affaires", "erreur", "cout", "budget", "tache", "productiv", "fini", "liber", "delai", "rentab", "marge", "relance", "devis", "facture", "rdv", "rendez vous",
];

/** Débuts de description qui sont des formules génériques (tirés des descriptions actuelles). « … » = une ville ou un sujet. */
export const GABARITS_GENERIQUES: readonly { libelle: string; motif: RegExp }[] = [
  { libelle: "Vous cherchez une formation à l'IA à … pour vos salariés", motif: /^vous cherchez une formation (?:ia|a l ia|en ia) a .{1,80}? pour vos salaries/ },
  { libelle: "Choisir une formation IA à …", motif: /^choisir une formation ia a /  },
  { libelle: "Former vos équipes à l'IA à …", motif: /^former vos equipes a l ia a / },
  { libelle: "Formation IA à … : ce que", motif: /^formation ia a [^:]{1,80}? ce que\b/ },
];

export interface ConstatUnicite { regle: number; code: string; gravite: "bloquant" | "avertissement"; message: string }

const sansAccents = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "");
/** Minuscules, sans accents, sans ponctuation, espaces simples. L'apostrophe sépare deux mots (l'IA = l ia). */
export const normaliserTexte = (t: string): string => sansAccents(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const mots = (t: string): string[] => { const n = normaliserTexte(t); return n === "" ? [] : n.split(" "); };

/** Ensemble des trigrammes de mots. Moins de 3 mots : ensemble vide (rien à comparer). */
export function trigrammes(texte: string): Set<string> {
  const m = mots(texte);
  const s = new Set<string>();
  for (let i = 0; i + 3 <= m.length; i++) s.add(`${m[i]} ${m[i + 1]} ${m[i + 2]}`);
  return s;
}

/** Indice de Jaccard des trigrammes, de 0 à 1. `undefined` si l'un des deux textes est trop court pour être comparé. */
export function similarite(a: string, b: string): number | undefined {
  const x = trigrammes(a);
  const y = trigrammes(b);
  if (x.size === 0 || y.size === 0) return undefined;
  let commun = 0;
  for (const t of x) if (y.has(t)) commun++;
  return commun / (x.size + y.size - commun);
}

const pct = (v: number): string => `${Math.round(v * 100)} %`;

export interface AutreTexte { id?: string; description?: string; dateEnvoi?: string }
export interface EntreeUnicite {
  description?: string;
  autres: readonly AutreTexte[];
  /** Meta description et texte visible de la page cible (absents si la page n'a pas été lue). */
  metaPage?: string;
  textePage?: string;
}

/** Règle 15 : plus forte ressemblance avec une autre épingle (des autres seulement). */
export function regleSimilariteAutres(description: string, autres: readonly AutreTexte[]): ConstatUnicite[] {
  let max: number | undefined;
  for (const a of autres) {
    if (!a.description) continue;
    const s = similarite(description, a.description);
    if (s !== undefined && (max === undefined || s > max)) max = s;
  }
  if (max === undefined) return [];
  if (max >= SEUIL_AUTRES_BLOQUANT) return [{ regle: REGLE_SIMILARITE_AUTRES, code: "unicite-autres-epingles", gravite: "bloquant", message: `La description ressemble à ${pct(max)} à celle d'une autre épingle de la même période : donnez-lui son propre angle et sa propre accroche (seuil ${pct(SEUIL_AUTRES_BLOQUANT)}).` }];
  if (max >= SEUIL_AUTRES_AVERTISSEMENT) return [{ regle: REGLE_SIMILARITE_AUTRES, code: "unicite-autres-epingles", gravite: "avertissement", message: `La description ressemble à ${pct(max)} à celle d'une autre épingle de la même période : pensez à varier l'angle et l'accroche.` }];
  return [];
}

/** Part des trigrammes de la description (5 à 12 mots) présents dans la meta ou dans le début de la page ; `undefined` hors fenêtre. */
function inclusionDansPage(description: string, metaPage: string | undefined, zone: readonly string[]): number | undefined {
  const n = mots(description).length;
  if (n < MOTS_INCLUSION_MIN || n > MOTS_INCLUSION_MAX) return undefined;
  const d = trigrammes(description);
  if (d.size === 0) return undefined;
  const page = new Set<string>([...(metaPage ? trigrammes(metaPage) : []), ...trigrammes(zone.join(" "))]);
  if (page.size === 0) return undefined;
  let present = 0;
  for (const t of d) if (page.has(t)) present++;
  return present / d.size;
}

/** Règle 16 : ressemblance avec la meta description et le début du texte de la page cible. */
export function regleSimilaritePage(description: string, metaPage: string | undefined, textePage: string | undefined): ConstatUnicite[] {
  const nbMots = Math.max(MOTS_DEBUT_PAGE_MIN, mots(description).length);
  const zone = textePage ? mots(textePage).slice(0, ZONE_DEBUT_PAGE_MOTS) : [];
  // Fenêtre glissante : l'introduction d'une page est précédée du H1, de la date et des sous-titres.
  const fenetres: string[] = [];
  for (let i = 0; i === 0 || i + nbMots <= zone.length; i++) fenetres.push(zone.slice(i, i + nbMots).join(" "));
  const mesures = [metaPage, ...(zone.length > 0 ? fenetres : [])].flatMap((t) => (t ? [similarite(description, t)] : [])).filter((v): v is number => v !== undefined);
  const inclusion = inclusionDansPage(description, metaPage, zone);
  if (mesures.length === 0 && inclusion === undefined) return [];
  const max = mesures.length > 0 ? Math.max(...mesures) : 0;
  if (inclusion !== undefined && inclusion > SEUIL_INCLUSION_PAGE_BLOQUANT) return [{ regle: REGLE_SIMILARITE_PAGE, code: "unicite-page-cible", gravite: "bloquant", message: `La description courte est recopiée à ${pct(inclusion)} de la meta description ou du début de la page du site : écrivez un texte propre à l'épingle (seuil ${pct(SEUIL_INCLUSION_PAGE_BLOQUANT)}).` }];
  if (max >= SEUIL_PAGE_BLOQUANT) return [{ regle: REGLE_SIMILARITE_PAGE, code: "unicite-page-cible", gravite: "bloquant", message: `La description reprend à ${pct(max)} la meta description ou le début de la page du site : écrivez un texte propre à l'épingle (seuil ${pct(SEUIL_PAGE_BLOQUANT)}).` }];
  if (max >= SEUIL_PAGE_AVERTISSEMENT) return [{ regle: REGLE_SIMILARITE_PAGE, code: "unicite-page-cible", gravite: "avertissement", message: `La description ressemble à ${pct(max)} à la meta description ou au début de la page du site : reformulez avec un autre angle.` }];
  return [];
}

/** Règle 17 : mêmes 12 premiers mots qu'une autre épingle du lot. */
export function regleGabarit(description: string, autres: readonly AutreTexte[]): ConstatUnicite[] {
  const debut = mots(description);
  if (debut.length < MOTS_GABARIT) return [];
  const cle = debut.slice(0, MOTS_GABARIT).join(" ");
  const pareil = autres.some((a) => a.description !== undefined && (() => { const m = mots(a.description); return m.length >= MOTS_GABARIT && m.slice(0, MOTS_GABARIT).join(" ") === cle; })());
  return pareil ? [{ regle: REGLE_GABARIT, code: "unicite-gabarit", gravite: "avertissement", message: `Les ${MOTS_GABARIT} premiers mots de la description sont les mêmes que ceux d'une autre épingle : c'est le même gabarit recopié. Changez l'accroche.` }] : [];
}

const phrases = (t: string): string[] => t.split(/[.!?…\n]+/u).map((p) => p.trim()).filter(Boolean);
const contientMot = (texte: string, racine: string): boolean => new RegExp(`(?<![a-z0-9])${racine}[a-z]*`).test(texte);
/** Retire les noms de métier courants (au singulier ou au pluriel) d'un texte normalisé. */
const sansMetiersCourants = (n: string): string => METIERS_COURANTS.reduce((t, m) => t.replace(new RegExp(`(?<![a-z0-9])${m.split(" ").map((w) => (w === "general" ? "(?:general|generaux)" : `${w}s?`)).join(" ")}(?![a-z0-9])`, "g"), " "), n);

/** Règle 18 : jargon sans bénéfice dans la même phrase, et « chamboulement ». */
export function regleJargon(description: string): ConstatUnicite[] {
  const out: ConstatUnicite[] = [];
  const trouves = new Set<string>();
  for (const p of phrases(description)) {
    const n = normaliserTexte(p);
    const nSansMetiers = sansMetiersCourants(n);
    const jargons = MOTS_JARGON.filter((j) => contientMot(nSansMetiers, j));
    if (jargons.length === 0) continue;
    if (RACINES_BENEFICE.some((r) => contientMot(n, r))) continue;
    for (const j of jargons) trouves.add(j);
  }
  if (trouves.size > 0) out.push({ regle: REGLE_JARGON, code: "unicite-jargon", gravite: "avertissement", message: `Mot(s) technique(s) sans bénéfice dans la même phrase : ${[...trouves].join(", ")}. Dites ce que cela change concrètement pour le lecteur (temps gagné, erreurs évitées…).` });
  if (contientMot(normaliserTexte(description), MOT_JARGON_SEUL)) out.push({ regle: REGLE_JARGON, code: "unicite-jargon", gravite: "avertissement", message: "Le mot « chamboulement » est à remplacer par une formulation plus simple et plus précise." });
  return out;
}

/** Règle 19 : description qui commence par une formule générique connue. */
export function regleFormuleGenerique(description: string): ConstatUnicite[] {
  const n = normaliserTexte(description);
  const g = GABARITS_GENERIQUES.find((x) => x.motif.test(n));
  return g ? [{ regle: REGLE_FORMULE_GENERIQUE, code: "unicite-formule-generique", gravite: "avertissement", message: `La description commence par une formule toute faite (« ${g.libelle} »). Ouvrez avec ce qui est propre à cette épingle.` }] : [];
}

/** Toutes les règles d'unicité. Description absente ou vide : rien (mode dégradé, jamais un blocage). Ne lève jamais. */
export function controlerUnicite(e: EntreeUnicite): ConstatUnicite[] {
  const d = (e.description ?? "").replace(/\s+/g, " ").trim();
  if (d === "") return [];
  return [
    ...regleSimilariteAutres(d, e.autres),
    ...regleSimilaritePage(d, e.metaPage, e.textePage),
    ...regleGabarit(d, e.autres),
    ...regleJargon(d),
    ...regleFormuleGenerique(d),
  ];
}
