/**
 * Signal ORANGE d'une entrée qui reste « à valider » parce qu'un contrôle a refusé la validation automatique (Z2).
 * PUR : jetons du thème seulement (jamais d'hexadécimal ni de bleu), raisons en français déjà écrites par le contrôle.
 */
import type { ControleValidationAuto } from "./validation-auto";

export const CLASSES_SIGNAL_A_VALIDER = "border-orange/40 bg-orange-doux text-orange-vif";

export interface SignalAValider {
  classes: string;
  phrase: string;
}

/** `null` quand tous les contrôles passent (l'entrée se valide seule) ; sinon le signal orange et la raison lisible. */
export function signalAValider(controle: ControleValidationAuto): SignalAValider | null {
  if (controle.ok) return null;
  return { classes: CLASSES_SIGNAL_A_VALIDER, phrase: `Reste à valider : ${controle.raisons.join(" ")}` };
}
