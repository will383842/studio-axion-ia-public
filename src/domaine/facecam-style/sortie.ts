import { z } from "zod";
import { RATIOS_FACECAM } from "@/briques/formats-facecam/ratios";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaSortie = z.strictObject({
  cadence: z.union([z.literal(25), z.literal(30), z.literal("comme-le-film")]).optional(),
  formats: z.array(z.enum(RATIOS_FACECAM)).min(1).optional(),
  exportSoigne: z.boolean(),
});

/** Ni `cadence` ni `formats` : 25 i/s et `entrees.facecamFormats`, comme aujourd'hui. L'export soigné est à venir. */
export const SORTIE_NEUTRE: z.infer<typeof schemaSortie> = { exportSoigne: false };

/** La cadence change l'image et les plans. */
export function empreinteSortieImage(partie: StyleVerrouille["sortie"] | undefined): string | undefined {
  return jsonStable(partie && { cadence: partie.cadence });
}

/** Les formats et l'export soigné ne changent que les fichiers finis. */
export function empreinteSortieFichier(partie: StyleVerrouille["sortie"] | undefined): string | undefined {
  return jsonStable(partie && { formats: partie.formats, exportSoigne: partie.exportSoigne });
}
