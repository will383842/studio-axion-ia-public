/**
 * NETTETÉ DE LA VIDÉO FINIE (fiche C-16). PUR. Lit la note que `studio-rendu` a déjà prise sur chaque format livré
 * (moyenne et 5e centile) : la moyenne seule cache un passage flou. Une ligne de bilan par format ; elle avertit, ne
 * rend jamais « raté », n'arrête rien et ne redemande aucun export.
 */
import type { RatioFacecam } from "@/briques/formats-facecam/ratios";
import type { CommandeFabrication } from "@/domaine/types";
import type { EtatChaine } from "./chaine";
import type { LigneControle } from "./controle-fin";

export const NOTE_MIN = 93;
export const NOTE_BASSE_MIN = 90;

/** `exportSoigne` : réglage de style `sortie.exportSoigne`, recopié dans l'état. Absent : éteint. */
export type EtatQualite = EtatChaine & { exportSoigne?: boolean };

/** À appeler juste avant le bilan : l'état ne porte pas le style, la commande si. Éteint, l'état reste sans le champ. */
export function noterExportSoigne(etat: EtatQualite, commande: CommandeFabrication): void {
  if (commande.styles?.styleVerrouille?.sortie?.exportSoigne === true) etat.exportSoigne = true;
  else delete etat.exportSoigne;
}

const MESSAGES = { reussi: "Image nette.", averti: "Image un peu moins nette par endroits.", "non-fait": "Netteté non vérifiée." } as const;

function jugement(mesures: Record<string, number> | undefined): keyof typeof MESSAGES {
  const { vmaf, vmafP5, vmafErreur } = mesures ?? {};
  if (vmafErreur || !Number.isFinite(vmaf) || !Number.isFinite(vmafP5)) return "non-fait";
  return vmaf! >= NOTE_MIN && vmafP5! >= NOTE_BASSE_MIN ? "reussi" : "averti";
}

export function lignesQualiteImage(etat: EtatQualite): LigneControle[] {
  if (etat.exportSoigne !== true) return [];
  const ratios: readonly RatioFacecam[] = ["9:16", ...(etat.declinaisons?.ratios ?? [])];
  return ratios.flatMap((ratio) => {
    // Un format raté n'est pas livré.
    if (ratio !== "9:16" && etat.declinaisons?.cadrages[ratio]?.statut !== "termine") return [];
    const sortie = (ratio === "9:16" ? etat.habillage : etat.declinaisons?.habillages?.[ratio])?.sortie;
    const verdict = jugement(sortie?.mesures);
    const note = verdict === "non-fait" ? {} : { mesure: sortie!.mesures!.vmaf, attendu: NOTE_MIN };
    return [{ cle: "nettete", ratio, etat: verdict, message: MESSAGES[verdict], fichierLu: sortie ? ("video-livree" as const) : ("piste-montee" as const), ...note }];
  });
}
