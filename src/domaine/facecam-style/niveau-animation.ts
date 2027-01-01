/**
 * Niveau d'animation d'une commande face caméra. PUR. Fichier à part d'`animation.ts` : il importe `STYLE_NEUTRE`, dont
 * le module importe lui-même `animation.ts`.
 */
import { DOSAGES, type DosageMotion } from "@/briques/dosage-motion/types";
import { STYLE_NEUTRE, type StyleVerrouille } from "../facecam-style";
import type { CommandeFabrication } from "../types";

/** Vrai si le style a été enregistré (le neutre garde son numéro ; un enregistrement l'augmente toujours). */
export function styleEnregistre(style: StyleVerrouille | undefined): boolean {
  return !!style && style.numero !== STYLE_NEUTRE.numero;
}

/** Choix de la vidéo, sinon style enregistré, sinon cran déjà figé, sinon « equilibre ». */
export function niveauDeLaCommande(commande: CommandeFabrication): DosageMotion {
  const fige = commande.dosageMotion;
  const style = commande.styles?.styleVerrouille;
  const niveau = fige?.choisiPar === "video" ? fige.cran : styleEnregistre(style) ? style!.animation.niveauParDefaut : fige?.cran;
  return niveau && DOSAGES.includes(niveau) ? niveau : "equilibre";
}
