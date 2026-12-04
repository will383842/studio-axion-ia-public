/**
 * Réglages de cadence (plage de publication) : heures proposées par réseau, quota par jour, écart minimum entre deux
 * créneaux, et objectifs de départ par type de contenu. Fonctions PURES. Tout est un AVERTISSEMENT ou une ALERTE :
 * rien ne bloque jamais ce que le fondateur planifie à la main.
 */
import type { IdReseau } from "@/domaine/types";
import { modePremierCommentaire, type ModePremierCommentaire } from "@/domaine/ecriture-post/commentaire";
import { definitionAffichage } from "@/reseaux/hors-video";
import { jourDeParis } from "@/domaine/usine-calendrier";

export const RESEAUX_CADENCE: readonly IdReseau[] = ["linkedin", "instagram", "facebook", "tiktok", "youtube", "youtube-shorts", "pinterest"];
const NOMS: Record<IdReseau, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  "youtube-shorts": "YouTube Shorts",
  pinterest: "Pinterest",
};
export const nomReseauCadence = (r: IdReseau): string => NOMS[r];

export interface CadenceReseau {
  /** Heures proposées, « HH:MM », triées. */
  heures: string[];
  /** Nombre de publications conseillé par jour. */
  quotaParJour: number;
  /** Écart conseillé entre deux publications du même jour, en minutes. */
  ecartMinMinutes: number;
}
export type TypeContenuCadence = "video" | "carrousel" | "infographie";
export interface ObjectifCadence {
  quantite: number;
  periode: "jour" | "semaine";
}

/** Jours de la semaine, 0 = dimanche … 6 = samedi (même convention que `Date.getDay`). */
export const JOURS_SEMAINE: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

/** Plage horaire d'un jour, en heure de Paris : « HH:MM », début inclus et fin exclue. */
export interface PlageHoraire {
  debut: string;
  fin: string;
}

/**
 * Objectif de publication d'UN compte, par semaine. `storiesParJour` est à part : une story n'est jamais comptée
 * comme un post et ne consomme donc ni le quota hebdomadaire ni l'écart entre deux posts.
 */
export interface ObjectifSemaine {
  minParSemaine: number;
  maxParSemaine: number;
  /** Jours autorisés (0 = dimanche … 6 = samedi). Vide seulement quand l'objectif est 0 par semaine. */
  joursAutorises: number[];
  /** Écart minimum entre deux posts du même compte, en heures. */
  ecartMinHeures: number;
  /** Stories par jour, hors posts (0 : aucune story). */
  storiesParJour: number;
  /**
   * Plage horaire propre au dimanche (décision E1 : 18 h-20 h pour LinkedIn). Absente : rien de particulier le
   * dimanche, les heures de `reseaux.<réseau>` s'appliquent comme les autres jours. C'est une indication du
   * registre : elle ne bloque ni ne déplace aucun créneau.
   */
  plageDimanche?: PlageHoraire;
  /**
   * « AAAA-MM-JJ » du premier jour d'un test de cadence, ou null tant qu'il n'a pas commencé. Absente : aucun test.
   * Le studio ne décide RIEN tout seul à partir de cette date (voir `DUREE_TEST_LINKEDIN_SEMAINES`).
   */
  dateDebutTest?: string | null;
}

/** Registre unique des objectifs par compte : la clé est l'identifiant de cible du calendrier. */
export type ObjectifsSemaine = Record<string, ObjectifSemaine>;

/** Bornes dures d'un objectif de compte. Elles servent à REFUSER une saisie, jamais à la corriger en silence. */
export const BORNES_OBJECTIF_SEMAINE = {
  minParSemaine: { min: 0, max: 100 },
  maxParSemaine: { min: 0, max: 100 },
  ecartMinHeures: { min: 0, max: 168 },
  storiesParJour: { min: 0, max: 50 },
} as const;

/** Objectif neutre : aucun jour, aucun post, aucune story. */
export const OBJECTIF_SEMAINE_AUCUN: ObjectifSemaine = {
  minParSemaine: 0,
  maxParSemaine: 0,
  joursAutorises: [],
  ecartMinHeures: 0,
  storiesParJour: 0,
};

/** Marqueur d'un PROFIL PERSONNEL dans une cible (« …:li:profil »). Aucune cible Facebook ne le porte (décision C5 : pages pro seulement). */
const PROFIL_PERSONNEL = "profil";

