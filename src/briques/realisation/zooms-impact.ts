/**
 * Fiche 13 du plan des effets V4 (#4) : ZOOM D'IMPACT calé sur les mots forts. PUR et non branché : aucun réseau,
 * aucune horloge, aucun `Math.random` — la liste rendue ne dépend que des arguments.
 *
 * Un mot fort (`motsForts`, déjà filtré en amont par `estMotImportant`) reçoit un zoom d'impact : c'est le punch-in de
 * `zooms.ts`, appliqué ensuite par `appliquerZooms` à la seule taille `ZOOM_TAILLE` (115 %, plafond du pilote du
 * 25/11 : jamais plus). Trois gardes :
 *  - durée : un zoom tient au moins `ZOOM_MIN_SEC` (2 s) ; près de la fin de la vidéo, son début recule plutôt que de
 *    mordre sur la fin, pour que le mot fort reste couvert ;
 *  - plan large : jamais deux zooms de suite sans un plan large entre eux (`PLAN_LARGE_MIN_SEC`) — le plan qui suit un
 *    zoom repasse à 100 % (`zooms.ts`), il faut donc lui laisser la place de tenir ;
 *  - densité : un zoom au plus toutes les `DENSITE_IMPACT_SEC` secondes (dynamique 1 / 8 s, standard 1 / 15 s, sobre
 *    1 / 30 s ; « aucun » : aucun zoom).
 * Les zooms rendus ne se chevauchent jamais et restent dans [0, dureeSec].
 */
import { ZOOM_MIN_SEC, type ZoomDemande } from "./zooms";

/** Éteint : rien ne branche cette pièce. Seul `true` (lu par un interrupteur) l'allumerait. */
export const ZOOMS_IMPACT_ACTIF = false;

/**
 * Niveau du chef d'orchestre du rythme (« aucun » = rien), même vocabulaire que `NiveauRythme` / `NiveauEffectif`.
 * Un niveau inconnu retombe sur « standard » (voir `densiteSec`).
 */
export type NiveauCamera = "aucun" | "sobre" | "standard" | "dynamique";

/** Densité d'un zoom d'impact : une seconde au moins entre deux départs ; `null` : aucun zoom à ce niveau. */
export const DENSITE_IMPACT_SEC: Readonly<Record<NiveauCamera, number | null>> = {
  aucun: null,
  sobre: 30,
  standard: 15,
  dynamique: 8,
};

/** Durée minimale du plan large laissé entre deux zooms (le plan le plus court du rythme dynamique). */
export const PLAN_LARGE_MIN_SEC = 1.5;

const arrondi = (x: number) => +x.toFixed(3);

/**
 * Densité du niveau : « aucun » (et tout niveau absent ou inconnu) n'a pas de zoom ; un niveau inconnu vaut
 * « standard ». `Object.hasOwn` est indispensable : sans lui, une clé héritée d'`Object.prototype` (« toString »,
 * « __proto__ », « constructor »…) serait lue comme une densité.
 */
function densiteSec(niveau: NiveauCamera): number | null {
  return Object.hasOwn(DENSITE_IMPACT_SEC, niveau) ? DENSITE_IMPACT_SEC[niveau] : DENSITE_IMPACT_SEC.standard;
}

/** Intervalle d'un mot fort, ramené dans la vidéo et dans le bon ordre ; `null` si l'entrée est inutilisable. */
function motUtilisable(m: { debutSec: number; finSec: number } | null | undefined, dureeSec: number): { debutSec: number; finSec: number } | null {
  if (!m || !Number.isFinite(m.debutSec) || !Number.isFinite(m.finSec)) return null;
  const debutSec = Math.max(0, m.debutSec);
  const finSec = Math.max(debutSec, m.finSec);
  // Un mot qui commence à la fin (ou après) ne laisse aucune place à un zoom.
  return debutSec < dureeSec - 1e-9 ? { debutSec, finSec } : null;
}

/**
 * Zooms d'impact demandés au monteur pour les mots forts, au niveau `niveau`, sur une vidéo de `dureeSec`.
 *
 * Un zoom par mot fort retenu, dans l'ordre des mots : durée `ZOOM_MIN_SEC` au moins, jamais plus de `ZOOM_TAILLE`
 * (115 %) une fois appliqué par `appliquerZooms`, un plan large de `PLAN_LARGE_MIN_SEC` au moins entre deux zooms, et
 * la densité du niveau. Une vidéo plus courte que `ZOOM_MIN_SEC` ne reçoit aucun zoom.
 */
export function zoomsImpact(
  motsForts: readonly { debutSec: number; finSec: number }[],
  niveau: NiveauCamera,
  dureeSec: number,
): ZoomDemande[] {
  const duree = Number.isFinite(dureeSec) ? Math.max(0, dureeSec) : 0;
  if (duree < ZOOM_MIN_SEC) return []; // trop court pour un zoom d'impact
  const ecart = densiteSec(niveau);
  if (ecart === null) return []; // niveau « aucun » : aucun zoom
  const liste: readonly { debutSec: number; finSec: number }[] = Array.isArray(motsForts) ? motsForts : [];
  const candidats = liste
    .map((m) => motUtilisable(m, duree))
    .filter((m): m is { debutSec: number; finSec: number } => m !== null)
    .sort((a, b) => a.debutSec - b.debutSec);

  const zooms: ZoomDemande[] = [];
  for (const m of candidats) {
    // Le zoom tient au moins ZOOM_MIN_SEC : son début recule plutôt que de mordre sur la fin de la vidéo.
    const debutSec = arrondi(Math.min(m.debutSec, duree - ZOOM_MIN_SEC));
    const finSec = arrondi(Math.min(duree, Math.max(m.finSec, debutSec + ZOOM_MIN_SEC)));
    const dernier = zooms[zooms.length - 1];
    if (dernier) {
      if (debutSec < dernier.finSec + PLAN_LARGE_MIN_SEC - 1e-9) continue; // pas de plan large entre les deux
      if (debutSec < dernier.debutSec + ecart - 1e-9) continue; // densité du niveau
    }
    zooms.push({ debutSec, finSec });
  }
  return zooms;
}
