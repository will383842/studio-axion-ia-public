/** Étiquettes de couleur de la prise REÇUE, lues par plages sur son adresse signée. Serveur seulement. */
import "server-only";
import { avisDesEtiquettes, lireEtiquettes, type AvisPriseImage, type LireMorceau } from "@/domaine/etiquettes-video";
import type { Id } from "@/domaine/types";
import { depots } from "./_commun";
import { urlFichier } from "./fichiers";

/** Temps total accordé à la lecture : au-delà, pas d'avis. */
const DELAI_MS = 10_000;

/** L'avis sur la prise ; null si rien à dire ou si la lecture échoue. Ne lève jamais. */
export async function avisDeLaPrise(fichierId: Id): Promise<AvisPriseImage> {
  try {
    const fichier = await depots().fichiers.obtenir(fichierId);
    const url = await urlFichier(fichierId);
    if (!fichier || !url) return null;
    const signal = AbortSignal.timeout(DELAI_MS);
    const lire: LireMorceau = async (debut, longueur) => {
      const r = await fetch(url, { headers: { range: `bytes=${debut}-${debut + longueur - 1}` }, signal });
      // Une plage ignorée (200) ferait avaler le fichier entier : on abandonne.
      if (r.status !== 206) {
        await r.body?.cancel();
        throw new Error("lecture par plages refusée");
      }
      return new Uint8Array(await r.arrayBuffer());
    };
    return avisDesEtiquettes(await lireEtiquettes(lire, fichier.taille));
  } catch {
    return null;
  }
}
