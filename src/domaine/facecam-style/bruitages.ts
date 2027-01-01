import { z } from "zod";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaBruitages = z.strictObject({ niveau: z.enum(["aucun", "discrets", "marques"]), volume: z.number().min(-6).max(6) });

/** Le face caméra n'a aucun bruitage par défaut (`reglageIntensite` : « aucun ») ; volume en dB, 0 = inchangé. */
export const BRUITAGES_NEUTRES: z.infer<typeof schemaBruitages> = { niveau: "aucun", volume: 0 };

export function empreinte(partie: StyleVerrouille["bruitages"] | undefined): string | undefined {
  return jsonStable(partie);
}
