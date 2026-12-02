/**
 * Reels (Instagram et Facebook) : repère du calendrier et avertissements de format. PUR : aucune lecture, rien n'est bloqué.
 * Même règle que l'envoi Zernio (zernio-corps.ts) : vidéo verticale 9:16 ; Facebook : 3 à 60 s (REEL_FACEBOOK_DUREE_SEC,
 * importée, jamais recopiée). Instagram : la durée maximale n'est pas vérifiée, donc aucun chiffre n'est avancé.
 */
import { REEL_FACEBOOK_DUREE_SEC } from "@/fournisseurs/publication/zernio-corps";

export const RESEAUX_REEL = ["instagram", "facebook"] as const;
export const RATIO_REEL = "9:16";

export interface DescriptionReel {
  reseau: string;
  /** « video » seulement : une image ou un carrousel n'est jamais un Reel. */
  type?: string;
  /** « 9:16 », « 4:5 »… ; absent : inconnu, aucun avertissement. */
  ratio?: string | null;
  dureeSec?: number | null;
}

const estReseauReel = (reseau: string): boolean => (RESEAUX_REEL as readonly string[]).includes(reseau);
const dureeConnue = (d?: number | null): d is number => typeof d === "number" && Number.isFinite(d) && d > 0;
const nom = (reseau: string): string => (reseau === "facebook" ? "Facebook" : "Instagram");

/** Vrai pour une vidéo 9:16 sur Instagram, ou sur Facebook dans les limites de durée connues (comme à l'envoi). */
export function estReel(d: DescriptionReel): boolean {
  if (!estReseauReel(d.reseau) || d.type !== "video" || d.ratio !== RATIO_REEL) return false;
  if (d.reseau === "facebook") return dureeConnue(d.dureeSec) && d.dureeSec >= REEL_FACEBOOK_DUREE_SEC.min && d.dureeSec <= REEL_FACEBOOK_DUREE_SEC.max;
  return true;
}

/** Phrases en français : format autre que 9:16, durée hors limites (Facebook). Aucune phrase si tout est conforme ou inconnu. */
export function alertesReel(d: DescriptionReel): string[] {
  if (!estReseauReel(d.reseau) || d.type !== "video") return [];
  const phrases: string[] = [];
  if (d.ratio && d.ratio !== RATIO_REEL) {
    phrases.push(`${nom(d.reseau)} : cette vidéo est en ${d.ratio}. Un Reel est vertical (${RATIO_REEL}) : elle ne sera pas présentée comme un Reel. Rien n'est bloqué.`);
  }
  if (d.reseau === "facebook" && dureeConnue(d.dureeSec) && (d.dureeSec < REEL_FACEBOOK_DUREE_SEC.min || d.dureeSec > REEL_FACEBOOK_DUREE_SEC.max)) {
    phrases.push(`Facebook : un Reel dure de ${REEL_FACEBOOK_DUREE_SEC.min} à ${REEL_FACEBOOK_DUREE_SEC.max} s, cette vidéo dure ${Math.round(d.dureeSec)} s : elle ne sera pas présentée comme un Reel. Rien n'est bloqué.`);
  }
  return phrases;
}

/** Ratio d'une vidéo à partir de ses formats produits : 9:16 s'il y est, sinon le premier ; vide : inconnu. */
export function ratioDeVideo(ratios: readonly string[] | undefined | null): string | undefined {
  if (!ratios || ratios.length === 0) return undefined;
  return ratios.includes(RATIO_REEL) ? RATIO_REEL : ratios[0];
}