/**
 * Clés de MODÈLE du registre, pour les comptes qu'on ne connaît pas encore : un compte réel (par exemple
 * `acc_123:li:profil` ou `acc_123:li:456`) est résolu vers l'un de ces modèles, puis son entrée exacte l'emporte.
 * Facebook n'a qu'un modèle de PAGE PRO (`facebook:page`) : aucun modèle de profil personnel.
 */
export const CIBLES_OBJECTIF_SEMAINE = {
  linkedinProfil: "linkedin:profil",
  linkedinPage: "linkedin:page",
  instagram: "instagram",
  facebookPage: "facebook:page",
  pinterest: "pinterest",
  tiktok: "tiktok",
  youtube: "youtube",
  youtubeShorts: "youtube-shorts",
} as const;
export type ModeleObjectifSemaine = (typeof CIBLES_OBJECTIF_SEMAINE)[keyof typeof CIBLES_OBJECTIF_SEMAINE];

const JOURS_TOUS = [...JOURS_SEMAINE];
/** Champs facultatifs d'un objectif : absents, ils ne figurent pas dans l'objectif construit (valeur de départ des autres réseaux inchangée). */
type OptionsObjectif = Pick<ObjectifSemaine, "plageDimanche" | "dateDebutTest">;
const objectifSemaine = (
  minParSemaine: number,
  maxParSemaine: number,
  joursAutorises: readonly number[],
  ecartMinHeures: number,
  storiesParJour: number,
  options: OptionsObjectif = {},
): ObjectifSemaine => ({
  minParSemaine,
  maxParSemaine,
  joursAutorises: [...joursAutorises],
  ecartMinHeures,
  storiesParJour,
  ...(options.plageDimanche ? { plageDimanche: { ...options.plageDimanche } } : {}),
  ...(options.dateDebutTest !== undefined ? { dateDebutTest: options.dateDebutTest } : {}),
});
const copieObjectif = (o: ObjectifSemaine): ObjectifSemaine =>
  objectifSemaine(o.minParSemaine, o.maxParSemaine, o.joursAutorises, o.ecartMinHeures, o.storiesParJour, {
    plageDimanche: o.plageDimanche,
    dateDebutTest: o.dateDebutTest,
  });

/** Plage du dimanche soir du test de cadence LinkedIn (décision E1) : 18 h-20 h, heure de Paris. */
const PLAGE_DIMANCHE_SOIR: PlageHoraire = { debut: "18:00", fin: "20:00" };

/**
 * Durée du test de cadence LinkedIn (décision E1) : 4 semaines à compter de `dateDebutTest`. Constante de LECTURE
 * seulement : le studio n'en déduit aucune décision tout seul (ni arrêt, ni bilan, ni retour en arrière).
 */
export const DUREE_TEST_LINKEDIN_SEMAINES = 4;

/**
 * Valeurs de départ. LinkedIn : 7 posts par semaine, donc TOUS les jours, dimanche inclus, avec la plage du dimanche
 * soir 18 h-20 h (décision E1, test de 4 semaines — `dateDebutTest` reste null tant qu'il n'a pas commencé ; la durée
 * du test est `DUREE_TEST_LINKEDIN_SEMAINES`). Facebook ne reçoit qu'un modèle de PAGE : une cible sans `:fb:` n'est
 * jamais traitée comme un profil personnel, et une cible qui nomme un profil personnel (`…:fb:profil`) ne reçoit rien
 * du tout (décision C5 : Facebook = pages pro seulement, aucun profil personnel dans les objectifs ni dans les
 * cibles). Instagram porte ses stories à part. Pinterest reprend les 4 épingles par jour de
 * `REGLAGES_CADENCE_DEFAUT.reseaux.pinterest`. Aucun autre réseau ne porte de plage du dimanche ni de date de test.
 */
