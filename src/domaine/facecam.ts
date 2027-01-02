/**
 * FORMAT FACE CAMÉRA — données et états (plan facecam v4, lot A « Fondations »). PUR : importable côté client et serveur.
 *
 * `Video.entrees.facecam` ne garde que des CLÉS : les données lourdes (points du visage, masques, transcription au mot,
 * piste de cadrage) vont sur R2 en json.gz. La table `documents` est chargée en entier en mémoire au démarrage, dans un
 * conteneur limité à 1 Go : rien de volumineux ne doit entrer dans un document Video.
 */
import type { DateIso } from "./types";

/** Une coupe proposée par le studio (début et fin à jeter, reprise, silence, consigne « Monteur, … »). */
export interface CoupeFacecam {
  id: string;
  type: "debut" | "fin" | "reprise" | "silence" | "hesitation" | "consigne";
  /** Bornes dans la prise d'origine (s). La prise d'origine n'est jamais modifiée. */
  debutSec: number;
  finSec: number;
  /** Phrase lisible pour Will : « Phrase reprise : “Je vous explique…” ». */
  libelle?: string;
  /** Confiance dans la coupe ; absent : « sur ». */
  niveau?: "sur" | "probable" | "doute";
  raisons?: string[];
}

/** Réglage d'image en 3 crans (pas de curseur de 0 à 100, v4 n° 17). */
export type CranImage = "moins" | "juste" | "plus";

export interface ImageFacecam {
  lumiere: CranImage;
  couleurs: CranImage;
  mine: CranImage;
  dents: CranImage;
}

/** Passage habillé (écran partagé, carte, B-roll, zoom…) posé sur la vidéo montée. */
export interface PassageFacecam {
  id: string;
  type: "ecran-partage" | "carte" | "broll" | "zoom" | "titre" | "generique" | "autre";
  debutSec: number;
  finSec: number;
  /** Modèle de carte, ou « sur-mesure » (HTML écrit par Claude, stocké sur R2). */
  modele?: string;
  /** Contenu lourd (HTML, image…) sur R2. */
  contenuCle?: string;
  texte?: string;
}

/** Consigne donnée au monteur, dite (« Monteur, … ») ou écrite. */
export interface ConsigneFacecam {
  id: string;
  origine: "voix" | "ecrite";
  texte: string;
  /** Instant dans la prise d'origine, pour une consigne dite. */
  dansPriseSec?: number;
  etat: "comprise" | "appliquee" | "non-comprise" | "annulee";
  le?: DateIso;
}

export interface EntreesFacecam {
  /** Piste de cadrage et points du visage (json.gz sur R2). */
  pisteVisageCle?: string;
  /** Transcription horodatée au mot (json.gz sur R2). */
  transcriptionCle?: string;
  /** Masques (peau, dents, segmentation à la demande) (json.gz sur R2). */
  masquesCle?: string;
  /** `doutes` : passages signalés mais jamais retirés de la vidéo (donnée de la vidéo, pas un réglage). */
  coupes: { auto: CoupeFacecam[]; retablies: string[]; doutes?: CoupeFacecam[]; ouverture?: OuvertureFacecam };
  image: ImageFacecam;
  passages: PassageFacecam[];
  consignes: ConsigneFacecam[];
  /**
   * Vérif V1 (10/10) : cartes automatiques posées par l'habillage de la version (d'après les mots dits). Rangées pour
   * que le monteur du chat les voie (« enlève la carte sur les relances ») ; absentes : aucune connue.
   */
  cartesAuto?: CarteAutoFacecam[];
  /**
   * GV-MD-05a : mémoire des cartes (modèles déjà servis, ouverture de la vidéo précédente) figée sur la vidéo, pour que
   * la même vidéo donne toujours les mêmes cartes après une retouche. Absente : aucune mémoire.
   */
  memoireCartes?: { dejaServis: string[]; ouverturePrecedente?: string };
}

/** La phrase déplacée au début de la vidéo : temps de la PRISE, et son titre. Absente : ordre de la prise. */
export interface OuvertureFacecam {
  debutSec: number;
  finSec: number;
  titre: string;
}

