import { z } from "zod";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaPlans = z.strictObject({
  plusieurs: z.boolean(),
  densite: z.enum(["calme", "normal", "vif"]),
  agrandissementMaxPct: z.union([z.literal(100), z.literal(115), z.literal(130)]),
  // C-12 : absent = éteint. Jamais posé dans le neutre : les vidéos d'aujourd'hui ne changent pas.
  auBonMoment: z.boolean().optional(),
});

export const PLANS_NEUTRES: z.infer<typeof schemaPlans> = {
  // `src/briques/realisation/index.ts` : plans alternés 100 / 115 % ; `ZOOM_TAILLE` (115, `zooms.ts`) est le plafond.
  plusieurs: true,
  densite: "normal",
  agrandissementMaxPct: 115,
};

export function empreinte(partie: StyleVerrouille["plans"] | undefined): string | undefined {
  return jsonStable(partie);
}
