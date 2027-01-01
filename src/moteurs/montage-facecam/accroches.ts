/**
 * ACCROCHES de la chaîne face caméra (X-02) : des emplacements où brancher une étape sans réécrire `chaine.ts`. Une
 * étape s'écrit dans son propre fichier, puis se branche ici par une ligne d'import et une ligne dans `ACCROCHES`.
 * Toutes les listes vides, ou des accroches dont le réglage est éteint : la chaîne est inchangée.
 *
 * La chaîne est rappelée à chaque tour de la boucle de fond : une accroche est rappelée tant que la condition de son
 * emplacement est vraie (et peut l'être de nouveau après une relecture ou une retouche). Elle DOIT être sans effet la
 * seconde fois (marque dans l'état, travail déjà soumis…). Elle reçoit l'état du tour et peut le modifier ; tout champ
 * ajouté à `EtatChaine` reste facultatif. Une erreur levée remonte telle quelle, comme celle d'une étape de la chaîne.
 */
import type { CommandeFabrication } from "@/domaine/types";
import type { ContexteChaine, DependancesChaine, EtatChaine } from "./chaine";
import { bilanDeLaChaine } from "./controle-fin";
import { arreterSiDisquePlein } from "./place-disque";

export type NomAccroche = "apresMiseEnTexte" | "apresCoupes" | "apresSon" | "apresImage" | "apresCadrage" | "apresHabillage" | "avantControle";

export interface ContexteAccroche {
  etat: EtatChaine;
  /** La commande avec ses entrées EFFECTIVES (celles que la chaîne utilise à ce moment). */
  commande: CommandeFabrication;
  deps: DependancesChaine;
  ctx: ContexteChaine;
}

/** `attendre` : la chaîne rend l'état tout de suite, non fini ; les étapes suivantes reprennent au tour suivant. */
export type Accroche = (x: ContexteAccroche) => Promise<"continuer" | "attendre">;

export const ACCROCHES: Record<NomAccroche, readonly Accroche[]> = {
  /** La transcription est terminée ou ratée ; avant les coupes. */
  apresMiseEnTexte: [arreterSiDisquePlein],
  /** Les coupes sont posées ; avant le monteur. */
  apresCoupes: [],
  /** Le son est terminé. */
  apresSon: [],
  /** L'image est prête et les plans posés ; avant le cadrage. */
  apresImage: [],
  /** Le cadrage est terminé ; avant le calage des mots. */
  apresCadrage: [],
  /** L'habillage est réglé (fait, abandonné, ou non branché) ; avant les autres formats. */
  apresHabillage: [],
  /** L'habillage et les autres formats sont réglés ; juste avant la relecture. */
  avantControle: [controleDeFin],
};

/**
 * A-13 : contrôle de fin, réglage `facecam.controleCommun` éteint par défaut. Recalculé à chaque passage ; un réglage
 * ou un calcul en erreur ne retient jamais la vidéo (pas de bilan, les coches d'avant).
 */
async function controleDeFin({ etat, commande, deps }: ContexteAccroche): Promise<"continuer"> {
  // Un bilan d'un passage précédent ne fixe jamais les coches : réglage coupé ou illisible, il n'y en a plus.
  delete etat.controleFin;
  try {
    if ((await deps.controleCommun?.()) === true) etat.controleFin = bilanDeLaChaine(etat, { sousTitresDemandes: commande.briques["sous-titres"] !== false });
  } catch (e) {
    console.warn("[facecam] contrôle de fin impossible :", e instanceof Error ? e.message : e);
  }
  return "continuer";
}

/** Exécute les accroches d'un emplacement dans l'ordre ; s'arrête à la première qui rend `attendre`. */
export async function passerAccroches(nom: NomAccroche, contexte: ContexteAccroche): Promise<"continuer" | "attendre"> {
  for (const accroche of ACCROCHES[nom]) if ((await accroche(contexte)) === "attendre") return "attendre";
  return "continuer";
}

/** Étapes facultatives permises pour la vidéo : toutes, aujourd'hui (X-16 remplira ce choix). */
export function etapesOptionnellesPermises(): { decor: boolean; effetsRealistes: boolean; logoRecolore: boolean } {
  return { decor: true, effetsRealistes: true, logoRecolore: true };
}
