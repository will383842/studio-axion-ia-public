/**
 * D-16c, étapes 1 à 3 : les phrases dites au chat sur la scène inventée, et ce que son écran montre. PUR : aucun appel,
 * aucun réglage. La phrase ENTIÈRE est comprise, ou `null` (Claude décide). Personne ne l'appelle encore.
 *
 * « proposer » ne cherche rien : l'appelant répond où est le bouton.
 */

export type OrdreScene = { type: "proposer" } | { type: "retirer" } | { dire: string };

export type EtatScene = "aucune" | "en-attente" | "posee" | "refusee" | "rien" | "echec" | "perimee";
/** Ce que l'écran reçoit : des adresses signées et courtes, aucune clé de stockage. */
export interface VueScene {
  etat: EtatScene;
  id?: string;
  raison?: string;
  debutSec?: number;
  finSec?: number;
  remplace?: boolean;
  images?: string[];
}

const PAS_POSSIBLE = "Pas encore possible : je peux l'enlever, ou en inventer une autre.";

const simplifier = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’-]/g, " ")
    .replace(/[\s,]*\bs il (te|vous) plait\b/g, "")
    .replace(/\s*[.!?]+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

const LA_SCENE = "(?:la|cette|ma) scene(?: inventee)?";
const PROPOSER = /^(?:(?:invente|inventez|propose|proposez|cree|creez)(?: moi| nous)? )?(?:une )(?:autre )?scene(?: inventee)?$/;
const RETIRER = new RegExp(`^(?:enleve|enlevez|retire|retirez|supprime|supprimez) ${LA_SCENE}$`);
const RETOUCHER = [
  new RegExp(`^(?:change|changez|modifie|modifiez)(?: les couleurs| la couleur| le texte| les mots| la taille| la place)? de ${LA_SCENE}$`),
  new RegExp(`^(?:agrandis|agrandissez|reduis|reduisez|deplace|deplacez) ${LA_SCENE}(?: (?:a gauche|a droite|en haut|en bas))?$`),
  new RegExp(`^(?:mets|mettez) (?:la|${LA_SCENE}) (?:a gauche|a droite|en haut|en bas)$`),
];

/** Des mots entre guillemets sont un texte à écrire : jamais un ordre pour la scène. */
export function ordreScene(demande: string): OrdreScene | null {
  if (/[«»"“”]/.test(demande)) return null;
  const phrase = simplifier(demande);
  // « une autre scène » seule, ou un verbe puis « une (autre) scène ».
  if (PROPOSER.test(phrase)) return { type: "proposer" };
  if (RETIRER.test(phrase)) return { type: "retirer" };
  return RETOUCHER.some((r) => r.test(phrase)) ? { dire: PAS_POSSIBLE } : null;
}