export const OBJECTIFS_SEMAINE_DEFAUT: ObjectifsSemaine = {
  [CIBLES_OBJECTIF_SEMAINE.linkedinProfil]: objectifSemaine(7, 7, JOURS_TOUS, 4, 0, { plageDimanche: PLAGE_DIMANCHE_SOIR, dateDebutTest: null }),
  [CIBLES_OBJECTIF_SEMAINE.linkedinPage]: objectifSemaine(7, 7, JOURS_TOUS, 4, 0, { plageDimanche: PLAGE_DIMANCHE_SOIR, dateDebutTest: null }),
  [CIBLES_OBJECTIF_SEMAINE.instagram]: objectifSemaine(4, 5, JOURS_TOUS, 3, 1),
  [CIBLES_OBJECTIF_SEMAINE.facebookPage]: objectifSemaine(3, 5, JOURS_TOUS, 4, 0),
  [CIBLES_OBJECTIF_SEMAINE.pinterest]: objectifSemaine(28, 28, JOURS_TOUS, 3.5, 0),
  [CIBLES_OBJECTIF_SEMAINE.tiktok]: objectifSemaine(7, 7, JOURS_TOUS, 4, 0),
  [CIBLES_OBJECTIF_SEMAINE.youtube]: objectifSemaine(7, 7, JOURS_TOUS, 4, 0),
  [CIBLES_OBJECTIF_SEMAINE.youtubeShorts]: objectifSemaine(7, 7, JOURS_TOUS, 4, 0),
};
/** Une règle de réseau : sa valeur, la date où elle a été vérifiée (null : jamais) et d'où elle vient. */
export interface ValeurRegle<T> {
  valeur: T;
  /** « AAAA-MM-JJ », ou null tant que la règle n'a pas été vérifiée. */
  verifieLe: string | null;
  source: string;
}
export const SOURCE_SAISIE = "Modifiée par vous dans les Réglages";
/** Garde la règle telle quelle si la saisie est identique ou vide ; sinon la valeur change et sa source devient « modifiée par vous », datée d'aujourd'hui (jour de Paris, pas UTC). */
export function regleSaisie<T extends number | string>(actuelle: ValeurRegle<T>, saisie: T | undefined, maintenantMs: number = Date.now()): ValeurRegle<T> {
  if (saisie === undefined || (typeof saisie === "number" && !Number.isFinite(saisie)) || saisie === actuelle.valeur) return actuelle;
  return { valeur: saisie, source: SOURCE_SAISIE, verifieLe: jourDeParis(maintenantMs) };
}
/** Premier commentaire : part tout seul, part après votre accord, ou à copier à la main. */
export type EtatPremierCommentaire = ModePremierCommentaire;
export const ETATS_PREMIER_COMMENTAIRE: readonly EtatPremierCommentaire[] = ["auto", "a-confirmer", "a-la-main"];
export const LIBELLES_PREMIER_COMMENTAIRE: Record<EtatPremierCommentaire, string> = {
  auto: "Part tout seul avec la publication",
  "a-confirmer": "Part avec la publication, après votre accord",
  "a-la-main": "À copier et coller à la main",
};
export interface ReglesReseau {
  /** Longueur maximale du texte, en signes. */
  texteMax: ValeurRegle<number>;
  /** Nombre maximal de mots-dièse. */
  motsDieseMax: ValeurRegle<number>;
  premierCommentaire: ValeurRegle<EtatPremierCommentaire>;
  /** Nombre de PDF d'un carrousel : LinkedIn seulement. */
  pdfCarrousel?: ValeurRegle<number>;
}
export interface ReglagesCadence {
  reseaux: Record<IdReseau, CadenceReseau>;
  objectifs: Record<TypeContenuCadence, ObjectifCadence>;
  /** Règles par réseau, modifiables dans Réglages. */
  regles: Record<IdReseau, ReglesReseau>;
  /** Registre unique des objectifs de publication par semaine et par compte (cible du calendrier). */
  objectifsSemaine: ObjectifsSemaine;
}
export interface AlerteObjectif {
  type: TypeContenuCadence;
  message: string;
  bloquant: false;
}

export const CLE_REGLAGES_CADENCE = "cadence.reglages";

const un = (heures: string[], quotaParJour: number, ecartMinMinutes: number): CadenceReseau => ({ heures, quotaParJour, ecartMinMinutes });

/** Date du relevé des règles des réseaux (fiche L8-01). */
const RELEVE_L8_01 = "2026-11-12";
const SOURCE_RELEVE = "Relevé des règles des réseaux (L8-01)";
const SOURCE_REGISTRE = "Valeur de départ du studio, pas encore vérifiée auprès du réseau";

/** Pinterest : la limite de mots-dièses de la plateforme n'est pas sourcée (LIMITES_MOTS_DIESES.pinterest = inconnu) ; notre règle est d'en mettre 0 (hors-video.ts). */
const SOURCE_NON_VERIFIEE_PINTEREST = "Non vérifiée : la limite de mots-dièses de Pinterest est inconnue ; le studio n'en met aucun (valeur de départ)";

