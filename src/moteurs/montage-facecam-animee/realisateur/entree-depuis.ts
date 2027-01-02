/**
 * L'entrée du réalisateur pour une vidéo CLASSIQUE (fiche A-07) : les mots de la vidéo montée et le style figé dans la
 * commande. PUR : types seulement à l'import. Personne ne l'appelle encore.
 */
import type { StyleVerrouille } from "@/domaine/facecam-style";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { EntreeRealisateur, HistoriqueVideo } from "./index";

/** La marque telle qu'elle s'écrit. */
export const MARQUE_ECRITE = "Axion-IA.com";

export function entreeRealisateurDepuis(
  commande: Pick<CommandeFabrication, "videoId">,
  mots: readonly MotHorodate[],
  style: StyleVerrouille,
  x: { dureeSec: number; piste: { src: string; yeux?: number; centreX?: number; largeurVisage?: number }; titre?: string; historique?: HistoriqueVideo[] },
): EntreeRealisateur {
  const { src, yeux, centreX, largeurVisage } = x.piste;
  return {
    mots: mots.map((m) => ({ w: m.mot, a: m.debutSec, f: m.finSec })),
    dureeSec: x.dureeSec,
    ...(x.titre ? { titre: x.titre } : {}),
    videoId: commande.videoId,
    ...(x.historique?.length ? { historique: x.historique } : {}),
    prise: { src, finSec: x.dureeSec, ...(yeux !== undefined ? { yeux } : {}), ...(centreX !== undefined ? { centreX } : {}), ...(largeurVisage !== undefined ? { largeurVisage } : {}) },
    // Comme la v4 : pas d'écran de fin, la vidéo se termine sur la dernière plaquette.
    fin: { debut: x.dureeSec, marque: style.marqueEcrite.trim() || MARQUE_ECRITE, adresse: "axion-ia.com", motCle: "DIAGNOSTIC", tuiles: [] },
  };
}
