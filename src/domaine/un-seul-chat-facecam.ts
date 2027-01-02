/**
 * X-43 : un seul chat pour la face caméra. PUR.
 * Ce que l'ancien chat savait faire (`SORTS_ACTIONS`) a une réponse : un exemple que le monteur comprend, ou une phrase
 * « pas encore possible » avec le motif, serré (la demande ENTIÈRE), qui la déclenche. Et la règle des chats d'une fiche.
 */
import type { OperationRetouche } from "@/briques/operations";

export type ActionAncienChat = OperationRetouche["type"] | "plaquette-retirer" | "plaquette-decaler" | "changer-extrait";
export type SortAction = { fait: true; exemple: string } | { fait: false; phrase: string; motif: RegExp };

const DEPLACER_DANS_LE_PANNEAU = "Pas encore possible par message : déplacez-la dans « Cartes et effets ».";
const RETIRER: SortAction = { fait: true, exemple: "retire la carte à 0:20" };
const ANIMATION: SortAction = { fait: true, exemple: "change l'animation de cette carte" };
const MOT: SortAction = { fait: true, exemple: "écris bonjour et pas bonsoir dans les sous-titres" };
const MOMENT = "(?: (?:un peu )?plus (?:tot|tard)| a \\d{1,2}[:h]\\d{2}| a \\d+ ?s(?:econdes?)?)?";

/** Les motifs lisent la demande normalisée (`normaliser`) : minuscules, sans accent, sans politesse. */
export const SORTS_ACTIONS: Record<ActionAncienChat, SortAction> = {
  "changer-mot": MOT,
  "changer-sous-titre": MOT,
  "ajouter-chiffre": { fait: true, exemple: "ajoute une carte avec le chiffre 3 à 0:20" },
  "ajouter-piece": { fait: true, exemple: "ajoute une carte à 0:20" },
  "retirer-piece": RETIRER,
  "retirer-scene": RETIRER,
  "plaquette-retirer": RETIRER,
  "changer-brique": ANIMATION,
  "remplacer-piece": ANIMATION,
  "couper-mots": { fait: true, exemple: "coupe ce passage" },
  "changer-son": { fait: true, exemple: "mets un whoosh à 0:12" },
  "ajuster-zoom": { fait: true, exemple: "plan serré à 0:20" },
  "ajouter-dynamisme": { fait: true, exemple: "plus d'animations" },
  "decaler-scene": {
    fait: false,
    phrase: DEPLACER_DANS_LE_PANNEAU,
    motif: new RegExp(`^(?:deplace[rz]?|decale[rz]?|avance[rz]?|recule[rz]?) (?:la|cette) (?:carte|scene|animation)${MOMENT}$`),
  },
  "plaquette-decaler": {
    fait: false,
    phrase: DEPLACER_DANS_LE_PANNEAU,
    motif: new RegExp(`^(?:deplace[rz]?|decale[rz]?|avance[rz]?|recule[rz]?) (?:la|cette) plaquette${MOMENT}$`),
  },
  "changer-transition": {
    fait: false,
    phrase: "Vos plans changent par une coupe nette : il n'y a pas de transition à choisir.",
    motif: /^(?:change[rz]?|ajoute[rz]?|mets?|mettez) (?:la|les|une|des) transitions?(?: entre les plans| differentes?)?$/,
  },
  "changer-habillage": {
    fait: false,
    phrase: "Pas encore possible : les couleurs sont celles de la charte.",
    motif: /^(?:change[rz]?|modifie[rz]?) (?:le fond|la couleur|les couleurs|l habillage|le theme)(?: de (?:la|ma) video)?$/,
  },
  deplacer: {
    fait: false,
    phrase: "Pas encore possible : je garde l'ordre de votre prise.",
    motif: /^(?:(?:change[rz]?|modifie[rz]?|inverse[rz]?) l ordre(?: des (?:phrases|passages|scenes|plans))?|(?:mets?|mettez|deplace[rz]?) (?:la fin|le debut|ce passage|cette phrase) (?:au debut|a la fin))$/,
  },
  "modifier-script": {
    fait: false,
    phrase: "Votre voix est votre prise : je peux couper un passage, pas changer vos mots.",
    motif: /^(?:change[rz]?|modifie[rz]?|corrige[rz]?|reecris|reecrivez|reecrire) (?:mon script|le script|mon texte|mes mots|ce que je dis)$/,
  },
  "changer-extrait": {
    fait: false,
    phrase: "Cette vidéo ne montre aucun extrait : il n'y a rien à changer.",
    motif: /^(?:change[rz]?|remplace[rz]?) (?:l|cet) extrait(?: video)?$/,
  },
};

function normaliser(demande: string): string {
  return demande
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’-]/g, " ")
    .replace(/[.!?\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:(?:peux tu|pouvez vous|tu peux|vous pouvez) )+/, "")
    .replace(/,? (?:s il te plait|s il vous plait|stp|svp|merci)$/, "");
}

/** La phrase à répondre quand la demande ENTIÈRE est une action sans équivalent ; `null` : le monteur la lit. */
export function reponseSansEquivalent(demande: string, x: { ouverture?: boolean } = {}): string | null {
  const lue = normaliser(demande);
  // X-33b : le début se choisit sur la page ; réglage éteint : la phrase d'aujourd'hui.
  for (const [nom, sort] of Object.entries(SORTS_ACTIONS)) if (!sort.fait && sort.motif.test(lue)) return nom === "deplacer" && x.ouverture ? "Choisissez-la dans « Commencer plus fort »." : sort.phrase;
  return null;
}

/**
 * Les chats de la fiche d'une vidéo. `unSeul` : réglage allumé. `commun` : le chat commun peut se poser ;
 * `demander` : « Demander une modification » (formulaire), ses anciens messages seuls (lecture, rien s'il n'y en a pas) ;
 * `monteur` : « Mon monteur ». Une ancienne vidéo animée garde son formulaire : le monteur ne lit pas son montage.
 */
export function chatsDeLaFiche(x: { formatId: string; unSeul: boolean }): { commun: boolean; demander: "formulaire" | "lecture" | "aucun"; monteur: boolean } {
  if (x.formatId === "facecam") return { commun: !x.unSeul, demander: x.unSeul ? "lecture" : "aucun", monteur: true };
  if (x.formatId === "facecam-animee") return { commun: !x.unSeul, demander: "formulaire", monteur: false };
  return { commun: true, demander: "formulaire", monteur: false };
}
