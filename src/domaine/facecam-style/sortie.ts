import { z } from "zod";
import { RATIOS_FACECAM } from "@/briques/formats-facecam/ratios";
import type { StyleVerrouille } from "../facecam-style";
import type { CommandeFabrication } from "../types";
import { jsonStable } from "./coupes";

export const schemaSortie = z.strictObject({
  cadence: z.union([z.literal(25), z.literal(30), z.literal("comme-le-film")]).optional(),
  formats: z.array(z.enum(RATIOS_FACECAM)).min(1).optional(),
  exportSoigne: z.boolean(),
});

/** Ni `cadence` ni `formats` : 25 i/s et `entrees.facecamFormats`, comme aujourd'hui. L'export soigné est à venir. */
export const SORTIE_NEUTRE: z.infer<typeof schemaSortie> = { exportSoigne: false };

/** La cadence change l'image et les plans. */
export function empreinteSortieImage(partie: StyleVerrouille["sortie"] | undefined): string | undefined {
  return jsonStable(partie && { cadence: partie.cadence });
}

/** Les formats et l'export soigné ne changent que les fichiers finis. */
export function empreinteSortieFichier(partie: StyleVerrouille["sortie"] | undefined): string | undefined {
  return jsonStable(partie && { formats: partie.formats, exportSoigne: partie.exportSoigne });
}

/**
 * Cadence demandée par la commande : le SEUL endroit qui en décide. `cadenceNominale` est celle du film (arrondie, 0 ou
 * absente = inconnue), lue seulement par « comme-le-film ».
 */
export function cadenceDeLaCommande(commande: CommandeFabrication, cadenceNominale?: number): 25 | 30 {
  const demandee = commande.styles?.styleVerrouille?.sortie?.cadence;
  if (demandee === "comme-le-film") return cadenceNominale === 30 || cadenceNominale === 60 ? 30 : 25;
  return demandee ?? 25;
}

/**
 * Cadence par défaut (et de l'essai de retouche d'une prise). La chaîne l'emploie encore pour le 9:16 ; les autres
 * formats et les effets pourront suivre la cadence de la vidéo (`montage-facecam/cadence.ts`) quand la chaîne l'écrira.
 */
export const CADENCE_CHAINE_FACECAM: 25 | 30 = 25;

/** Ce qu'on ajoute aux `parametres` d'une demande `/image` : rien à 25, la demande reste celle d'avant. */
export function parametresCadence(cadence: 25 | 30): { imagesParSec?: number } {
  return cadence === 25 ? {} : { imagesParSec: cadence };
}
