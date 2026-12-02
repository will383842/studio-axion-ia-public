/**
 * Une carte née d'une ligne locale `pub_envoi:<visuelId>:<réseau>:v<n>` (via « manuel », « programmee », jamais confiée à Zernio)
 * dont le jour de Paris est passé n'est jamais partie : elle s'affiche « Manquée », pas « Programmé ». Fonction PURE, AFFICHAGE
 * seulement : rien n'est écrit, rien n'est supprimé (règle S8). Ne vise ni les publiées, ni les lignes suivies par Zernio
 * (idExterne, etatEnvoi, canalId), ni les envois `pub-<id>`.
 */
import { cleJour } from "@/lib/dates";

export interface ChampsCarteManuelle {
  id?: string;
  statut: string;
  via?: string;
  date?: string;
  visuelId?: string;
  videoId?: string;
  urlPubliee?: string;
  etatEnvoi?: string;
  idExterne?: string;
  canalId?: string;
  retireeLe?: string;
  rapatrieeLe?: string;
  /** Un envoi Zernio non retiré existe pour ce visuel et ce réseau (même hors de la plage affichée) : la ligne locale est partie. */
  envoiConnu?: boolean;
}

/** Vrai si la carte est une ligne locale manuelle « programmée » dont le jour de Paris est strictement avant celui de `maintenant`. */
export function estManuelleManquee(p: ChampsCarteManuelle, maintenant: Date | string): boolean {
  if (!p.visuelId || p.videoId || p.urlPubliee) return false;
  if (!p.id?.startsWith("pub_envoi:") || p.via !== "manuel" || p.statut !== "programmee") return false;
  if (p.idExterne || p.etatEnvoi || p.canalId || p.retireeLe || p.rapatrieeLe || p.envoiConnu) return false;
  if (!p.date || Number.isNaN(Date.parse(p.date)) || Number.isNaN(new Date(maintenant).getTime())) return false;
  return cleJour(p.date) < cleJour(maintenant);
}
