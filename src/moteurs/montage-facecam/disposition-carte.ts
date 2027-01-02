/**
 * ON VOUS VOIT TOUJOURS (fiche D-08) : une animation qui cache la personne n'est gardée que dans le budget de plein écran
 * du niveau ; sinon elle devient le même objet au-dessus de la tête, ou elle est écartée. PUR : aucun réseau, aucune date,
 * aucun hasard. Personne ne l'appelle encore.
 */
import { BUDGETS_ANIMATION } from "@/briques/dosage-motion/budgets";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { ficheV4 } from "../montage-facecam-animee/realisateur/catalogue-v4";
import { adapterPlaquette } from "./plaquettes-face-camera";

export type Place = "incrustee" | "plein-ecran";

/** Écartée même avec du budget : elle contient une page sombre. */
const TOUJOURS_ECARTEES: readonly string[] = ["rafale-trois-mots"];
const POURCENT = /^(%|pour[\s-]?cent)$/i;

/** « plein-ecran » : tout ce qui cache le visage, les fenêtres comprises. */
export function placeDe(modele: string): Place {
  const fiche = ficheV4(modele);
  return fiche && "couvreVisage" in fiche && fiche.couvreVisage ? "plein-ecran" : "incrustee";
}

/** La même idée, sur le même mot, en objet au-dessus de la tête ; `null` : pas d'équivalent honnête. */
export function versIncrustation(e: ElementV4Plan): ElementV4Plan | null {
  const garde = { debut: e.debut, fin: e.fin, ...(e.motIndex !== undefined ? { motIndex: e.motIndex } : {}) };
  const [premier, second] = e.mots ?? [];
  if (e.id === "EclatChiffre" && e.nombre !== undefined && premier) {
    return POURCENT.test(premier.trim())
      ? { ...garde, id: "JaugePourcentage", nombre: e.nombre, mots: [second ?? premier] }
      : { ...garde, id: "BadgeCompteur", nombre: e.nombre, mots: [premier] };
  }
  if (e.id === "dalle-claquee" && premier) return { ...garde, id: "MotSaute", mots: [premier] };
  return null;
}

/** Plein écrans permis sur la durée : la valeur par minute, au plus proche ; dès 10 s, un maximum non nul vaut au moins 1. */
function pleinsPermis(niveau: DosageMotion, dureeSec: number): number {
  const parMinute = BUDGETS_ANIMATION[niveau].pleinEcranParMinute;
  if (!(parMinute > 0) || !(dureeSec > 0)) return 0;
  const n = Math.round((parMinute * dureeSec) / 60);
  return dureeSec >= 10 ? Math.max(1, n) : n;
}

/**
 * `elements` dans l'ordre d'UTILITÉ : le plein écran va à l'idée la plus utile ; l'ordre est rendu tel quel. `demandees` :
 * demandées par la personne, elles ne changent jamais de place (et comptent dans le budget).
 */
export function disposer(
  elements: readonly ElementV4Plan[],
  x: { niveau: DosageMotion; dureeSec: number; demandees?: ReadonlySet<ElementV4Plan>; mouvementUni?: boolean; suivre?: (rang: number) => void },
): { elements: ElementV4Plan[]; changees: number; ecartees: number } {
  const demandee = (e: ElementV4Plan) => x.demandees?.has(e) === true;
  let libres = pleinsPermis(x.niveau, x.dureeSec) - elements.filter((e) => demandee(e) && placeDe(e.id) === "plein-ecran").length;
  let changees = 0;
  let ecartees = 0;
  const garde = (e: ElementV4Plan, rang: number) => (x.suivre?.(rang), [e]);
  const sortie = elements.flatMap((e, rang) => {
    if (demandee(e)) return garde(e, rang);
    const toujours = TOUJOURS_ECARTEES.includes(e.id);
    if (!toujours && placeDe(e.id) === "incrustee") return garde(e, rang);
    if (!toujours && libres > 0) {
      libres--;
      return garde(e, rang);
    }
    const autre = toujours ? null : versIncrustation(e);
    const adapte = autre && adapterPlaquette(autre, x.dureeSec, x.mouvementUni === true);
    if (!adapte || !("element" in adapte)) {
      ecartees++;
      return [];
    }
    changees++;
    return garde(adapte.element, rang);
  });
  return { elements: sortie, changees, ecartees };
}
