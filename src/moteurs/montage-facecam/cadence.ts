/**
 * Cadence de la vidéo face caméra, au-delà du choix du style (`cadenceDeLaCommande`) : ce que vaut CETTE vidéo, la
 * commande d'export à cette cadence et la cadence d'un format ajouté après coup. PUR.
 */
import { cadenceDeLaCommande } from "@/domaine/facecam-style/sortie";
import type { CommandeFabrication } from "@/domaine/types";
import { trouverFormat } from "@/formats";
import type { ExportFormat } from "@/formats/types";
import type { EtatChaine } from "./chaine";

/** Ce que l'état de la chaîne garde de la cadence : écrite seulement à 30 (absente = 25). */
export type EtatCadence = Pick<EtatChaine, "travaux"> & { cadence?: 25 | 30 };

/** Export d'un format inconnu : les valeurs par défaut de la composition. */
const EXPORT_DEFAUT: ExportFormat = { fps: 25, debitMbpsMin: 12, debitMbpsMax: 16, audio: { codec: "aac", kbps: 256, hz: 48000 } };

/** La cadence de CETTE vidéo ; null = pas encore connue (« comme le film », prise pas encore analysée). */
export function cadenceEffective(c: CommandeFabrication, etat: EtatCadence): 25 | 30 | null {
  if (etat.cadence) return etat.cadence;
  // Image déjà lancée sans cadence gardée : les coupes et la suite restent sur SA grille, quel que soit le style.
  if (etat.travaux.passe || etat.travaux.cadrage) return cadenceDeLaReprise(etat.travaux);
  if (c.styles?.styleVerrouille?.sortie?.cadence !== "comme-le-film") return cadenceDeLaCommande(c);
  const visages = etat.travaux.visages;
  if (visages?.statut !== "termine" && visages?.statut !== "echec") return null;
  return cadenceDeLaCommande(c, (visages.resultat as { cadenceNominale?: number } | undefined)?.cadenceNominale);
}

/** La même commande, avec l'export à cette cadence ; à 25, le MÊME objet. */
export function commandeALaCadence<C extends CommandeFabrication>(c: C, cadence: 25 | 30): C {
  if (cadence === 25) return c;
  // Tout l'export du format est repris : avec la seule cadence, le débit retomberait à celui par défaut.
  const exportDuFormat = c.profilRendu?.export ?? trouverFormat(c.formatId)?.export ?? EXPORT_DEFAUT;
  return { ...c, profilRendu: { version: 1, ...c.profilRendu, export: { ...exportDuFormat, fps: cadence } } };
}

/** Format ajouté après coup : la cadence réellement employée par la passe, sinon par le montage, sinon 25. */
export function cadenceDeLaReprise(travaux: EtatChaine["travaux"]): 25 | 30 {
  for (const t of [travaux.passe, travaux.cadrage]) {
    const appliquee = (t?.resultat as { parametresAppliques?: { imagesParSec?: number } } | undefined)?.parametresAppliques?.imagesParSec;
    if (appliquee) return appliquee === 30 ? 30 : 25;
  }
  return 25;
}
