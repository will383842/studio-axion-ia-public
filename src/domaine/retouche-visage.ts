/**
 * NIVEAUX DE RETOUCHE DU VISAGE : Aucun, Naturel, Soigné. PUR.
 * Le style dit le niveau (`visage.retouche`) ; seul `visage.retoucheActive: true` l'applique. Éteint : crans d'avant,
 * rien n'est envoyé à l'aligneur. Le fond n'est jamais retouché : aucun nombre pour lui.
 */
import type { CranImage } from "./facecam";
import type { StyleVerrouille } from "./facecam-style";
import type { CommandeFabrication } from "./types";

export type NiveauRetouche = StyleVerrouille["visage"]["retouche"];

/** Envoyés tels quels à l'aligneur (`parametres.retouche`), de 0 à 1 ; 0 = étape non exécutée. */
export interface ParametresRetouche {
  lissage: number;
  mine: number;
  lumiere: number;
  cernesYeux: number;
  dents: number;
}

const NIVEAUX: readonly NiveauRetouche[] = ["aucun", "naturel", "soigne"];

const TABLE: Record<NiveauRetouche, ParametresRetouche> = {
  aucun: { lissage: 0, mine: 0, lumiere: 0, cernesYeux: 0, dents: 0 },
  naturel: { lissage: 0.25, mine: 0.6, lumiere: 0.5, cernesYeux: 0.5, dents: 0.7 },
  soigne: { lissage: 0.5, mine: 1, lumiere: 1, cernesYeux: 1, dents: 1 },
};

export function parametresRetouche(niveau: NiveauRetouche): ParametresRetouche {
  return { ...TABLE[niveau] };
}

/** `undefined` = retouche par niveaux éteinte. */
export function retoucheDeLaCommande(c: Pick<CommandeFabrication, "styles">): ParametresRetouche | undefined {
  const visage = c.styles?.styleVerrouille?.visage;
  return visage?.retoucheActive === true ? parametresRetouche(visage.retouche) : undefined;
}

/** Envoyés tels quels à l'aligneur (`parametres.dents`) : part du jaune retirée, points de clarté ajoutés au plus. */
export interface ParametresDents {
  jaune: number;
  clarte: number;
}

const DENTS: Record<StyleVerrouille["visage"]["dents"], ParametresDents> = {
  aucune: { jaune: 0, clarte: 0 },
  naturelle: { jaune: 0.35, clarte: 4 },
  claire: { jaune: 0.4, clarte: 7 },
};

/** `undefined` = calcul doux des dents éteint. Indépendant de la retouche par niveaux. */
export function dentsDeLaCommande(c: Pick<CommandeFabrication, "styles">): ParametresDents | undefined {
  const visage = c.styles?.styleVerrouille?.visage;
  return visage?.dentsActives === true ? { ...DENTS[visage.dents] } : undefined;
}

/** Ce qui s'ajoute aux paramètres d'une passe image : rien quand tout est éteint. */
export function demandeRetouche(c: Pick<CommandeFabrication, "styles">): { retouche?: ParametresRetouche; dents?: ParametresDents } {
  const retouche = retoucheDeLaCommande(c);
  const dents = dentsDeLaCommande(c);
  return { ...(retouche ? { retouche } : {}), ...(dents ? { dents } : {}) };
}

export const CORRESPONDANCE_RETOUCHE: Record<CranImage, NiveauRetouche> = { moins: "aucun", juste: "naturel", plus: "soigne" };

/** Le niveau d'à côté ; `bute` : on était déjà au bout. */
export function niveauVoisin(niveau: NiveauRetouche, sens: "moins" | "plus"): { niveau: NiveauRetouche; bute: boolean } {
  const voisin = NIVEAUX[NIVEAUX.indexOf(niveau) + (sens === "plus" ? 1 : -1)];
  return voisin ? { niveau: voisin, bute: false } : { niveau, bute: true };
}
