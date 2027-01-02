/**
 * HAUTEUR DES SOUS-TITRES D'APRÈS LE VISAGE (fiche D-04) : lit la piste du visage et les plans du 9:16, et rend ce que
 * l'habillage attend. Allumé par les DEUX marques figées dans la commande (sous-titres maison ET zone du texte) ; une
 * seule, une piste absente ou illisible, ou une multicaméra : `{}`, l'habillage d'aujourd'hui.
 * `chaine.ts` n'est importé que pour ses types.
 */
import { plans916PourControle, type PlanFormat } from "@/briques/formats-facecam";
import type { PisteVisage } from "@/briques/realisation";
import { MODELE_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import type { CommandeFabrication } from "@/domaine/types";
import type { EtatChaine } from "./chaine";

export interface PlacementSousTitres {
  plans: PlanFormat[];
  position: "bas" | "milieu";
}

export async function placementDeLaCommande(
  c: Pick<CommandeFabrication, "styles" | "entrees">,
  etat: Pick<EtatChaine, "plans" | "multicamera" | "travaux">,
  lire: ((cle: string) => Promise<unknown>) | undefined,
): Promise<{ placement?: PlacementSousTitres }> {
  const style = c.styles?.styleVerrouille?.sousTitres;
  if (style?.modeleId !== MODELE_FACE_CAMERA_2027 || (c.entrees as { facecamZoneTexte?: unknown } | undefined)?.facecamZoneTexte !== 1) return {};
  const cle = (etat.travaux.visages?.resultat as { pisteVisageCle?: string } | undefined)?.pisteVisageCle;
  if (!etat.plans?.length || etat.multicamera?.piste || !cle || !lire) return {};
  try {
    const piste = (await lire(cle)) as PisteVisage | null;
    if (!piste?.largeurSource || !piste.hauteurSource) return {};
    const plans = plans916PourControle(etat.plans, { largeur: piste.largeurSource, hauteur: piste.hauteurSource }, piste);
    return { placement: { plans, position: style.position } };
  } catch (e) {
    console.warn("[facecam] piste du visage illisible, sous-titres à leur place habituelle :", e instanceof Error ? e.message : e);
    return {};
  }
}
