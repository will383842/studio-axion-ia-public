/**
 * X-19b : le carnet de remarques d'une vidéo face caméra. PUR. L'ancre de vérité est l'instant de la PRISE :
 * `dansMontageSec` n'est que le souvenir de ce qui était à l'écran.
 */
import type { ConsigneFacecam } from "@/domaine/facecam";
import type { Id } from "@/domaine/types";
import type { EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { coupesActives, estCoupe, priseVersMontee } from "@/moteurs/montage-facecam/monteur/temps";

export interface RemarqueFacecam {
  id: Id;
  versionId: Id;
  dansPriseSec: number;
  dansMontageSec: number;
  texte: string;
  etat: "a_envoyer" | "envoyee";
  creeLe: string;
  envoyeeLe?: string;
  echangeId?: Id;
}

export const REMARQUES = Object.freeze({ texteMax: 300, aEnvoyerMax: 30, gardeesMax: 120 });

/** Espaces resserrés ; trop long : refus avec le compte, jamais une coupe muette. */
export function texteDeRemarque(brut: string): { texte: string } | { erreur: string } {
  const texte = brut.replace(/\s+/g, " ").trim();
  if (!texte) return { erreur: "Écrivez votre remarque." };
  return texte.length > REMARQUES.texteMax ? { erreur: `${texte.length} signes : ${REMARQUES.texteMax} au plus.` } : { texte };
}

export function placerRemarque(r: RemarqueFacecam, etat: EtatMonteur): { sec: number } | { retire: true } {
  const coupes = coupesActives(etat.facecam, etat.reglages.coupesDemandees);
  return estCoupe(r.dansPriseSec, coupes) ? { retire: true } : { sec: priseVersMontee(r.dansPriseSec, coupes) };
}

/** Une remarque = une consigne. `comprise` veut dire « repérée » dans le moteur : tout autre état serait ignoré. */
export function consignesDesRemarques(r: readonly RemarqueFacecam[]): ConsigneFacecam[] {
  return [...r].sort((a, b) => a.dansPriseSec - b.dansPriseSec).map((x) => ({ id: x.id, origine: "ecrite", texte: x.texte, dansPriseSec: x.dansPriseSec, etat: "comprise", le: x.creeLe }));
}

/** Les remarques pour lesquelles la réponse ne dit rien : aucune ne doit disparaître. */
export function manquantes(r: readonly RemarqueFacecam[], resumes: readonly { consigneId: string }[]): RemarqueFacecam[] {
  const dites = new Set(resumes.map((x) => x.consigneId));
  return r.filter((x) => !dites.has(x.id));
}