function reglesDeDepart(id: IdReseau): ReglesReseau {
  const legende = definitionAffichage(id).legende;
  const texteSource = id === "tiktok";
  const sansObjetPinterest = id === "pinterest";
  const commentaireSource = id === "linkedin" || id === "instagram" || id === "facebook" || id === "tiktok";
  const regles: ReglesReseau = {
    texteMax: texteSource
      ? { valeur: legende.longueurMax, verifieLe: RELEVE_L8_01, source: `${SOURCE_RELEVE} : titre de vidéo de 2200 signes au plus (source secondaire)` }
      : { valeur: legende.longueurMax, verifieLe: null, source: SOURCE_REGISTRE },
    motsDieseMax: { valeur: legende.motsDieseMax, verifieLe: null, source: sansObjetPinterest ? SOURCE_NON_VERIFIEE_PINTEREST : SOURCE_REGISTRE },
    premierCommentaire: {
      valeur: modePremierCommentaire(id).mode,
      verifieLe: commentaireSource ? RELEVE_L8_01 : null,
      source: sansObjetPinterest ? "Sans objet : une épingle n'a pas de premier commentaire" : commentaireSource ? `${SOURCE_RELEVE} : ${id === "tiktok" ? "pas de premier commentaire envoyé avec la publication" : "le premier commentaire peut partir avec la publication"}` : SOURCE_REGISTRE,
    },
  };
  if (id === "linkedin") regles.pdfCarrousel = { valeur: 1, verifieLe: RELEVE_L8_01, source: `${SOURCE_RELEVE} : un seul PDF par carrousel (source officielle)` };
  return regles;
}
const reglesParReseau = (): Record<IdReseau, ReglesReseau> => {
  const out = {} as Record<IdReseau, ReglesReseau>;
  for (const id of RESEAUX_CADENCE) out[id] = reglesDeDepart(id);
  return out;
};

export const REGLAGES_CADENCE_DEFAUT: ReglagesCadence = {
  reseaux: {
    linkedin: un(["08:00", "18:00"], 1, 240),
    instagram: un(["08:00", "12:30", "18:00"], 2, 180),
    facebook: un(["09:00", "18:00"], 1, 240),
    tiktok: un(["12:00", "19:00"], 1, 240),
    youtube: un(["17:00"], 1, 240),
    "youtube-shorts": un(["12:00", "18:00"], 1, 240),
    // Pinterest (ADR-0015) : 4 épingles par jour ; 210 min = le plus petit écart entre deux créneaux décidés (17:30 → 21:00).
    pinterest: un(["08:30", "12:30", "17:30", "21:00"], 4, 210),
  },
  objectifs: {
    video: { quantite: 1, periode: "jour" },
    carrousel: { quantite: 1, periode: "semaine" },
    infographie: { quantite: 2, periode: "semaine" },
  },
  regles: reglesParReseau(),
  objectifsSemaine: OBJECTIFS_SEMAINE_DEFAUT,
};

