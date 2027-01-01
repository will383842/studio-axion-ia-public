import { z } from "zod";
import { CHARTE_2027, type CouleurCharte2027, type PoliceCharte2027 } from "@/briques/charte/charte-2027";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

// `Record` : la liste des polices suit exactement le type de la charte.
const POLICES: Record<PoliceCharte2027, true> = { Manrope: true, Fraunces: true };
const police = z.enum(Object.keys(POLICES) as [PoliceCharte2027, ...PoliceCharte2027[]]);
/** Des NOMS de la charte seulement : jamais un code couleur. */
const couleur = z.enum(Object.keys(CHARTE_2027.couleurs) as [CouleurCharte2027, ...CouleurCharte2027[]]);

export const schemaTexte = z.strictObject({
  police,
  graisses: z.array(z.number().int().min(100).max(900).multipleOf(100)).min(1),
  couleurs: z.strictObject({ accent: couleur, clair: couleur, sombre: couleur }),
});
// Pas de neutre : `texte` absent = polices et couleurs d'aujourd'hui.

export function empreinte(partie: StyleVerrouille["texte"] | undefined): string | undefined {
  return jsonStable(partie);
}
