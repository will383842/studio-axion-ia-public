import { z } from "zod";
import { DOSAGES } from "@/briques/dosage-motion/types";

export const schemaAnimation = z.strictObject({ niveauParDefaut: z.enum(DOSAGES) });

/** « equilibre », comme le repli de `reglageIntensite` (`src/briques/intensite/reglage.ts`). */
export const ANIMATION_NEUTRE: z.infer<typeof schemaAnimation> = { niveauParDefaut: "equilibre" };
