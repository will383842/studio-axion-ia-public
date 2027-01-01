/**
 * Dosage de l'animation (X3-05) : cartes automatiques du face caméra selon le cran. PUR : aucun réseau, aucune date,
 * aucun hasard. Les retraits du cran s'ajoutent à ceux de Williams (`cartesAutoRetirees`, `cartes-video.ts`) : les
 * cartes demandées au monteur ne sont jamais touchées, et les sous-titres non plus.
 */
import { choisirDansBudget, type CandidatAnimation } from "@/briques/dosage-motion/budgets";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { niveauDeLaCommande } from "@/domaine/facecam-style/niveau-animation";
import type { CommandeFabrication } from "@/domaine/types";
import { cartesPosees, type EntreeHabillageFacecam } from "./habillage";

/** Ce qu'il faut savoir d'une carte automatique : son identifiant stable et son sort. */
export interface CarteVueDosage {
  idStable: string;
  etat: string;
}

/** Identifiants à retirer : toutes en `aucun`, une sur deux en `sobre` (la 2e, la 4e…), aucune sinon. */
export function cartesAutoSelonDosage(cran: DosageMotion, cartesVues: readonly CarteVueDosage[]): string[] {
  const vives = cartesVues.filter((v) => v.etat === "posee");
  if (cran === "aucun") return vives.map((v) => v.idStable);
  if (cran === "sobre") return vives.filter((_, i) => i % 2 === 1).map((v) => v.idStable);
  return [];
}

type EntreeCartes = Pick<EntreeHabillageFacecam, "cartes" | "cartesAuto" | "occupes" | "mots" | "dureeSec" | "memoireCartes">;

/**
 * `cartesAutoRetirees` de Williams + retraits du cran. Sans cran, en équilibre et en dynamique : la MÊME liste, rendue
 * telle quelle (aucun calcul de plus). Avec `budget` (D-05, réglage du style), c'est le niveau qui décide, pas le cran ;
 * « aucun » garde le chemin d'aujourd'hui.
 */
export function retireesAvecDosage(cran: DosageMotion | undefined, retirees: string[], entree: EntreeCartes, budget?: { niveau: DosageMotion }): string[] {
  if (budget) {
    if (budget.niveau !== "aucun") return retireesDuBudget(budget.niveau, retirees, entree);
    cran = "aucun";
  }
  if (cran !== "aucun" && cran !== "sobre") return retirees;
  const { vues } = cartesPosees({ ...entree, cartesAutoRetirees: retirees });
  // En `aucun`, les cartes masquées sont retirées aussi : aucune ne réapparaît une fois sa voisine partie.
  const retrait = cran === "aucun" ? vues.filter((v) => v.etat !== "retiree").map((v) => v.idStable) : cartesAutoSelonDosage(cran, vues);
  return [...new Set([...retirees, ...retrait])];
}

/**
 * Cartes automatiques hors budget. Les cartes masquées sont retirées aussi, pour qu'aucune ne réapparaisse une fois sa
 * voisine partie. Écart accepté : une carte automatique part en « moitié haute » et ne compte pas en plein écran, même
 * si elle y passe ensuite faute de place.
 */
function retireesDuBudget(niveau: DosageMotion, retirees: string[], entree: EntreeCartes): string[] {
  const { vues } = cartesPosees({ ...entree, cartesAutoRetirees: retirees });
  const candidats = vues
    .filter((v) => v.etat === "posee")
    .map((v) => ({ id: v.idStable, debutSec: v.debutSec, finSec: v.finSec, titre: v.modele === "titre" || v.modele === "titre-plein-ecran" }));
  const monteur: CandidatAnimation[] = (entree.cartes ?? []).map((c) => ({ id: c.id, debutSec: c.debutSec, finSec: c.finSec, pleinEcran: !c.miseEnPage && c.disposition === "plein-ecran" }));
  const gardees = new Set(choisirDansBudget(candidats, niveau, entree.dureeSec, monteur).gardes.map((c) => c.id));
  const retrait = vues.filter((v) => v.etat !== "retiree" && !gardees.has(v.idStable)).map((v) => v.idStable);
  return retrait.length ? [...new Set([...retirees, ...retrait])] : retirees;
}

/** Budget d'animation de la commande : seulement si le style allume `animation.parMinute` (absent = comme avant). */
export function budgetDuStyle(c: CommandeFabrication): { niveau: DosageMotion } | undefined {
  return c.styles?.styleVerrouille?.animation?.parMinute === true ? { niveau: niveauDeLaCommande(c) } : undefined;
}
