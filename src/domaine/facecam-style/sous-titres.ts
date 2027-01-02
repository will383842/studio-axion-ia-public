import { z } from "zod";
import { GROUPEMENT_FACECAM, SOUS_TITRES_FACECAM } from "@/briques/habillage-facecam/sous-titres";
import { MODELE_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import { GABARITS } from "@/briques/sous-titres/style";
import type { StyleVerrouille } from "../facecam-style";
import { jsonStable } from "./coupes";

export const schemaSousTitres = z.strictObject({
  modeleId: z.enum([...(Object.keys(GABARITS) as [keyof typeof GABARITS, ...(keyof typeof GABARITS)[]]), MODELE_FACE_CAMERA_2027]),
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

/**
 * D-03 : le modèle figé dans la commande. Allumé : les sous-titres maison, quel que soit l'ancien choix. Éteint : jamais
 * le modèle maison (« karaoke » à la place) ; tout autre style est rendu tel quel (le MÊME objet).
 */
export function figerSousTitres(style: StyleVerrouille, maison: boolean): StyleVerrouille {
  const modeleId = maison ? MODELE_FACE_CAMERA_2027 : style.sousTitres.modeleId === MODELE_FACE_CAMERA_2027 ? "karaoke" : style.sousTitres.modeleId;
  return modeleId === style.sousTitres.modeleId ? style : { ...style, sousTitres: { ...style.sousTitres, modeleId } };
}
