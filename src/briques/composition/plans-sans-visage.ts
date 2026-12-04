/**
 * C11-C1 : la liste des plans sans visage d'une vidéo, pour la pièce « mode carte ».
 * Un plan sans visage est un plan d'ILLUSTRATION qui ne chevauche AUCUN passage où un visage est à l'écran :
 * un plan double, un écran partagé, une mise en page ou un multicaméra n'en fait jamais partie, et un plan
 * qui touche un passage avec visage (même d'un centième de seconde) est écarté EN ENTIER.
 * Fonction PURE : aucun import, aucun réglage, aucune horloge, aucune entrée modifiée. Aucun appelant :
 * la pièce reste éteinte tant que le branchement au rendu (autre fiche) n'est pas fait.
 */

/** Bornes d'un plan ou d'un passage, en secondes. */
export interface BornesSec {
  debutSec: number;
  finSec: number;
}

/** Un plan de la commande : `type` distingue le plan double (visage) de l'illustration. */
export interface PlanSansVisageEntree extends BornesSec {
  type: "double" | "illustration";
}

/** Deux plages se chevauchent si elles se recouvrent sur une durée > 0 ; se toucher au bord n'est pas chevaucher. */
function chevauche(a: BornesSec, b: BornesSec): boolean {
  return a.debutSec < b.finSec && b.debutSec < a.finSec;
}

/**
 * Garde les plans d'illustration qui ne chevauchent aucun passage avec visage.
 * Durée nulle ou négative : écartée. `passagesAvecVisage` absente : toutes les illustrations valides sont gardées.
 * Renvoie des bornes neuves (`debutSec`, `finSec`), dans l'ordre d'entrée.
 */
export function plansSansVisage(
  plans: readonly PlanSansVisageEntree[],
  passagesAvecVisage: readonly BornesSec[] = [],
): BornesSec[] {
  const sortie: BornesSec[] = [];
  for (const p of plans) {
    if (p.type !== "illustration") continue;
    if (!(p.finSec > p.debutSec)) continue;
    if (passagesAvecVisage.some((v) => chevauche(p, v))) continue;
    sortie.push({ debutSec: p.debutSec, finSec: p.finSec });
  }
  return sortie;
}
