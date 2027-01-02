/**
 * Opération `facecam-animation` (file LONGUE), fiche A-09a : les animations posées sur la vidéo DÉJÀ MONTÉE, sans refaire
 * le montage. Personne ne l'appelle encore.
 *
 * Faits : le contrat, l'aiguillage et la lecture des paramètres. L'exécution attend la mesure de la voie de lecture de la
 * piste (`outils/banc-facecam/essai-piste.mjs`) : tant que `VOIE_RETENUE` vaut `null`, l'opération refuse sans rien lire.
 */
import { ErreurRendu, type Operation } from "../contrat.js";
import { controlerMediasPlaquettesV4 } from "./medias-plaquettes-v4.js";

/** Nom du fichier servi (avec l'extension de la voie). */
export const PISTE_MONTEE = "piste-montee";
export type VoiePiste = "directe" | "copie-h264";
/** Voie retenue d'après la mesure, à écrire avec sa date. Aucune mesure n'est encore faite. */
export const VOIE_RETENUE: VoiePiste | null = null;

export interface ParametresFacecamAnimation {
  /** Lue aussi par le délai du rendu (`files.ts`) : obligatoire. */
  dureeSec: number;
  cadence: 30;
  largeur: 1080;
  hauteur: 1920;
  plan: { elementsV4: unknown[] } & Record<string, unknown>;
  /** 0 à 30, défaut 14. */
  crf?: number;
}

const DUREE_MAX_SEC = 600;
const CRF_DEFAUT = 14;

const refus = (message: string) => new ErreurRendu({ code: "refuse", reessayable: false, message });

export function lireParametresAnimation(p: Record<string, unknown>): ParametresFacecamAnimation {
  const plan = p.plan as ({ elementsV4?: unknown; sons?: unknown } & Record<string, unknown>) | undefined;
  const elements = plan?.elementsV4;
  if (!plan || !Array.isArray(elements) || !elements.length) throw refus("Rendu refusé : aucune animation à poser.");
  if (Array.isArray(plan.sons) ? plan.sons.length : plan.sons !== undefined) throw refus("Rendu refusé : aucune musique ni bande de sons.");
  // Les plaquettes calculent tout à 30 images par seconde.
  if (p.cadence !== 30) throw refus("Rendu refusé : les animations exigent 30 images par seconde.");
  if (p.largeur !== 1080 || p.hauteur !== 1920) throw refus("Rendu refusé : les animations exigent une image de 1080 × 1920.");
  const { dureeSec } = p;
  if (typeof dureeSec !== "number" || !(dureeSec > 0 && dureeSec <= DUREE_MAX_SEC)) throw refus("Rendu refusé : durée absente ou hors limites.");
  const crf = p.crf ?? CRF_DEFAUT;
  if (typeof crf !== "number" || !(crf >= 0 && crf <= 30)) throw refus("Rendu refusé : qualité demandée hors limites.");
  // Avant tout téléchargement : une plaquette à vidéo sans ses médias.
  controlerMediasPlaquettesV4(elements);
  return { dureeSec, cadence: 30, largeur: 1080, hauteur: 1920, plan: { ...plan, elementsV4: elements }, crf };
}

export const facecamAnimation: Operation = async (demande) => {
  lireParametresAnimation(demande.parametres);
  throw new ErreurRendu({ code: "indisponible", reessayable: false, message: "Le rendu des animations sur la vidéo montée n'est pas encore disponible : rien n'a été monté." });
};
