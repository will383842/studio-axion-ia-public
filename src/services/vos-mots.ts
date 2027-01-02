/**
 * Fiche X-36 : la liste de vos mots (donnée `facecam.vosMots.liste`, commune à toutes les vidéos) et les mots douteux
 * d'une vidéo. Réglage `facecam.vosMots` éteint par défaut. Le journal ne reçoit jamais un mot.
 */
import "server-only";
import { cleDuMot, lireVosMots, motsAVerifier, nettoyerMot, refusDuMot, type MotPersonnel } from "@/domaine/vos-mots";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { Id, MotHorodate } from "@/domaine/types";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { coupesActives, estCoupe, finVersMontee, priseVersMontee } from "@/moteurs/montage-facecam/monteur/temps";
import { depots, ErreurStudio, journaliser, maintenant, sousVerrou } from "./_commun";
import { exigerSession } from "./auth";
import { lireReglageFacecam, ecrireReglageFacecam } from "./reglages-facecam";

const LISTE = "facecam.vosMots.liste";
const ID_FORMAT_FACECAM = "facecam";
const lire = async () => lireVosMots(await lireReglageFacecam<unknown>(LISTE));

async function enregistrer(liste: MotPersonnel[]): Promise<MotPersonnel[]> {
  await ecrireReglageFacecam(LISTE, liste);
  await journaliser("reglages", `Vos mots : ${liste.length} dans la liste.`);
  return liste;
}

/** Pour la chaîne de fabrication (hors session) : vos mots, le plus récent d'abord ; réglage éteint : aucun. */
export async function vosMotsPourTranscription(): Promise<string[]> {
  if (!(await lireReglageFacecam<boolean>("facecam.vosMots"))) return [];
  return (await lire()).map((x) => x.mot);
}

export async function listerVosMots(): Promise<MotPersonnel[]> {
  await exigerSession();
  return lire();
}

export async function ajouterMot(mot: string): Promise<MotPersonnel[]> {
  await exigerSession();
  return sousVerrou(async () => {
    const liste = await lire();
    const refus = refusDuMot(mot, liste);
    if (refus) throw new ErreurStudio("MOT_REFUSE", refus);
    return enregistrer([{ mot: nettoyerMot(mot), ajouteLe: maintenant() }, ...liste]);
  });
}

export async function retirerMot(mot: string): Promise<MotPersonnel[]> {
  await exigerSession();
  return sousVerrou(async () => {
    return enregistrer((await lire()).filter((x) => cleDuMot(x.mot) !== cleDuMot(mot)));
  });
}

/**
 * Mots douteux de la transcription de la version choisie, mots coupés écartés, instants de la vidéo montée. Avec un
 * texte validé, les sous-titres viennent du texte : rien à vérifier. Éteint, transcription absente, illisible ou sans probabilité : liste vide.
 */
export async function motsAVerifierDeLaVideo(videoId: Id): Promise<{ lu: string; propose: string; debutSec: number }[]> {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.vosMots"))) return [];
  const vos = await lire();
  if (!vos.length) return [];
  const video = await depots().videos.obtenir(videoId);
  const version = video?.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
  if (!version || version.commande.formatId !== ID_FORMAT_FACECAM) return [];
  const { script, entrees } = version.commande;
  if (script.texteComplet?.trim() || script.blocs?.some((b) => b.segments.some((s) => s.texte.trim()))) return [];
  // La première fabrication range la clé et les coupes sur la vidéo ; une retouche, sur sa version.
  const source = lireEntreesFacecam(entrees).transcriptionCle ? entrees : video?.entrees;
  const facecam = lireEntreesFacecam(source);
  const cle = facecam.transcriptionCle;
  if (!cle) return [];
  const { lireJsonGz } = await import("./monteur-facecam");
  const brut = await lireJsonGz<MotHorodate[] | { mots?: MotHorodate[] }>(cle).catch(() => null);
  const lus = Array.isArray(brut) ? brut : brut?.mots;
  const mots = (Array.isArray(lus) ? lus : []).filter((m) => typeof m?.mot === "string" && Number.isFinite(m.debutSec));
  const coupes = coupesActives(facecam, lireReglagesMonteur(source).coupesDemandees);
  const gardes = mots.filter((m) => !estCoupe((m.debutSec + m.finSec) / 2, coupes));
  return motsAVerifier(gardes.map((m) => ({ ...m, debutSec: priseVersMontee(m.debutSec, coupes), finSec: finVersMontee(m.debutSec, m.finSec, coupes) })).sort((a, b) => a.debutSec - b.debutSec), vos);
}
