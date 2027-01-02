/**
 * X-36 : « ajoute le mot … à ma liste » dit au chat. PUR : aucun appel, aucun dépôt. La demande ENTIÈRE seulement ;
 * le mot est rendu tel qu'écrit (le refus d'un mot trop long ou en trop est celui de la liste).
 */
const LISTE = "(?:ma liste(?: de mots)?|mes mots)";
const AJOUTER = new RegExp(`^(?:ajoute[rz]?|mets?|mettez) (?:le mot )?(.+?) (?:à|a|dans) ${LISTE}$`, "i");
const RETIRER = new RegExp(`^(?:retire[rz]?|enlève|enleve[rz]?|supprime[rz]?) (?:le mot )?(.+?) (?:de|dans) ${LISTE}$`, "i");

export function ordreMot(demande: string): { geste: "ajouter" | "retirer"; mot: string } | null {
  if (/\?[\s!.]*$/.test(demande)) return null;
  const lue = demande.replace(/[.!\s]+$/g, "").replace(/\s+/g, " ").trim();
  for (const [geste, motif] of [["ajouter", AJOUTER], ["retirer", RETIRER]] as const) {
    const mot = motif.exec(lue)?.[1].replace(/^[«"“]\s*|\s*[»"”]$/g, "").trim();
    if (mot) return { geste, mot };
  }
  return null;
}
