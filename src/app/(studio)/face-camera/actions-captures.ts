"use server";

/** Actions serveur des captures d'écran face caméra (D-13). Chaque service exige la session et le réglage allumé. */
import type { Cadre01, CaptureFacecam } from "@/domaine/captures-facecam";
import { essayer, type Resultat } from "@/services/_commun";
import { ajouterCapture, listerCaptures, retirerCapture } from "@/services/captures-facecam";

export async function ajouterCaptureAction(
  varianteId: string,
  x: { fichierId: string; nom: string; phrase: string; rienACacher: boolean; zonesCachees: number; largeur?: number; hauteur?: number; zone?: Cadre01 },
): Promise<Resultat<CaptureFacecam[]>> {
  return essayer(() => ajouterCapture(varianteId, x));
}

export async function retirerCaptureAction(varianteId: string, captureId: string): Promise<Resultat<CaptureFacecam[]>> {
  return essayer(() => retirerCapture(varianteId, captureId));
}

export async function listerCapturesAction(varianteId: string): Promise<Resultat<CaptureFacecam[]>> {
  return essayer(() => listerCaptures(varianteId));
}
