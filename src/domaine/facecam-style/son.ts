import { z } from "zod";

export const schemaSon = z.strictObject({ profilSon: z.enum(["actuel", "clair", "naturel", "aucun"]), alertesSon: z.boolean() });

/** « actuel » : le traitement du son d'aujourd'hui. Les alertes sur le son n'existent pas encore : éteintes. */
export const SON_NEUTRE: z.infer<typeof schemaSon> = { profilSon: "actuel", alertesSon: false };
