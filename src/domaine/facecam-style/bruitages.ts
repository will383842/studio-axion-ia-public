import { z } from "zod";

export const schemaBruitages = z.strictObject({ niveau: z.enum(["aucun", "discrets", "marques"]), volume: z.number().min(-6).max(6) });

/** Le face caméra n'a aucun bruitage par défaut (`reglageIntensite` : « aucun ») ; volume en dB, 0 = inchangé. */
export const BRUITAGES_NEUTRES: z.infer<typeof schemaBruitages> = { niveau: "aucun", volume: 0 };
