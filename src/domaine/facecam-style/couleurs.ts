import { z } from "zod";
import { renduCouleurDe } from "@/briques/charte/rendu-couleur";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaCouleurs = z.strictObject({ lutId: z.string().min(1).nullable(), intensite: z.number().min(0).max(100) });

export const COULEURS_NEUTRES: z.infer<typeof schemaCouleurs> = {
  // Aucune LUT imposée par le style : celle de la vidéo, de l'étoile ou du format reste choisie comme aujourd'hui.
  lutId: null,
  // `RENDU_COULEUR.facecam` (`src/briques/charte/rendu-couleur.ts`).
  intensite: renduCouleurDe("facecam").intensite,
};

export function empreinte(partie: StyleVerrouille["couleurs"] | undefined): string | undefined {
  return jsonStable(partie);
}
