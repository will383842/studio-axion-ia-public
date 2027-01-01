/** Façade du bloc « coupes et son » : défauts et lecture vivent dans `@/domaine/facecam-style/`. Aucune règle ici. */
import type { StyleVerrouille } from "@/domaine/facecam-style";
import { COUPES_NEUTRES, lire as lireCoupes } from "@/domaine/facecam-style/coupes";
import { lire as lireSon, SON_NEUTRE } from "@/domaine/facecam-style/son";

export interface ReglagesCoupesSon {
  coupes: StyleVerrouille["coupes"];
  son: StyleVerrouille["son"];
}

export const REGLAGES_COUPES_SON_PAR_DEFAUT: ReglagesCoupesSon = { coupes: COUPES_NEUTRES, son: SON_NEUTRE };

/** Toujours complet, ne lève jamais : valeur absente ou inconnue → défaut. */
export function lireReglagesCoupesSon(style: StyleVerrouille | undefined): ReglagesCoupesSon {
  return { coupes: lireCoupes(style?.coupes), son: lireSon(style?.son) };
}
