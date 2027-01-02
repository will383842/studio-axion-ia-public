/**
 * X-24b, partie pure : lire la demande d'un mot derrière la personne. Personne n'appelle encore cette lecture : le masque,
 * le rendu et la composition attendent l'essai sur de vraies prises.
 */
import { contientNomOuBandeau } from "@/briques/motion/documentaire";
import { trierDemande } from "./monteur/interdits";

export interface DemandeDerriere {
  mot: string;
  debutMot: number;
  hauteur?: "plus-haut" | "plus-bas";
}
export type RaisonTitreFixe = "eteint" | "incapable" | "cadence" | "plan" | "place" | "masque" | "panne" | "trop-long";

/** Un chiffre avec son unité (« 80 % », « 2 700 € ») compte pour un seul mot. */
const CHIFFRE = /^\d[\d\s.,]*(%|€|k)?$/;

/** Un seul mot ou chiffre, de 2 à 8 signes. */
export function motCourt(mot: string): boolean {
  const signes = [...mot].length;
  return signes >= 2 && signes <= 8 && mot === mot.trim() && (!/\s/.test(mot) || CHIFFRE.test(mot));
}

/** `entrees.facecamDerriere` ; illisible, nom reconnu ou demande interdite : `null`, jamais d'exception. */
export function lireDerriere(entrees: unknown): DemandeDerriere | null {
  const d = (entrees as { facecamDerriere?: { mot?: unknown; debutMot?: unknown; hauteur?: unknown } | null } | null | undefined)?.facecamDerriere;
  if (!d || typeof d !== "object") return null;
  const { mot, debutMot, hauteur } = d;
  if (typeof mot !== "string" || !motCourt(mot) || contientNomOuBandeau(mot) || trierDemande(mot).refus.length) return null;
  if (typeof debutMot !== "number" || !Number.isInteger(debutMot) || debutMot < 0) return null;
  if (hauteur !== undefined && hauteur !== "plus-haut" && hauteur !== "plus-bas") return null;
  return { mot, debutMot, ...(hauteur ? { hauteur } : {}) };
}
