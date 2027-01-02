/**
 * CARTE DE QUALITÉ DE LA PRISE (face caméra) : types communs. PUR.
 * Aucun import, aucun appel réseau : la brique reçoit des mesures déjà faites et rend un AVIS, jamais un refus.
 */

/** État d'un critère : « non-mesure » quand la mesure est absente ou inutilisable (NaN, Infinity). */
export type EtatCritere = "bon" | "moyen" | "a-ameliorer" | "non-mesure";

/** Clés stables des critères, dans l'ordre du rapport. */
export type CleCritere =
  | "luminosite"
  | "bruit-visage"
  | "couleur-peau"
  | "sonie"
  | "crete"
  | "bruit-fond"
  | "cadrage"
  | "yeux"
  | "hdr"
  | "vent"
  | "echo"
  | "canal-muet";

/** Un critère évalué ; `conseil` reste `null` quand tout va bien ou quand rien n'a été mesuré. */
export interface CritereQualite {
  cle: CleCritere;
  etat: EtatCritere;
  conseil: string | null;
}

/**
 * Mesures déjà faites sur une prise filmée face caméra. Tous les champs sont facultatifs :
 * un champ absent (ou non fini) rend son critère « non-mesure », sans conseil.
 */
export interface MesuresPrise {
  /** Luminance moyenne du visage, de 0 (noir) à 1 (blanc). */
  luminanceVisage?: number;
  /** Bruit du visage (écart type), de 0 (lisse) à 1 (très bruité). */
  bruitVisage?: number;
  /** Écart de couleur de peau (ΔE00), nombre positif ou nul. */
  ecartCouleurPeau?: number;
  /** Sonie intégrée, en LUFS (nombre négatif). */
  sonieLufs?: number;
  /** Crête vraie, en dBTP (nombre ; plus proche de 0 = plus fort). */
  cretedBTP?: number;
  /** Bruit de fond, en dB (nombre négatif). */
  bruitDeFondDb?: number;
  /** Position du visage dans le cadre, en fractions de l'image (0 à 1, origine en haut à gauche). */
  visage?: {
    /** Centre horizontal du visage. */
    centreX: number;
    /** Centre vertical du visage. */
    centreY: number;
    /** Largeur du visage, en fraction de la largeur du cadre. */
    largeur: number;
  };
  /** HDR actif au tournage. */
  hdr?: boolean;
  // Mesures du son d'une prise BRUTE (B-14), lues par `evaluerPriseBrute` seulement.
  /** Part du temps de parole qui sature, de 0 à 1. */
  partSaturee?: number;
  /** Écart entre la voix et le fond des blancs, en dB ; absent : les blancs sont vides. */
  ecartVoixFondDb?: number;
  /** Vent dans le micro. */
  vent?: boolean;
  /** Temps pour perdre 20 dB après un mot, en millisecondes. */
  retombeeMs?: number;
  /** 0 : tout va ; 1 : un canal sur deux muet ; 2 : on n'entend rien. */
  canalMuet?: number;
}

/** Avis rendu : toujours utilisable, jamais bloquant. */
export interface AvisQualitePrise {
  criteres: CritereQualite[];
  /** Phrase de synthèse en français simple, sans jugement bloquant. */
  resume: string;
}
