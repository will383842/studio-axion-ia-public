/**
 * ZONE DU TEXTE (fiche C-14). PUR : importable côté client et côté serveur. La seule source qui dit où un texte peut
 * aller dans l'image : la zone des sorties (`sorties.ts`), élargie par une valeur prudente là où on en tient une.
 * En pourcentages de l'image, comme le registre des réseaux. Les autres générateurs continuent de lire leurs zones.
 */
import type { IdReseau, Ratio } from "@/domaine/types";
import type { ZoneProtegee } from "./index";
import { zoneSure } from "./sorties";

export interface ZoneTexte extends ZoneProtegee {
  source: string;
  releveLe: string;
}

/** Vertical seulement, pour l'instant : le bas du texte reste à 65 % de la hauteur. */
export const ZONE_TEXTE_PRUDENTE: Partial<Record<Ratio, ZoneTexte>> = Object.freeze({
  "9:16": Object.freeze({
    haut: 14,
    droite: 18,
    bas: 35,
    gauche: 6,
    source: "guide Meta des Reels : 35 % si sponsorisé, déjà cité dans le registre (`src/reseaux/index.ts`) ; gabarits officiels à relever",
    releveLe: "2027-01-01",
  }),
});

/** Union, bord par bord, de la zone des sorties et de la valeur prudente du format. */
export function zoneTexte(ratio: Ratio, reseaux: readonly IdReseau[] = []): ZoneTexte {
  const z = zoneSure(ratio, reseaux);
  const p = ZONE_TEXTE_PRUDENTE[ratio];
  if (!p) return { ...z, source: "registre des réseaux (`zoneSure`, `src/reseaux/sorties.ts`)", releveLe: "2027-01-01" };
  return { haut: Math.max(z.haut, p.haut), droite: Math.max(z.droite, p.droite), bas: Math.max(z.bas, p.bas), gauche: Math.max(z.gauche, p.gauche), source: p.source, releveLe: p.releveLe };
}
