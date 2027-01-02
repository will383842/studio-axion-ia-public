/**
 * X-43 : le lecteur du réglage « un seul chat pour la face caméra ». ÉTEINT : seul `true` allume, une lecture en panne
 * éteint. Cette clé est hors registre, exprès (A-01). Rien à voir avec `entrees.facecamMonteur` (réglages d'une vidéo).
 * « Mon monteur » appelle son action lui-même : aucune phrase ne transite par ici.
 */
import type { LireReglage } from "./generateurs";

export const CLE_REGLAGE_PONT_MONTEUR = "retoucheChat.facecamMonteur";

export async function unSeulChatFacecam(lire: LireReglage): Promise<boolean> {
  try {
    return (await lire(CLE_REGLAGE_PONT_MONTEUR, false)) === true;
  } catch {
    return false;
  }
}
