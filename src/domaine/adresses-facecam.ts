/**
 * OÙ S'OUVRE UN LIEN DE VIDÉO FACE CAMÉRA (X-14). PUR : aucun dépôt, aucune lecture de réglage.
 *
 * Tous les liens mènent à trois pages (`/nouvelle/facecam`, `/envoyer/<variante>`, `/videos/<id>`) : les rediriger suffit,
 * notifications déjà envoyées et favoris compris. Ces fonctions disent OÙ ; les pages ne les appellent pas encore.
 * `null` : rester sur la page d'aujourd'hui. Le détail écran par écran : `docs/facecam/ANCIENS-ECRANS.md`.
 */
import type { StatutVideo } from "@/domaine/types";

export interface ParametresNouvelle {
  brouillon?: string;
  modele?: string;
  script?: string;
  idee?: string;
  variante?: string;
}

const ECRAN = "/face-camera";
/** Ces vidéos se suivent et se corrigent dans l'écran unique ; une vidéo finie garde sa page, où on la publie. */
const STATUTS_ECRAN_UNIQUE: ReadonlySet<StatutVideo> = new Set(["en_file", "en_fabrication", "echec", "annulee"]);

/** Paramètre vide ou répété (un tableau, à l'exécution) : ignoré. */
const lu = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** `.` et `..` remonteraient d'un chemin : jamais un identifiant. */
const pageDe = (id: string) => (id === "." || id === ".." ? null : `${ECRAN}/${encodeURIComponent(id)}`);

/** `video` : celle que désigne `brouillon`, si elle existe. */
export function destinationNouvelle(p: ParametresNouvelle, video?: { id: string; statut: StatutVideo }): string | null {
  if (lu(p.brouillon)) return video && STATUTS_ECRAN_UNIQUE.has(video.statut) ? pageDe(video.id) : null;
  // L'écran unique ne sait pas encore reprendre ces trois-là : perdre le texte choisi serait pire qu'un ancien écran.
  if (lu(p.modele) || lu(p.script) || lu(p.idee)) return null;
  const variante = lu(p.variante);
  return variante ? `${ECRAN}?variante=${encodeURIComponent(variante)}` : ECRAN;
}

export function destinationEnvoi(varianteId: string): string {
  return `${ECRAN}?variante=${encodeURIComponent(varianteId)}&etape=envoi`;
}

export function destinationVideo(v: { id: string; formatId: string; statut: StatutVideo }): string | null {
  return v.formatId === "facecam" && STATUTS_ECRAN_UNIQUE.has(v.statut) ? pageDe(v.id) : null;
}