/** Une ouverture lue en entier, sinon ignorée. */
function lireOuverture(v: unknown): OuvertureFacecam | undefined {
  const o = (v ?? {}) as Partial<Record<keyof OuvertureFacecam, unknown>>;
  if (!Number.isFinite(o.debutSec) || !Number.isFinite(o.finSec) || typeof o.titre !== "string") return undefined;
  const { debutSec, finSec } = o as { debutSec: number; finSec: number };
  return debutSec >= 0 && finSec > debutSec ? { debutSec, finSec, titre: o.titre } : undefined;
}

/** Carte automatique posée par l'habillage (temps de la vidéo montée). L'identifiant `auto-…` est tiré du contenu. */
export interface CarteAutoFacecam {
  id: string;
  debutSec: number;
  finSec: number;
  modele: string;
  texte: string;
}

export const IMAGE_FACECAM_PAR_DEFAUT: ImageFacecam = { lumiere: "juste", couleurs: "juste", mine: "juste", dents: "juste" };

export function entreesFacecamVides(): EntreesFacecam {
  return { coupes: { auto: [], retablies: [] }, image: { ...IMAGE_FACECAM_PAR_DEFAUT }, passages: [], consignes: [] };
}

const estCle = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 400;
const CRANS: CranImage[] = ["moins", "juste", "plus"];
const cran = (v: unknown): CranImage => (CRANS.includes(v as CranImage) ? (v as CranImage) : "juste");

/** Mémoire des cartes lue sans jamais lever : au-delà de 40 modèles, on garde les 40 premiers (les plus récents) ; de 1 à 60 caractères ; sinon écartée. */
function lireMemoireCartes(v: unknown): EntreesFacecam["memoireCartes"] {
  const ok = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 60;
  const m = (v ?? {}) as { dejaServis?: unknown; ouverturePrecedente?: unknown };
  if (!Array.isArray(m.dejaServis) || !m.dejaServis.every(ok)) return undefined;
  if (m.ouverturePrecedente !== undefined && !ok(m.ouverturePrecedente)) return undefined;
  return { dejaServis: m.dejaServis.slice(0, 40), ...(m.ouverturePrecedente !== undefined ? { ouverturePrecedente: m.ouverturePrecedente } : {}) };
}

/** Une coupe lue en entier, sinon écartée. */
function estCoupe(v: unknown): v is CoupeFacecam {
  const c = (v ?? {}) as Partial<Record<keyof CoupeFacecam, unknown>>;
  return (
    typeof c.id === "string" &&
    ["debut", "fin", "reprise", "silence", "hesitation", "consigne"].includes(c.type as string) &&
    Number.isFinite(c.debutSec) &&
    Number.isFinite(c.finSec) &&
    (c.finSec as number) > (c.debutSec as number) &&
    (c.libelle === undefined || typeof c.libelle === "string") &&
    (c.niveau === undefined || ["sur", "probable", "doute"].includes(c.niveau as string)) &&
    (c.raisons === undefined || (Array.isArray(c.raisons) && c.raisons.every((r) => typeof r === "string")))
  );
}

/**
 * Lit `entrees.facecam` d'une vidéo (ou d'une commande) sans jamais lever : un champ absent ou mal formé prend sa valeur
 * par défaut. Une clé R2 trop longue (contenu lourd glissé par erreur) est écartée.
 */