const HEURE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const entier = (v: unknown, defaut: number, max: number, min = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : defaut;

/** Heure saisie à la main (« 8h », « 8h30 », « 8:00 », « 08:00 ») → « HH:MM », ou null si illisible. */
export function lireHeure(saisie: unknown): string | null {
  if (typeof saisie !== "string") return null;
  const m = /^(\d{1,2})\s*(?:h|:)\s*(\d{2})?$/i.exec(saisie.trim());
  if (!m) return null;
  const h = `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
  return HEURE.test(h) ? h : null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Une règle lue : valeur lisible gardée (avec sa source et sa date), sinon la valeur de départ. */
function lireRegle<T>(brut: unknown, defaut: ValeurRegle<T>, lire: (v: unknown) => T | undefined): ValeurRegle<T> {
  const x = objet(brut);
  const valeur = lire(x.valeur);
  if (valeur === undefined) return defaut;
  const source = typeof x.source === "string" && x.source.trim() ? x.source.trim().slice(0, 200) : defaut.source;
  const verifieLe = x.verifieLe === null ? null : typeof x.verifieLe === "string" && DATE.test(x.verifieLe) ? x.verifieLe : defaut.verifieLe;
  return { valeur, source, verifieLe };
}
const nombreEntre = (min: number, max: number) => (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined;
const etatLu = (v: unknown): EtatPremierCommentaire | undefined => ETATS_PREMIER_COMMENTAIRE.find((e) => e === v);

/* ------------------------- Objectifs par semaine et par compte ------------------------- */

const entierDans = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const heureLisible = (v: unknown): v is string => typeof v === "string" && HEURE.test(v);
const dateLisible = (v: unknown): v is string => typeof v === "string" && DATE.test(v);

/** Erreur d'une plage du dimanche, ou null si elle est lisible : « HH:MM », début strictement avant la fin. */
function erreurPlageDimanche(v: unknown): string | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "plageDimanche : objet { debut, fin } attendu";
  const { debut, fin } = v as Record<string, unknown>;
  if (!heureLisible(debut) || !heureLisible(fin)) return "plageDimanche : heures « HH:MM » attendues pour debut et fin";
  if (debut >= fin) return "plageDimanche : le début doit être avant la fin";
  return null;
}

/**
 * Erreurs d'un objectif de compte. Liste vide = valide. Une valeur hors bornes ou un `min > max` est REFUSÉ (jamais
 * ramené en silence dans l'intervalle) : l'appelant peut ainsi montrer la saisie fautive et ne rien enregistrer.
 */
export function erreursObjectifSemaine(brut: unknown): string[] {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return ["objectif : objet attendu"];
  const o = brut as Record<string, unknown>;
  const out: string[] = [];
  const bornesMin = BORNES_OBJECTIF_SEMAINE.minParSemaine;
  const bornesMax = BORNES_OBJECTIF_SEMAINE.maxParSemaine;
  const bornesEcart = BORNES_OBJECTIF_SEMAINE.ecartMinHeures;
  const bornesStories = BORNES_OBJECTIF_SEMAINE.storiesParJour;
  if (!entierDans(o.minParSemaine, bornesMin.min, bornesMin.max)) out.push(`minParSemaine : entier de ${bornesMin.min} à ${bornesMin.max} attendu`);
  if (!entierDans(o.maxParSemaine, bornesMax.min, bornesMax.max)) out.push(`maxParSemaine : entier de ${bornesMax.min} à ${bornesMax.max} attendu`);
  if (entierDans(o.minParSemaine, bornesMin.min, bornesMin.max) && entierDans(o.maxParSemaine, bornesMax.min, bornesMax.max) && o.minParSemaine > o.maxParSemaine) {
    out.push("minParSemaine doit être inférieur ou égal à maxParSemaine");
  }
  if (!Array.isArray(o.joursAutorises)) {
    out.push("joursAutorises : liste de jours de 0 (dimanche) à 6 (samedi) attendue");
  } else {
    if (o.joursAutorises.some((j) => !entierDans(j, 0, 6))) out.push("joursAutorises : chaque jour doit être un entier de 0 à 6");
    if (new Set(o.joursAutorises).size !== o.joursAutorises.length) out.push("joursAutorises : un jour ne peut pas être répété");
    if (o.joursAutorises.length === 0 && (o.minParSemaine !== 0 || o.maxParSemaine !== 0)) out.push("joursAutorises : vide seulement quand l'objectif est 0 par semaine");
  }
  if (typeof o.ecartMinHeures !== "number" || !Number.isFinite(o.ecartMinHeures) || o.ecartMinHeures < bornesEcart.min || o.ecartMinHeures > bornesEcart.max) {
    out.push(`ecartMinHeures : nombre de ${bornesEcart.min} à ${bornesEcart.max} attendu`);
  }
  if (!entierDans(o.storiesParJour, bornesStories.min, bornesStories.max)) out.push(`storiesParJour : entier de ${bornesStories.min} à ${bornesStories.max} attendu`);
  if (o.plageDimanche !== undefined) {
    const erreur = erreurPlageDimanche(o.plageDimanche);
    if (erreur) out.push(erreur);
  }
  if (o.dateDebutTest !== undefined && o.dateDebutTest !== null && !dateLisible(o.dateDebutTest)) out.push("dateDebutTest : date « AAAA-MM-JJ » ou null attendue");
  return out;
}

/** Vrai seulement si l'objectif est entièrement valide (bornes, entiers, jours, min <= max). */
export function validerObjectifSemaine(brut: unknown): brut is ObjectifSemaine {
  return erreursObjectifSemaine(brut).length === 0;
}

/** Lit un objectif : `undefined` s'il est invalide (on refuse, on ne corrige pas en silence). */
export function lireObjectifSemaine(brut: unknown): ObjectifSemaine | undefined {
  if (!validerObjectifSemaine(brut)) return undefined;
  return objectifSemaine(brut.minParSemaine, brut.maxParSemaine, [...brut.joursAutorises].sort((a, b) => a - b), brut.ecartMinHeures, brut.storiesParJour, {
    plageDimanche: brut.plageDimanche,
    dateDebutTest: brut.dateDebutTest,
  });
}

/** Un objectif déduit d'une ancienne cadence par jour : quota × 7, écart en minutes converti en heures, tous les jours. */
function objectifDepuisCadence(c: CadenceReseau): ObjectifSemaine {
  const parSemaine = Math.min(BORNES_OBJECTIF_SEMAINE.maxParSemaine.max, Math.max(0, Math.round(c.quotaParJour * 7)));
  const ecart = Math.min(BORNES_OBJECTIF_SEMAINE.ecartMinHeures.max, Math.max(0, c.ecartMinMinutes / 60));
  return objectifSemaine(parSemaine, parSemaine, JOURS_TOUS, ecart, 0);
}

/**
 * Registre de départ, avec le repli sur les ANCIENNES valeurs : Pinterest, TikTok et YouTube reprennent la cadence
 * déjà réglée (quota par jour → semaine, écart en minutes → heures). Les autres comptes ont leurs valeurs explicites.
 */
export function objectifsSemaineDepuisCadence(reseaux: Record<IdReseau, CadenceReseau>): ObjectifsSemaine {
  const out: ObjectifsSemaine = {};
  for (const [cle, o] of Object.entries(OBJECTIFS_SEMAINE_DEFAUT)) out[cle] = copieObjectif(o);
  out[CIBLES_OBJECTIF_SEMAINE.pinterest] = objectifDepuisCadence(reseaux.pinterest);
  out[CIBLES_OBJECTIF_SEMAINE.tiktok] = objectifDepuisCadence(reseaux.tiktok);
  out[CIBLES_OBJECTIF_SEMAINE.youtube] = objectifDepuisCadence(reseaux.youtube);
  out[CIBLES_OBJECTIF_SEMAINE.youtubeShorts] = objectifDepuisCadence(reseaux["youtube-shorts"]);
  return out;
}

/**
 * Migration douce d'un réglage existant : les entrées VALIDES du registre lu l'emportent ; une entrée absente ou
 * invalide retombe sur les valeurs de départ (et donc sur les anciennes valeurs de cadence). Ajouter
 * `objectifsSemaine` à un réglage qui n'en avait pas ne change donc rien à ce qui était déjà réglé.
 */
export function lireObjectifsSemaine(brut: unknown, anciens: Record<IdReseau, CadenceReseau> = REGLAGES_CADENCE_DEFAUT.reseaux): ObjectifsSemaine {
  const out = objectifsSemaineDepuisCadence(anciens);
  for (const [cle, valeur] of Object.entries(objet(brut))) {
    const cible = cle.trim();
    if (!cible || cible.length > 200) continue;
    const lu = lireObjectifSemaine(valeur);
    if (lu) out[cible] = lu;
  }
  return out;
}

/**
 * Modèle d'objectif d'une cible du calendrier : `…:li:profil`, `…:li:<n°>`, `…:fb:<pageId>`, `…:pin:<tableau>` ;
 * ou le réseau déclaré pour un compte nu (Instagram, TikTok, YouTube). Facebook et LinkedIn sans précision de page
 * ou de profil ne reçoivent AUCUN modèle : on ne devine jamais un profil personnel. Facebook ne reçoit un modèle que
 * pour une PAGE (`…:fb:<pageId>`) : une cible qui nomme un profil personnel (`…:fb:profil`) est neutre, comme une
 * cible Facebook sans page (décision C5 : pages pro seulement).
 */
export function modeleObjectifSemaine(cible: string, reseau?: IdReseau): ModeleObjectifSemaine | undefined {
  const c = cible.trim();
  const modeles = Object.values(CIBLES_OBJECTIF_SEMAINE) as ModeleObjectifSemaine[];
  const direct = modeles.find((m) => m === c);
  if (direct) return direct;
  const morceaux = c.split(":");
  if (morceaux.length === 3) {
    const [, genre, reste] = morceaux;
    if (genre === "li" && reste === "profil") return CIBLES_OBJECTIF_SEMAINE.linkedinProfil;
    if (genre === "li" && /^\d{1,20}$/.test(reste)) return CIBLES_OBJECTIF_SEMAINE.linkedinPage;
    if (genre === "fb" && reste && reste !== PROFIL_PERSONNEL) return CIBLES_OBJECTIF_SEMAINE.facebookPage;
    if (genre === "pin" && reste) return CIBLES_OBJECTIF_SEMAINE.pinterest;
  }
  if (reseau === "instagram") return CIBLES_OBJECTIF_SEMAINE.instagram;
  if (reseau === "tiktok") return CIBLES_OBJECTIF_SEMAINE.tiktok;
  if (reseau === "youtube") return CIBLES_OBJECTIF_SEMAINE.youtube;
  if (reseau === "youtube-shorts") return CIBLES_OBJECTIF_SEMAINE.youtubeShorts;
  if (reseau === "pinterest") return CIBLES_OBJECTIF_SEMAINE.pinterest;
  return undefined;
}

/**
 * Objectif d'une cible : l'entrée EXACTE du registre d'abord (un compte réel peut donc avoir sa propre valeur),
 * puis le modèle de la cible, puis les anciennes valeurs de cadence (Pinterest, TikTok, YouTube). Une cible
 * Facebook ou LinkedIn sans page/profil explicite ne retombe jamais sur un objectif personnel : elle est neutre.
 */
export function objectifSemainePour(
  reglages: Pick<ReglagesCadence, "objectifsSemaine" | "reseaux">,
  cible: string,
  reseau?: IdReseau,
): ObjectifSemaine {
  const objectifs = objet(reglages?.objectifsSemaine) as ObjectifsSemaine;
  const cle = (cible ?? "").trim();
  const exact = cle ? objectifs[cle] : undefined;
  if (exact) return copieObjectif(exact);
  const modele = modeleObjectifSemaine(cle, reseau);
  if (modele) {
    const valeur = objectifs[modele] ?? OBJECTIFS_SEMAINE_DEFAUT[modele];
    if (valeur) return copieObjectif(valeur);
  }
  if (reseau === "pinterest" || reseau === "tiktok" || reseau === "youtube" || reseau === "youtube-shorts") {
    const ancienne = reglages?.reseaux?.[reseau];
    if (ancienne) return objectifDepuisCadence(ancienne);
  }
  return copieObjectif(OBJECTIF_SEMAINE_AUCUN);
}

/** Réglages sûrs à partir de n'importe quelle valeur lue : l'invalide retombe sur la valeur de départ. */
export function normaliserReglagesCadence(brut: unknown): ReglagesCadence {
  const r = objet(objet(brut).reseaux);
  const o = objet(objet(brut).objectifs);
  const reseaux = {} as Record<IdReseau, CadenceReseau>;
  for (const id of RESEAUX_CADENCE) {
    const d = REGLAGES_CADENCE_DEFAUT.reseaux[id];
    const x = objet(r[id]);
    const heures = Array.isArray(x.heures)
      ? [...new Set(x.heures.map(lireHeure).filter((h): h is string => h !== null))].sort()
      : d.heures;
    reseaux[id] = { heures, quotaParJour: entier(x.quotaParJour, d.quotaParJour, 20, 1), ecartMinMinutes: entier(x.ecartMinMinutes, d.ecartMinMinutes, 1440) };
  }
  const objectifs = {} as Record<TypeContenuCadence, ObjectifCadence>;
  for (const t of Object.keys(REGLAGES_CADENCE_DEFAUT.objectifs) as TypeContenuCadence[]) {
    const d = REGLAGES_CADENCE_DEFAUT.objectifs[t];
    const x = objet(o[t]);
    objectifs[t] = { quantite: entier(x.quantite, d.quantite, 50), periode: x.periode === "jour" || x.periode === "semaine" ? x.periode : d.periode };
  }
  const regles = {} as Record<IdReseau, ReglesReseau>;
  const rg = objet(objet(brut).regles);
  for (const id of RESEAUX_CADENCE) {
    const d = REGLAGES_CADENCE_DEFAUT.regles[id];
    const x = objet(rg[id]);
    regles[id] = {
      texteMax: lireRegle(x.texteMax, d.texteMax, nombreEntre(1, 100000)),
      motsDieseMax: lireRegle(x.motsDieseMax, d.motsDieseMax, nombreEntre(0, 100)),
      premierCommentaire: lireRegle(x.premierCommentaire, d.premierCommentaire, etatLu),
      ...(d.pdfCarrousel ? { pdfCarrousel: lireRegle(x.pdfCarrousel, d.pdfCarrousel, nombreEntre(0, 10)) } : {}),
    };
  }
  const objectifsSemaine = lireObjectifsSemaine(objet(brut).objectifsSemaine, reseaux);
  return { reseaux, objectifs, regles, objectifsSemaine };
}

const minutes = (h: string): number => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const AVEC_DECALAGE = /(Z|[+-]\d{2}:?\d{2})$/i;
const FORMAT_PARIS = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
/** « AAAA-MM-JJTHH:MM » en heure de Paris : un instant avec décalage (Z, +01:00) est converti, un local reste tel quel. */
function enHeureDeParis(iso: string): string {
  if (!AVEC_DECALAGE.test(iso)) return iso;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const p = Object.fromEntries(FORMAT_PARIS.formatToParts(t).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const jourDe = (iso: string): string => enHeureDeParis(iso).slice(0, 10);
const heureDe = (iso: string): string => enHeureDeParis(iso).slice(11, 16);

/**
 * Avertissements pour un créneau « AAAA-MM-JJTHH:MM » d'un réseau, face aux créneaux déjà pris par ce réseau.
 * Les avertissements se cumulent (quota, écart, heure). Jamais bloquant : la liste vide veut dire « rien à signaler ».
 */
export function avertissementsCreneau(reglages: ReglagesCadence, reseau: IdReseau, creneau: string, existants: readonly string[]): string[] {
  const c = reglages.reseaux[reseau];
  const nom = NOMS[reseau];
  const memeJour = existants.filter((e) => jourDe(e) === jourDe(creneau));
  const out: string[] = [];
  if (memeJour.length >= Math.max(1, c.quotaParJour)) {
    out.push(`${nom} : ${memeJour.length + 1}e créneau le même jour (conseillé : ${c.quotaParJour} par jour).`);
  }
  if (c.ecartMinMinutes > 0 && memeJour.some((e) => Math.abs(minutes(heureDe(e)) - minutes(heureDe(creneau))) < c.ecartMinMinutes)) {
    out.push(`${nom} : moins de ${c.ecartMinMinutes} minutes d'écart avec un autre créneau.`);
  }
  if (c.heures.length > 0 && !c.heures.includes(heureDe(creneau))) {
    out.push(`${nom} : ${heureDe(creneau)} n'est pas une des heures proposées (${c.heures.join(", ")}).`);
  }
  return out;
}

