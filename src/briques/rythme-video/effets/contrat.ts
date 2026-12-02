/**
 * CONTRAT DES EFFETS — fiche 01 du plan des effets V4 (Studio Axion IA).
 *
 * Types seulement : aucune logique, aucun import de service, aucun réseau, aucune horloge, aucun hasard.
 * Un descripteur décrit CE QU'UN EFFET EXIGE (famille, portée, durée, ratios, prérequis) ; une pose décrit OÙ un effet
 * a été posé ; un instant de rythme décrit les appuis du chef d'orchestre (coupe ou accent).
 *
 * Familles : T = texte, C = cadre/caméra, P = plein-cadre, V = vidéo/illustration, L = lumière, F = forme.
 * Portées : « coupe » (à la coupe), « camera » (cadre), « calque » (incrustation), « plein-cadre » (recouvre tout),
 * « enveloppe-video » (habille toute la vidéo).
 */

/** Famille d'un effet. */
export type FamilleEffet = "T" | "C" | "P" | "V" | "L" | "F";

/** Portée d'un effet : ce sur quoi il agit. */
export type PorteeEffet = "coupe" | "camera" | "calque" | "plein-cadre" | "enveloppe-video";

/** Ratio de sortie pris en charge par un effet. */
export type RatioEffet = "9:16" | "4:5" | "1:1" | "16:9";

/** État de disponibilité d'un effet. */
export type EtatEffet = "pret" | "a-venir";

/**
 * Ce qu'un effet exige et accepte, indépendamment de toute mise en œuvre.
 * `source` nomme la fiche ou le module d'origine (traçabilité, jamais une URL).
 */
export interface DescripteurEffet {
  id: string;
  famille: FamilleEffet;
  portee: PorteeEffet;
  /** Durée admissible de l'effet (ms), bornes incluses. */
  dureeMs: { min: number; max: number };
  /** Ratios sur lesquels l'effet a été validé. */
  ratios: RatioEffet[];
  exigeVisage: boolean;
  exigeVideoFacecam: boolean;
  exigeMotFort: boolean;
  /** Nombre maximal de mots couverts par la pose. */
  motsMax: number;
  etat: EtatEffet;
  source: string;
}

/** Où un effet a été posé dans le temps du montage. */
export interface PoseEffet {
  effetId: string;
  debutMs: number;
  finMs: number;
  /** Index du mot d'appui (temps du montage). */
  motIndex: number;
  /** Zone d'écran visée (nom libre du document de pose). */
  zone: string;
}

/** Appui du chef d'orchestre du rythme. */
export interface InstantRythme {
  tMs: number;
  motIndex: number;
  /** « coupe » : changement visuel ; « accent » : appui sans coupe. */
  force: "coupe" | "accent";
}
