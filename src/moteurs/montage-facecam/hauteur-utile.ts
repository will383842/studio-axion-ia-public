/**
 * Hauteur utile : à quelle échelle la passe image doit travailler pour que rien de ce que la vidéo finie montre ne soit
 * agrandi, sans retoucher des pixels qu'elle ne montrera jamais. Module PUR. La bande reste en pixels de la prise.
 */
import { fenetreBase, type CadreSource } from "@/briques/realisation";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { CommandeFabrication } from "@/domaine/types";
import type { SuiviTravail } from "./chaine";
import { effetDuPassage } from "./monteur/effet-realiste";

/** Hauteur de la vidéo finie en 9:16. */
const HAUTEUR_MAITRE = 1920;
/** Plus petite échelle acceptée par la passe image. */
const ECHELLE_MIN = 0.3;
const TOLERANCE = 0.005;

/**
 * La PLUS GRANDE échelle demandée par une des sorties, entre 0,3 et 1. Pour le 9:16 : le plan le plus serré PERMIS
 * (`tailleMaxPct`), jamais les cadres réels, pour qu'un zoom demandé plus tard ne refasse pas l'image. Pour chaque
 * autre format : sa largeur de sortie rapportée au cadre le plus étroit.
 */
export function echelleUtile(o: {
  source: { largeur: number; hauteur: number };
  tailleMaxPct: 100 | 115 | 130;
  cadresFormats: readonly { cadre: CadreSource; sortie: { largeur: number; hauteur: number } }[];
}): number {
  const maitre = (HAUTEUR_MAITRE * o.tailleMaxPct) / 100 / fenetreBase(o.source, 9 / 16).hauteur;
  const s = Math.max(maitre, ...o.cadresFormats.map((f) => f.sortie.largeur / f.cadre.largeur));
  // Arrondie par excès (4 décimales), sans franchir un cran pour un reste de calcul.
  return Math.min(1, Math.max(ECHELLE_MIN, Math.ceil(s * 1e4 - 1e-6) / 1e4));
}

/** Échelle réellement employée par une passe : absente du résultat (pleine taille, ancien conteneur) = 1. */
export function echelleDeLaPasse(passe: SuiviTravail | undefined): number {
  const e = passe?.resultat?.echelle;
  return typeof e === "number" && e > 0 && e <= 1 ? e : 1;
}

export function echelleSuffit(faite: number, besoin: number): boolean {
  return faite >= besoin - TOLERANCE;
}

/**
 * Décor ou effet réaliste demandé : leurs étapes découpent l'image de la passe en pixels de la PRISE, la réduire les
 * ferait tomber à côté.
 */
export function echelleInterdite(c: Pick<CommandeFabrication, "entrees">): boolean {
  if ((c.entrees as { facecamDecorIa?: unknown } | undefined)?.facecamDecorIa === true) return true;
  return lireEntreesFacecam(c.entrees).passages.some((p) => !!effetDuPassage(p));
}