const LIBELLES: Record<TypeContenuCadence, string> = { video: "Vidéos", carrousel: "Carrousels", infographie: "Infographies" };

/** Alertes (sans blocage) quand le nombre produit sur la période est sous l'objectif. */
export function alertesObjectifs(objectifs: ReglagesCadence["objectifs"], produits: Record<TypeContenuCadence, number>): AlerteObjectif[] {
  const out: AlerteObjectif[] = [];
  for (const t of Object.keys(LIBELLES) as TypeContenuCadence[]) {
    const o = objectifs[t];
    if (o.quantite > 0 && (produits[t] ?? 0) < o.quantite) {
      out.push({ type: t, bloquant: false, message: `${LIBELLES[t]} : ${produits[t] ?? 0} sur ${o.quantite} par ${o.periode}.` });
    }
  }
  return out;
}

const MOT_DIESE = /#[\p{L}\p{N}_]+/gu;
export interface EntreeControleRegles {
  texte: string;
  /** Texte du premier commentaire, s'il y en a un. */
  premierCommentaire?: string;
  /** Nombre de PDF joints au carrousel. */
  nbPdf?: number;
}

/**
 * Contrôle du texte d'un réseau selon les règles réglées dans Réglages (donc sans redéploiement). Phrases simples, la
 * liste vide veut dire « rien à signaler ». N'empêche jamais d'enregistrer ni de programmer.
 */
