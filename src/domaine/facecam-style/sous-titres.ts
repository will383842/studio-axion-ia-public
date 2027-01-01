import { z } from "zod";
import { GROUPEMENT_FACECAM, SOUS_TITRES_FACECAM } from "@/briques/habillage-facecam/sous-titres";
import { GABARITS } from "@/briques/sous-titres/style";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaSousTitres = z.strictObject({
  modeleId: z.enum(Object.keys(GABARITS) as [keyof typeof GABARITS, ...(keyof typeof GABARITS)[]]),
  /** Au plus ; le minimum reste 1. Borne : le plus grand `motsMax` des gabarits. */
  motsParGroupe: z.number().int().min(1).max(6),
  /** « bas » : le calcul d'aujourd'hui, sous la bouche (`positionSousTitresFacecam`). */
  position: z.enum(["bas", "milieu"]),
});

export const SOUS_TITRES_NEUTRES: z.infer<typeof schemaSousTitres> = {
  modeleId: SOUS_TITRES_FACECAM.base,
  motsParGroupe: GROUPEMENT_FACECAM.motsMax!,
  position: "bas",
};

export function empreinte(partie: StyleVerrouille["sousTitres"] | undefined): string | undefined {
  return jsonStable(partie);
}
