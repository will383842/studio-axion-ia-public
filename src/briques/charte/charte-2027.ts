/**
 * Charte 2027 : jeu de couleurs et de polices nommé, posé à côté de la charte 2026 qui ne change pas.
 * Rien ne le branche encore. Ni bleu ni turquoise. Fraunces : en italique, un mot au plus par titre.
 */
import { contrasteWcag } from "./axion-2026";

export const CHARTE_2027 = Object.freeze({
  nom: "axion-2027",
  version: "1",
  couleurs: Object.freeze({
    encre: "#14100E",
    ivoire: "#FAF8F3",
    texteClair: "#F7F3EA",
    contour: "#2A2520",
    orangeBrique: "#B23F16",
    /** Sur fond sombre (encre ou contour) seulement. */
    corail: "#EB8560",
  } as const),
  polices: Object.freeze({
    principale: "Manrope",
    graisses: Object.freeze({ titre: 800, texte: 600 } as const),
    accentTitre: "Fraunces",
  } as const),
  regles: Object.freeze({ motsAccentParTitre: 1, corailSurFondSombreSeulement: true, flousAnimes: false } as const),
} as const);

export type CouleurCharte2027 = keyof typeof CHARTE_2027.couleurs;
export type PoliceCharte2027 = "Manrope" | "Fraunces";

/** Lève une erreur claire si la paire est refusée. */
export function autoriserPaire2027(avantPlan: CouleurCharte2027, fond: CouleurCharte2027): void {
  if (avantPlan === "corail" && fond !== "encre" && fond !== "contour") {
    throw new Error(`Charte 2027 : corail sur ${fond} refusé (fond encre ou contour seulement).`);
  }
  const contraste = contrasteWcag(CHARTE_2027.couleurs[avantPlan], CHARTE_2027.couleurs[fond]);
  if (contraste < 4.5) {
    throw new Error(`Charte 2027 : ${avantPlan} sur ${fond} refusé (contraste ${contraste.toFixed(2)}, minimum 4,5).`);
  }
}

/** Vrai si la valeur (hex, casse indifférente) appartient au jeu 2027. */
export function estCouleur2027(hex: string): boolean {
  const valeur = hex.toUpperCase();
  return Object.values(CHARTE_2027.couleurs).some((couleur) => couleur === valeur);
}
