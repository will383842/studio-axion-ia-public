/**
 * CORRESPONDANCES DES NIVEAUX — fiche 01 du plan des effets V4 (Studio Axion IA).
 *
 * Trois échelles de rythme parlent des vocabulaires différents :
 *  - le dosage de l'animation (`DosageMotion`) : aucun | sobre | equilibre | dynamique ;
 *  - le chef d'orchestre du rythme vidéo (`NiveauRythme`) : sobre | standard | dynamique (+ « aucun ») ;
 *  - la réalisation (`Rythme`) et l'intensité (`NiveauIntensite`).
 *
 * Fonctions PURES et TOTALES : aucun réseau, aucune horloge, aucun hasard, jamais d'exception. Une valeur inconnue ou
 * absente retombe sur le niveau par défaut explicite s'il est fourni, sinon sur « standard ».
 */
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { NiveauIntensite } from "@/briques/intensite/types";
import type { Rythme } from "@/briques/realisation";
import { NIVEAU_PAR_DEFAUT, NIVEAUX_RYTHME, type NiveauRythme } from "./constantes";

/** Cran « aucun » ou l'un des trois niveaux du chef d'orchestre du rythme. */
export type NiveauEffectif = "aucun" | NiveauRythme;

/** Table des quatre crans du dosage vers le rythme vidéo. */
const DOSAGE_VERS_NIVEAU: Readonly<Record<DosageMotion, NiveauEffectif>> = {
  aucun: "aucun",
  sobre: "sobre",
  equilibre: "standard",
  dynamique: "dynamique",
};

const estNiveauRythme = (valeur: unknown): valeur is NiveauRythme =>
  (NIVEAUX_RYTHME as readonly unknown[]).includes(valeur);

/**
 * Niveau de rythme vidéo d'un cran de dosage.
 *
 * `aucun`, `sobre`, `equilibre` et `dynamique` sont traduits par la table ; un cran inconnu ou absent retombe sur
 * `defaut` s'il est un niveau valide, sinon sur « standard ». La table prime toujours sur le défaut.
 * Le paramètre `generateur` est accepté pour la signature de la fiche, mais n'intervient pas dans le repli : la fiche
 * impose le défaut explicite, puis « standard » (jamais le profil d'un générateur).
 * Le cran comme le défaut peuvent être n'importe quelle valeur : la fonction ne lève jamais.
 */
export function niveauDepuisDosage(cran: unknown, generateur?: unknown, defaut?: NiveauRythme): NiveauEffectif {
  if (typeof cran === "string" && Object.hasOwn(DOSAGE_VERS_NIVEAU, cran)) {
    return DOSAGE_VERS_NIVEAU[cran as DosageMotion];
  }
  return estNiveauRythme(defaut) ? defaut : NIVEAU_PAR_DEFAUT;
}

/**
 * Niveau de réalisation : « standard » devient « equilibre » ; « aucun », inconnu ou absent retombe sur « sobre ».
 * Totale : ne lève jamais.
 */
export function versRythmeRealisation(niveau: unknown): Rythme {
  switch (niveau) {
    case "dynamique":
      return "dynamique";
    case "standard":
      return "equilibre";
    case "sobre":
      return "sobre";
    default:
      return "sobre";
  }
}

/**
 * Niveau d'intensité : « dynamique » devient « tres-dynamique », « standard » devient « equilibre » ; « aucun »,
 * inconnu ou absent retombe sur « sobre ». Totale : ne lève jamais.
 */
export function versNiveauIntensite(niveau: unknown): NiveauIntensite {
  switch (niveau) {
    case "dynamique":
      return "tres-dynamique";
    case "standard":
      return "equilibre";
    case "sobre":
      return "sobre";
    default:
      return "sobre";
  }
}
