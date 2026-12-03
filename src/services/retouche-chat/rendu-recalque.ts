/**
 * RENDU PARTIEL PAR CHAT — AVOCAT, pièce 1 (fiche RENDU-PARTIEL-CHAT-AVOCAT) : construire les demandes de rendu
 * « recalque » (GRATUIT) d'une version avocat retouchée. Rien n'est soumis, rien n'est branché.
 *
 * Une demande par format d'image demandé : `demandeComposition(..., "recalque", ...)` repose les seuls calques de texte
 * (encadré, incrustations, sous-titres) sur l'image sans texte DÉJÀ fabriquée de ce format (`base.masters[ratio]`) : ni
 * la voix, ni le visage, ni les illustrations ne sont refaits, le coût est nul. Le plan de scènes de la retouche est
 * ensuite posé dans `demande.parametres.texte.planScenes`, le champ que la composition de texte sait déjà dessiner
 * (`briques/composition/scene.ts`, propriétés de texte) — donc sans rien changer au moteur avocat.
 *
 * Le plan de scènes est dressé pour le cadre 1080 × 1920 : seul le format 9:16 peut le recevoir ; tout autre ratio est
 * refusé par une erreur claire, AVANT toute construction (aucune demande à moitié faite, aucune adresse signée).
 * L'image sans texte absente (format jamais fabriqué, ou refait depuis) n'est PAS rattrapée : l'erreur de
 * `demandeComposition` remonte telle quelle, avec sa phrase pour Will.
 *
 * ÉTEINT : aucun appelant, aucun réglage lu, aucune soumission, aucun appel réseau (le rendu et les signatures sont
 * injectés par les outils : des doubles dans les tests, le vrai studio au moment du branchement).
 */
import { demandeComposition, type BaseComposition, type OutilsMontage } from "@/briques/composition/montage";
import { DIMENSIONS_SCENE, type ParametresDemandeComposition } from "@/briques/composition/scene";
import type { PlanValide } from "@/briques/plan-scenes/schema";
import type { AlerteQualite, CommandeFabrication, Ratio } from "@/domaine/types";
import { ErreurRendu } from "@/fournisseurs/rendu/client";
import type { DemandeRendu } from "@/fournisseurs/types";

/** Le seul format d'image que le plan de scènes (1080 × 1920) peut recevoir. */
const RATIO_PLAN: Ratio = "9:16";
/** Cadre du plan de scènes : la source du double de la composition (`SOURCE_DOUBLE`), en dur dans `plan-scenes`. */
const CADRE_PLAN = DIMENSIONS_SCENE["9:16"];

/** Refus d'un format d'image qui ne peut pas recevoir le plan (phrase pour Will, jamais de code ni de texte brut). */
function refusDuPlan(ratio: Ratio): ErreurRendu {
  return new ErreurRendu({
    code: "refuse",
    reessayable: false,
    message: `Le plan de scènes est dressé en ${CADRE_PLAN.largeur} × ${CADRE_PLAN.hauteur} : seul le format ${RATIO_PLAN} peut le recevoir (format demandé : ${ratio}).`,
  });
}

/**
 * Une demande de recalque (gratuite) par format d'image : `demande` est prête à être soumise par l'appelant, le plan de
 * scènes de la retouche est déjà posé dans ses paramètres de texte, et `alertes` sont celles de la composition.
 */
export async function demandesRecalque(
  c: CommandeFabrication,
  ratios: Ratio[],
  base: BaseComposition,
  plan: PlanValide,
  idBase: string,
  outils: OutilsMontage,
): Promise<{ ratio: Ratio; demande: DemandeRendu; alertes: AlerteQualite[] }[]> {
  // Cadre du plan fixe : on refuse AVANT la première demande (aucune adresse signée, aucun travail à moitié fait).
  const horsCadre = ratios.find((r) => r !== RATIO_PLAN);
  if (horsCadre) throw refusDuPlan(horsCadre);

  const demandes: { ratio: Ratio; demande: DemandeRendu; alertes: AlerteQualite[] }[] = [];
  for (const ratio of ratios) {
    // L'image sans texte absente lève ici, telle quelle : rien n'est rattrapé (l'appelant décide quoi en dire).
    const { demande, alertes } = await demandeComposition(c, ratio, base, "recalque", idBase, outils);
    // Pose du plan APRÈS la construction : c'est le champ de texte de la demande de recalque (même type que le champ).
    const p = demande.parametres as unknown as Extract<ParametresDemandeComposition, { mode: "recalque" }>;
    p.texte.planScenes = plan;
    demandes.push({ ratio, demande, alertes });
  }
  return demandes;
}
