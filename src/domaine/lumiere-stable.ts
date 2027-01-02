/** Lumière stable (C-04) : ce qui part à la passe image, et la lecture de son constat. Module pur. */
import { styleDeLaCommande } from "./facecam-style";
import type { CommandeFabrication } from "./types";

/** À étaler dans les `parametres` de la passe. Éteint : `{}`, la demande reste celle d'aujourd'hui. */
export function lumiereStableDeLaCommande(c: Pick<CommandeFabrication, "styles">): { stabiliserLumiere?: true } {
  return styleDeLaCommande(c).visage?.stabiliserLumiere === true ? { stabiliserLumiere: true } : {};
}

export interface ConstatLumiere {
  appliquee: boolean;
  /** « stable », « trop-peu », « saut », « mesure-impossible » ; null si la courbe est appliquée. */
  raison: string | null;
  /** Instants des sauts, en secondes de la PRISE. */
  sauts: number[];
}

/** null : jamais mesuré (ancien conteneur, réponse illisible) ; ne vaut donc pas « vérifié ». */
export function lireConstatLumiere(resultatPasse: unknown): ConstatLumiere | null {
  const c = (resultatPasse as { lumiereStable?: { appliquee?: unknown; raison?: unknown; sauts?: unknown } } | null | undefined)?.lumiereStable;
  if (!c || typeof c.appliquee !== "boolean" || !Array.isArray(c.sauts)) return null;
  return {
    appliquee: c.appliquee,
    raison: typeof c.raison === "string" ? c.raison : null,
    sauts: c.sauts.filter((x): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0),
  };
}
