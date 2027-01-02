import { z } from "zod";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaVisage = z.strictObject({
  retouche: z.enum(["aucun", "naturel", "soigne"]),
  peauCible: z.strictObject({ L: z.number(), a: z.number(), b: z.number(), mesure: z.literal("apres-lut-bt709"), version: z.literal(1) }).nullable(),
  dents: z.enum(["aucune", "naturelle", "claire"]),
  stabiliserLumiere: z.boolean(),
  demanderValidation: z.boolean(),
  // Applique le niveau `retouche` (`@/domaine/retouche-visage`). Absent : crans d'aujourd'hui.
  retoucheActive: z.literal(true).optional(),
  // Applique le calcul doux des dents (`@/domaine/retouche-visage`). Absent : le calcul d'aujourd'hui.
  dentsActives: z.literal(true).optional(),
});

export const VISAGE_NEUTRE: z.infer<typeof schemaVisage> = {
  // `IMAGE_FACECAM_PAR_DEFAUT` (`src/domaine/facecam.ts`) : mine et dents au cran « juste ».
  retouche: "naturel",
  dents: "naturelle",
  // Pas de cible : les teintes d'aujourd'hui (`studio-aligneur/aligneur/image.py`).
  peauCible: null,
  // Fonctions à venir : éteintes.
  stabiliserLumiere: false,
  demanderValidation: false,
};

/** Sans `demanderValidation` : demander l'accord ne change pas la vidéo. */
export function empreinte(partie: StyleVerrouille["visage"] | undefined): string | undefined {
  if (!partie) return undefined;
  const { demanderValidation: _demande, ...reste } = partie;
  void _demande;
  return jsonStable(reste);
}
