/**
 * X-06 — une vidéo face caméra en attente de son montage repart seule. Règle pure (client et serveur) : délais, codes et
 * phrases affichées.
 */
export interface AttenteMontage {
  /** « refus » : le montage n'est jamais parti. « place » : arrêté faute de place sur le serveur. */
  genre: "refus" | "place";
  varianteId?: string;
  travailId?: string;
  code: string;
  raison: string;
  depuis: string;
  essais: number;
  /** `null` : plus de relance seule. */
  prochain: string | null;
  /** La notification de fin est partie : elle ne repart pas. */
  prevenu?: true;
}

/** Minutes avant le prochain essai, puis le dernier délai à chaque fois. */
export const DELAIS_RELANCE_MIN = [5, 15, 30, 60] as const;
export const DUREE_RELANCE_MAX_H = 48;
/** Refus que rien ne lèvera tout seul. */
export const CODES_SANS_RELANCE: readonly string[] = ["INTROUVABLE", "FORMAT", "SANS_PRISE", "FABRICATION_INDISPONIBLE"];

export function prochainEssai(a: AttenteMontage, maintenantMs: number): string | null {
  if (maintenantMs - Date.parse(a.depuis) >= DUREE_RELANCE_MAX_H * 3_600_000) return null;
  const minutes = DELAIS_RELANCE_MIN[Math.min(a.essais, DELAIS_RELANCE_MIN.length - 1)]!;
  return new Date(maintenantMs + minutes * 60_000).toISOString();
}

/** Aucun montant à l'écran : une raison qui en porte un est remplacée. */
function sansMontant(raison: string): string {
  if (/[€$]|\beuros?\b|\bdollars?\b/i.test(raison)) return "le montage n'est pas possible pour le moment.";
  return /[.!?…]$/.test(raison.trim()) ? raison.trim() : `${raison.trim()}.`;
}

export function phraseRelance(a: AttenteMontage): string {
  if (a.prochain !== null && a.genre === "place") return "Le serveur manque de place. Votre vidéo est gardée, le montage repartira seul.";
  const raison = sansMontant(a.raison);
  if (a.prochain === null) return `${raison} Le montage ne repart plus seul : touchez « Relancer ».`;
  return `Votre vidéo est bien reçue, son montage attend : ${raison} Il partira seul.`;
}
