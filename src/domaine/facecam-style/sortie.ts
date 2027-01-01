import { z } from "zod";
import { RATIOS_FACECAM } from "@/briques/formats-facecam/ratios";

export const schemaSortie = z.strictObject({
  cadence: z.union([z.literal(25), z.literal(30), z.literal("comme-le-film")]).optional(),
  formats: z.array(z.enum(RATIOS_FACECAM)).min(1).optional(),
  exportSoigne: z.boolean(),
});

/** Ni `cadence` ni `formats` : 25 i/s et `entrees.facecamFormats`, comme aujourd'hui. L'export soigné est à venir. */
export const SORTIE_NEUTRE: z.infer<typeof schemaSortie> = { exportSoigne: false };