export function lireEntreesFacecam(entrees: Record<string, unknown> | null | undefined): EntreesFacecam {
  const brut = (entrees?.facecam ?? {}) as Partial<Record<keyof EntreesFacecam, unknown>>;
  const vide = entreesFacecamVides();
  const coupes = (brut.coupes ?? {}) as { auto?: unknown; retablies?: unknown; doutes?: unknown; ouverture?: unknown };
  const ouverture = lireOuverture(coupes.ouverture);
  const image = (brut.image ?? {}) as Partial<Record<keyof ImageFacecam, unknown>>;
  const m = lireMemoireCartes(brut.memoireCartes);
  return {
    ...(estCle(brut.pisteVisageCle) ? { pisteVisageCle: brut.pisteVisageCle } : {}),
    ...(estCle(brut.transcriptionCle) ? { transcriptionCle: brut.transcriptionCle } : {}),
    ...(estCle(brut.masquesCle) ? { masquesCle: brut.masquesCle } : {}),
    coupes: {
      auto: Array.isArray(coupes.auto) ? (coupes.auto as CoupeFacecam[]) : vide.coupes.auto,
      retablies: Array.isArray(coupes.retablies) ? (coupes.retablies as unknown[]).filter((x): x is string => typeof x === "string") : vide.coupes.retablies,
      ...(Array.isArray(coupes.doutes) ? { doutes: (coupes.doutes as unknown[]).filter(estCoupe) } : {}),
      ...(ouverture ? { ouverture } : {}),
    },
    image: { lumiere: cran(image.lumiere), couleurs: cran(image.couleurs), mine: cran(image.mine), dents: cran(image.dents) },
    passages: Array.isArray(brut.passages) ? (brut.passages as PassageFacecam[]) : vide.passages,
    consignes: Array.isArray(brut.consignes) ? (brut.consignes as ConsigneFacecam[]) : vide.consignes,
    ...(Array.isArray(brut.cartesAuto) ? { cartesAuto: (brut.cartesAuto as CarteAutoFacecam[]).filter((c) => typeof c?.id === "string" && Number.isFinite(c.debutSec) && Number.isFinite(c.finSec)) } : {}),
    ...(m ? { memoireCartes: m } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* États d'une vidéo face caméra (v4 n° 25)                            */
/* ------------------------------------------------------------------ */

export enum EtatFacecam {
  EnvoiEnCours = "envoi-en-cours",
  EnvoiCoupe = "envoi-coupe",
  FichierReduitIos = "fichier-reduit-ios",
  HdrOuLog = "hdr-ou-log",
  Montage = "montage",
  TexteNonRetrouve = "texte-non-retrouve",
  VisageIntrouvable = "visage-introuvable",
  PlafondAtteint = "plafond-atteint",
  EffetRate = "effet-rate",
  ConsigneNonComprise = "consigne-non-comprise",
  Prete = "prete",
  Publiee = "publiee",
  MiseEnTexteRatee = "mise-en-texte-ratee",
  AucuneVoix = "aucune-voix",
  PriseIllisible = "prise-illisible",
  SousTitresManquants = "sous-titres-manquants",
  EnFile = "en-file",
  Annulee = "annulee",
  EnvoiRefuse = "envoi-refuse",
  ControleNonFait = "controle-non-fait",
  PriseSignalee = "prise-signalee",
  AVerifier = "a-verifier",
  LogConverti = "log-converti",
  ReecouteEnCours = "reecoute-en-cours",
  AnimationsEnCours = "animations-en-cours",
  AnimationRepliee = "animation-repliee",
  ApercuPret = "apercu-pret",
}

/** Les 4 étapes parlantes du montage (« Montage en 4 étapes »), dans l'ordre. */
export const ETAPES_MONTAGE_FACECAM = ["Le son", "Les coupes", "L'image", "Les sous-titres et cartes"] as const;

export interface LibelleEtatFacecam {
  /** Ce que Will lit, en mots simples. */
  libelle: string;
  /** Le geste suivant proposé (absent : rien à faire). */
  geste?: string;
  ton: "attente" | "pret" | "orange";
}

export const LIBELLES_ETAT_FACECAM: Record<EtatFacecam, LibelleEtatFacecam> = {
  [EtatFacecam.EnvoiEnCours]: { libelle: "Envoi en cours. Gardez l'écran allumé.", ton: "attente" },
  [EtatFacecam.EnvoiCoupe]: { libelle: "Envoi en pause.", geste: "Reprendre", ton: "orange" },
  [EtatFacecam.FichierReduitIos]: { libelle: "Votre iPhone a réduit la vidéo : renvoyez-la depuis l'app Fichiers.", geste: "Renvoyer", ton: "orange" },
  [EtatFacecam.HdrOuLog]: { libelle: "Vidéo filmée en HDR ou en Log : le studio la convertit, l'image peut changer un peu.", ton: "attente" },
  [EtatFacecam.Montage]: { libelle: "Montage en cours. Vous pouvez fermer.", ton: "attente" },
  [EtatFacecam.TexteNonRetrouve]: { libelle: "Le texte n'a pas été retrouvé dans la vidéo : elle est montée comme une vidéo libre.", ton: "orange" },
  [EtatFacecam.VisageIntrouvable]: { libelle: "Visage introuvable ou image trop sombre.", geste: "Renvoyer une autre prise", ton: "orange" },
  [EtatFacecam.PlafondAtteint]: { libelle: "Claude n'est pas disponible : la vidéo sort en version simple.", ton: "orange" },
  [EtatFacecam.EffetRate]: { libelle: "Effet non réussi : la vidéo est livrée sans lui.", geste: "Réessayer", ton: "orange" },
  [EtatFacecam.ConsigneNonComprise]: { libelle: "Une consigne n'a pas été comprise.", geste: "Reformuler", ton: "orange" },
  [EtatFacecam.Prete]: { libelle: "Votre vidéo est prête.", geste: "Regarder", ton: "pret" },
  [EtatFacecam.Publiee]: { libelle: "Publiée.", ton: "pret" },
  // Les trois phrases d'arrêt sont celles du moteur (le domaine ne l'importe pas : un essai les compare).
  [EtatFacecam.MiseEnTexteRatee]: { libelle: "La mise en texte n'a pas abouti. Votre prise est gardée.", geste: "Réessayer", ton: "orange" },
  [EtatFacecam.AucuneVoix]: { libelle: "Aucune voix entendue. Votre prise est gardée.", geste: "Réessayer", ton: "orange" },
  [EtatFacecam.PriseIllisible]: { libelle: "Cette vidéo n'a pas pu être lue. Votre prise est gardée.", geste: "Choisir une autre vidéo", ton: "orange" },
  [EtatFacecam.SousTitresManquants]: { libelle: "Sous-titres manquants : vous pouvez les relancer.", geste: "Relancer", ton: "orange" },
  [EtatFacecam.EnFile]: { libelle: "En file : votre vidéo attend son tour.", ton: "attente" },
  [EtatFacecam.Annulee]: { libelle: "Montage annulé. Votre prise est gardée.", geste: "Reprendre", ton: "orange" },
  [EtatFacecam.EnvoiRefuse]: { libelle: "Votre vidéo n'a pas été acceptée.", geste: "Choisir une autre vidéo", ton: "orange" },
  [EtatFacecam.ControleNonFait]: { libelle: "Un contrôle n'a pas pu être fait : regardez la vidéo avant de publier.", ton: "orange" },
  [EtatFacecam.PriseSignalee]: { libelle: "Votre prise a un défaut : voyez « Votre prise ».", ton: "orange" },
  [EtatFacecam.AVerifier]: { libelle: "Un passage est à vérifier.", ton: "orange" },
  [EtatFacecam.LogConverti]: { libelle: "Vidéo filmée en couleurs plates (Apple Log) : le studio l'a convertie.", ton: "attente" },
  [EtatFacecam.ReecouteEnCours]: { libelle: "Le studio réécoute votre vidéo.", ton: "attente" },
  [EtatFacecam.AnimationsEnCours]: { libelle: "Les animations se préparent.", ton: "attente" },
  [EtatFacecam.AnimationRepliee]: { libelle: "Une animation n'a pas abouti : la vidéo est livrée sans elle.", ton: "orange" },
  [EtatFacecam.ApercuPret]: { libelle: "Votre aperçu est prêt.", geste: "Regarder", ton: "pret" },
};

/** Libellé de l'état « montage », avec l'étape parlante en cours (« Montage · L'image (3 sur 4) »). */
export function libelleMontageFacecam(indexEtape: number): string {
  const i = Math.min(Math.max(0, Math.floor(indexEtape)), ETAPES_MONTAGE_FACECAM.length - 1);
  return `Montage · ${ETAPES_MONTAGE_FACECAM[i]} (${i + 1} sur ${ETAPES_MONTAGE_FACECAM.length})`;
}

/** Mention montrée quand Claude n'est pas disponible (la vidéo sort quand même, en version simple). */
export const MENTION_PLAFOND_FACECAM = "Claude n'est pas disponible : version simple.";