export function controlerTexteSelonRegles(reglages: ReglagesCadence, reseau: IdReseau, e: EntreeControleRegles): string[] {
  const r = reglages.regles[reseau];
  const nom = NOMS[reseau];
  const out: string[] = [];
  if (e.texte.length > r.texteMax.valeur) out.push(`${nom} : texte trop long (${e.texte.length} signes, ${r.texteMax.valeur} au plus).`);
  const n = e.texte.match(MOT_DIESE)?.length ?? 0;
  if (n > r.motsDieseMax.valeur) out.push(`${nom} : ${n} mots-dièse, ${r.motsDieseMax.valeur} au plus.`);
  if (r.pdfCarrousel && e.nbPdf !== undefined && e.nbPdf > r.pdfCarrousel.valeur) {
    out.push(`${nom} : ${e.nbPdf} PDF joints, ${r.pdfCarrousel.valeur} au plus pour un carrousel.`);
  }
  // Instagram part tout seul (essai réel du 20/11/2026) : un ancien « à la main » enregistré ne déclenche plus ce message (la donnée reste intacte).
  const partSeul = reseau === "instagram" && modePremierCommentaire(reseau).transmettre;
  if (r.premierCommentaire.valeur === "a-la-main" && !partSeul && e.premierCommentaire?.trim()) {
    out.push(`${nom} : le premier commentaire ne part pas tout seul, pensez à le copier et le coller à la main.`);
  }
  return out;
}
