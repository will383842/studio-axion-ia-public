import { z } from "zod";
import { DOSAGES } from "@/briques/dosage-motion/types";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaAnimation = z.strictObject({ niveauParDefaut: z.enum(DOSAGES), parMinute: z.boolean().optional() });

/** « equilibre », comme le repli de `reglageIntensite` (`src/briques/intensite/reglage.ts`). */
export const ANIMATION_NEUTRE: z.infer<typeof schemaAnimation> = { niveauParDefaut: "equilibre" };

export function empreinte(partie: StyleVerrouille["animation"] | undefined): string | undefined {
  return jsonStable(partie);
}

/** Les quatre niveaux d'animation et leur libellé, dans l'ordre affiché. Valeurs = `DOSAGES`. */
export const NIVEAUX_ANIMATION = { aucun: "Aucune", sobre: "Posé", equilibre: "Rythmé", dynamique: "Intense" } as const satisfies Record<(typeof DOSAGES)[number], string>;
