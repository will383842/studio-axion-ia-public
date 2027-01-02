/**
 * QUAND L'ANIMATION ÉCHOUE (fiche A-10c). PUR : ni réseau, ni horloge, ni base.
 * Appelée par `animation.ts`.
 * Ce que la fonction ne fait pas : aucun plan, aucune attente réelle ; elle dit seulement QUOI faire.
 * La règle : aucune cause n'arrête la vidéo.
 */
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { PHRASE_REALISATEUR_PANNE, PHRASE_REALISATEUR_REFUSE } from "../montage-facecam-animee/realisateur";
import { PHRASES_PISTE } from "./piste-animable";

export type CauseRepli =
  | "plan-refuse" // les contrôles ont refusé le plan de Claude
  | "credit-epuise" // crédit ou plafond Claude atteint
  | "claude-indisponible" // Claude n'a pas répondu
  | "service-en-panne" // le conteneur de rendu ne répond pas, ou panne réessayable
  | "rendu-impossible" // le rendu a répondu non, ou échec définitif
  | "sans-plaquette" // rien à animer : vidéo trop courte ou muette
  | "format-non-anime" // autre format que 9:16, jusqu'à A-10b
  | "cadence" // vidéo à 25 images par seconde : les animations en exigent 30 (A-09a)
  | "couleurs-inconnues" // couleurs de la prise non reconnues (A-12)
  | "sens" // piste pas dans le sens du format (A-12)
  | "inconnue";

export type NiveauAnime = Exclude<DosageMotion, "aucun">;

export type SuiteRepli =
  /** Plan par les règles, sans appel payant. Le niveau demandé est gardé : la densité se règle à part (D-05). */
  | { suite: "regles"; niveau: NiveauAnime; phrase: string }
  | { suite: "attendre"; delaiSec: number; phrase: string }
  /** La vidéo sort telle que montée. */
  | { suite: "sans-animation"; phrase: string };

export const ATTENTES_PANNE_SEC = [60, 180, 600] as const;

export const PHRASES_REPLI: Record<"creditEpuise" | "renduImpossible" | "servicePanne" | "sansPlaquette" | "formatNonAnime" | "cadence" | "attente", string> = {
  creditEpuise: "Claude n'est pas disponible en ce moment : j'ai fait une mise en scène simple. Vous pourrez relancer plus tard pour la version complète.",
  attente: "Le service d'animation ne répond pas : nouvel essai dans quelques minutes.",
  servicePanne: "Le service d'animation ne répond pas : votre vidéo sort sans animation. Vous pourrez relancer plus tard.",
  renduImpossible: "Les animations n'ont pas pu être dessinées : votre vidéo sort sans animation.",
  sansPlaquette: "Rien à animer dans cette vidéo : elle sort sans animation.",
  formatNonAnime: "Les animations n'existent pas encore dans ce format : cette vidéo sort sans animation.",
  cadence: "Cette vidéo est à 25 images par seconde : les animations en demandent 30. Elle sort sans animation.",
};

const sans = (phrase: string): SuiteRepli => ({ suite: "sans-animation", phrase });

/** `essais` : ceux DÉJÀ faits pour cette cause ; non fini ou négatif : 0. */
export function choisirRepli(cause: unknown, niveau: NiveauAnime, essais: number): SuiteRepli {
  switch (cause) {
    case "plan-refuse":
      return { suite: "regles", niveau, phrase: PHRASE_REALISATEUR_REFUSE };
    case "claude-indisponible":
      return { suite: "regles", niveau, phrase: PHRASE_REALISATEUR_PANNE };
    case "credit-epuise":
      return { suite: "regles", niveau, phrase: PHRASES_REPLI.creditEpuise };
    case "service-en-panne": {
      const faits = Number.isFinite(essais) && essais > 0 ? Math.floor(essais) : 0;
      const delaiSec = ATTENTES_PANNE_SEC[faits];
      return delaiSec === undefined ? sans(PHRASES_REPLI.servicePanne) : { suite: "attendre", delaiSec, phrase: PHRASES_REPLI.attente };
    }
    case "sans-plaquette":
      return sans(PHRASES_REPLI.sansPlaquette);
    case "format-non-anime":
      return sans(PHRASES_REPLI.formatNonAnime);
    case "cadence":
      return sans(PHRASES_REPLI.cadence);
    case "couleurs-inconnues":
    case "sens":
      return sans(PHRASES_PISTE[cause]);
    default:
      return sans(PHRASES_REPLI.renduImpossible);
  }
}
