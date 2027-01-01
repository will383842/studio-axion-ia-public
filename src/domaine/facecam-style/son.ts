import { z } from "zod";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable, lirePartie } from "./coupes";

export const schemaSon = z.strictObject({ profilSon: z.enum(["actuel", "clair", "naturel", "aucun"]), alertesSon: z.boolean() });

/** « actuel » : le traitement du son d'aujourd'hui. Les alertes sur le son n'existent pas encore : éteintes. */
export const SON_NEUTRE: z.infer<typeof schemaSon> = { profilSon: "actuel", alertesSon: false };

export function lire(partie: unknown): StyleVerrouille["son"] {
  return lirePartie<StyleVerrouille["son"]>(schemaSon.shape, SON_NEUTRE, partie);
}

/** Sans `alertesSon` : une alerte ne change pas la vidéo. */
export function empreinte(partie: StyleVerrouille["son"] | undefined): string | undefined {
  if (!partie) return undefined;
  const { alertesSon: _alertes, ...reste } = partie;
  void _alertes;
  return jsonStable(reste);
}
