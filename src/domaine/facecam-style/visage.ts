import { z } from "zod";

export const schemaVisage = z.strictObject({
  retouche: z.enum(["aucun", "naturel", "soigne"]),
  peauCible: z.strictObject({ L: z.number(), a: z.number(), b: z.number(), mesure: z.literal("apres-lut-bt709"), version: z.literal(1) }).nullable(),
  dents: z.enum(["aucune", "naturelle", "claire"]),
  stabiliserLumiere: z.boolean(),
  demanderValidation: z.boolean(),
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
