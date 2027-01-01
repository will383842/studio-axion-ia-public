/** D-15 : les défauts que le CODE mesure sans lire de pixels. PUR. */
import type { ControleFormat, TypeDefautFormat } from "@/briques/formats-facecam/controle";
import type { ElementRelu } from "./relecture-deux-passes";

export type DefautMesure = "visage-couvert" | "sous-titres-sur-visage" | "hors-cadre" | "lecture-trop-courte";

/** Temps de lecture voulu par mot affiché. */
export const LECTURE_SEC_PAR_MOT = 0.3;

/** Défauts du contrôle de format (relu, jamais recalculé) qui nous concernent ; `carte` : ils visent l'élément posé. */
const DU_FORMAT: Partial<Record<TypeDefautFormat, { defaut: DefautMesure; carte: boolean }>> = {
  "carte-sur-visage": { defaut: "visage-couvert", carte: true },
  "carte-hors-image": { defaut: "hors-cadre", carte: true },
  "sous-titres-sur-visage": { defaut: "sous-titres-sur-visage", carte: false },
  "sous-titres-hors-zone": { defaut: "hors-cadre", carte: false },
  "sous-titres-hors-colonne": { defaut: "hors-cadre", carte: false },
};

const nombreDeMots = (textes: string[]) => textes.join(" ").split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;
const milieu = (x: { debutSec: number; finSec: number }) => +((x.debutSec + x.finSec) / 2).toFixed(3);

export function mesurer(x: { elements: readonly ElementRelu[]; visageCache: readonly { elementId: string }[]; format: ControleFormat | null }): { elementId: string | null; defaut: DefautMesure; instantSec: number }[] {
  const r: { elementId: string | null; defaut: DefautMesure; instantSec: number }[] = [];
  for (const id of new Set(x.visageCache.map((v) => v.elementId))) {
    const e = x.elements.find((y) => y.id === id);
    r.push({ elementId: id, defaut: "visage-couvert", instantSec: e ? milieu(e) : 0 });
  }
  for (const d of x.format?.defauts ?? []) {
    const regle = DU_FORMAT[d.type];
    if (!regle) continue;
    const e = regle.carte ? x.elements.find((y) => Math.min(y.finSec, d.finSec) - Math.max(y.debutSec, d.debutSec) > 1e-3) : undefined;
    r.push({ elementId: e?.id ?? null, defaut: regle.defaut, instantSec: milieu(d) });
  }
  for (const e of x.elements) {
    if (e.finSec - e.debutSec + 1e-3 < LECTURE_SEC_PAR_MOT * nombreDeMots(e.textes)) r.push({ elementId: e.id, defaut: "lecture-trop-courte", instantSec: milieu(e) });
  }
  return r;
}
