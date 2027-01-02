/**
 * A-12 : la piste d'une prise peut-elle recevoir des animations ? PUR. Dans le doute (champ absent, taille inconnue),
 * on anime. Le champ `hdr` de la passe n'est jamais lu : il décrit la prise, pas la piste rendue.
 */
import { DIMENSIONS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";

export interface SourceDeLaPrise {
  conversion: "" | "hlg" | "pq" | "bt2020";
  dolbyVision: number;
  rotation: number;
}

export type RaisonNonAnimable = "couleurs-inconnues" | "sens";

const CONVERSIONS: readonly unknown[] = ["", "hlg", "pq", "bt2020"];

/** `null` : ancien aligneur ou réponse mal formée, on ne sait pas. */
export function sourceDeLaPasse(resultat: unknown): SourceDeLaPrise | null {
  const s = (resultat as { source?: Partial<Record<keyof SourceDeLaPrise, unknown>> } | null | undefined)?.source;
  if (!s || !CONVERSIONS.includes(s.conversion) || !Number.isFinite(s.dolbyVision) || !Number.isFinite(s.rotation)) return null;
  return { conversion: s.conversion as SourceDeLaPrise["conversion"], dolbyVision: s.dolbyVision as number, rotation: s.rotation as number };
}

export function pisteAnimable(x: { source: SourceDeLaPrise | null; piste: { largeur?: number; hauteur?: number }; ratio: RatioFacecam }): { ok: true } | { ok: false; raison: RaisonNonAnimable } {
  // Dolby Vision sans transfert lisible : la passe laisse l'image telle quelle, verte et violette.
  if (x.source && x.source.dolbyVision > 0 && x.source.conversion === "") return { ok: false, raison: "couleurs-inconnues" };
  const attendu = DIMENSIONS_FACECAM[x.ratio];
  const { largeur, hauteur } = x.piste;
  if (largeur !== undefined && hauteur !== undefined && (largeur !== attendu.largeur || hauteur !== attendu.hauteur)) return { ok: false, raison: "sens" };
  return { ok: true };
}

export const PHRASES_PISTE: Record<RaisonNonAnimable, string> = {
  "couleurs-inconnues": "Les couleurs de cette prise ne sont pas reconnues : votre vidéo sort sans animation.",
  sens: "L'image de cette prise n'est pas dans le sens du format : votre vidéo sort sans animation.",
};
