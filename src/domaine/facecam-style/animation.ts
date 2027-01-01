import { z } from "zod";
import { DOSAGES } from "@/briques/dosage-motion/types";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaAnimation = z.strictObject({ niveauParDefaut: z.enum(DOSAGES) });

/** « equilibre », comme le repli de `reglageIntensite` (`src/briques/intensite/reglage.ts`). */
export const ANIMATION_NEUTRE: z.infer<typeof schemaAnimation> = { niveauParDefaut: "equilibre" };

export function empreinte(partie: StyleVerrouille["animation"] | undefined): string | undefined {
  return jsonStable(partie);
}
