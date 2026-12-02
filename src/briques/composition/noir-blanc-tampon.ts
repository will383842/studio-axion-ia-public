/**
 * NOIR ET BLANC + TAMPON D'ÉCHEC (fiche 21 du plan des effets V4, effet #16). PUR, ÉTEINT, sans importeur.
 * Chaque plage de noir et blanc reçoit un tampon « Raté » posé 0,2 s après le début de la plage ;
 * le tampon disparaît avec la fin de la plage. Aucune horloge, aucun hasard, aucun réseau.
 * Le tampon est une marque de la charte (`OBJET_TAMPON_ECHEC`) : jamais le visuel « Wasted » d'un jeu vidéo.
 */
import type { PlageNoirBlanc } from "../motion/habillage-commun/noir-blanc";
import { TEXTES_TAMPON_ECHEC } from "../motion/petits-objets/tampon-echec";

/** Éteint par défaut : seul `true` allume (aucun appelant aujourd'hui). */
export const NOIR_BLANC_TAMPON_ACTIF = false;

/** Retard du tampon sur le début de la plage, en secondes. */
export const DECALAGE_TAMPON_SEC = 0.2;

export interface TamponDesPlages {
  /** Début de la plage + 0,2 s, arrondi au millième de seconde. */
  debutSec: number;
  /** Fin de la plage de noir et blanc. */
  finSec: number;
  /** Toujours le premier texte de la liste fermée. */
  texte: string;
}

const arrondiMs = (sec: number): number => Math.round(sec * 1000) / 1000;

/**
 * Un tampon par plage, dans l'ordre reçu. Aucune plage → aucun tampon.
 * Les entrées non finies sont ignorées (jamais d'exception).
 */
export function tamponsDesPlages(plages: PlageNoirBlanc[]): TamponDesPlages[] {
  if (!Array.isArray(plages)) return [];
  const tampons: TamponDesPlages[] = [];
  for (const plage of plages) {
    if (!Array.isArray(plage) || plage.length < 2) continue;
    const debut = plage[0];
    const fin = plage[1];
    if (typeof debut !== "number" || typeof fin !== "number" || !Number.isFinite(debut) || !Number.isFinite(fin)) continue;
    tampons.push({ debutSec: arrondiMs(debut + DECALAGE_TAMPON_SEC), finSec: fin, texte: TEXTES_TAMPON_ECHEC[0]! });
  }
  return tampons;
}
