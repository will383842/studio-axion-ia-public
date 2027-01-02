/**
 * Coût réel d'une vidéo face caméra (centimes d'euro), seuil d'alerte réglé à la main et alerte sans montant.
 * Rien ici ne refuse ni n'arrête une vidéo. Serveur seulement.
 */
import "server-only";
import type { Id } from "@/domaine/types";
import { centimesAuSuperieur } from "@/lib/montants";
import { depots, ErreurStudio } from "./_commun";
import { exigerSession } from "./auth";
import { signalerDepassementIndicatif } from "./budget-mensuel";
import { depenseComptee, ligneSimulee } from "./couts";
import { lireReglageFacecam, ecrireReglageFacecam } from "./reglages-facecam";

const CLE_SEUIL = "facecam.seuilAlerteCentimes";
const SEUIL_CENTIMES = 10;
const seuilPermis = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10_000;

/**
 * Ce qui a été réellement payé pour la vidéo. Une estimation ou un tarif inconnu n'est pas additionné, et le total est
 * alors incomplet, comme tant qu'une réservation reste active (appel en vol ou coupé après l'envoi) ; `null` : rien de connu. Les lignes sont déjà en centimes d'euro : aucune conversion.
 */
export async function coutReelVideo(videoId: Id): Promise<{ coutCentimes: number | null; complet: boolean }> {
  // Réservations lues AVANT les dépenses : un appel qui se solde entre les deux lectures reste dit incomplet.
  const enSuspens = await depots().reservations.lister((r) => r.videoId === videoId && r.statut === "active");
  // Un appel payé compte même sur une vidéo d'exemple (`appelId`) : de l'argent dépensé ne disparaît pas.
  const depenses = (await depots().depenses.lister((d) => d.videoId === videoId)).filter((d) => depenseComptee(d) || !!d.appelId);
  let somme = 0;
  let connu = false;
  let complet = !enSuspens.length;
  const ajouter = (centimes: number) => {
    somme += centimesAuSuperieur(centimes);
    connu = true;
  };
  for (const d of depenses) {
    if (!d.lignes?.length) {
      // Dépense sans détail : on ne sait pas ce qu'elle recouvre.
      ajouter(d.total.centimes);
      complet = false;
      continue;
    }
    for (const l of d.lignes) {
      if (ligneSimulee(l)) continue;
      if (l.nature === "reel" && !l.tarifInconnu) ajouter(l.total.centimes);
      else complet = false;
    }
  }
  return { coutCentimes: connu || complet ? somme : null, complet };
}

/** Le seuil d'alerte ; réglage absent, illisible ou hors bornes : 10 centimes. */
export async function seuilAlerteCentimes(): Promise<number> {
  try {
    const v = await lireReglageFacecam<unknown>(CLE_SEUIL);
    return seuilPermis(v) ? v : SEUIL_CENTIMES;
  } catch {
    return SEUIL_CENTIMES;
  }
}

/** `null` : retour au seuil habituel. */
export async function reglerSeuilAlerte(centimes: number | null): Promise<number> {
  await exigerSession();
  const seuil = centimes === null ? SEUIL_CENTIMES : centimes;
  if (!seuilPermis(seuil)) throw new ErreurStudio("SEUIL_INVALIDE", "Choisissez un nombre entier entre 1 et 10 000.");
  await ecrireReglageFacecam(CLE_SEUIL, seuil);
  return seuil;
}

/** À la fin d'une fabrication : une cloche par vidéo et par jour, sans montant. Ne lève jamais. */
export async function alerterSiSeuilDepasse(videoId: Id): Promise<void> {
  try {
    if (!(await lireReglageFacecam<boolean>("facecam.coutNonBloquant"))) return;
    if ((await depots().videos.obtenir(videoId))?.formatId !== "facecam") return;
    const { coutCentimes } = await coutReelVideo(videoId);
    if (coutCentimes === null || coutCentimes <= (await seuilAlerteCentimes())) return;
    await signalerDepassementIndicatif("facecam-seuil", "Seuil de dépense dépassé", "Cette vidéo a coûté plus que votre seuil. Elle est finie, rien n'est arrêté.", videoId);
  } catch (e) {
    console.warn("[studio] seuil de dépense non contrôlé :", e instanceof Error ? e.message : e);
  }
}
