/**
 * Fiche X-25b : les phrases du chat sur les images d'internet, comprises SANS Claude, et la carte qui les montre. PUR.
 * Seuls les mots demandés après « image de » sortent ; jamais les mots de la vidéo. `null` : la demande n'est pas pour
 * ces images. Pas encore branché au chat.
 */
import { motsDeRecherche } from "@/domaine/images-internet";
import type { OrdreExpliquer } from "./expliquer";

export type OrdreImage = { type: "proposer"; mots?: string; instantSec?: number } | { type: "autre" } | { type: "dire"; phrase: string };

const QUESTION = "Une image de quoi ? Un à cinq mots.";
const PAREILLE = "Pas encore possible : elle garde la même taille.";
const ENLEVER = "Pour l'enlever, dites « enlève la capture ».";
const REFUS_MOTS = "Un à cinq mots simples, sans numéro, adresse ni nom de votre liste.";

const VERBE = "(?:propose|cherche|trouve)(?:[- ]moi)?";
const AUTRE = new RegExp(`^(?:${VERBE} )?une autre(?: (?:image|photo))?$`, "i");
const PROPOSER = new RegExp(`^${VERBE} (?:une )?(?:image|photo)( ici)?(?: (?:de|du|des)(?= |$)| d['’]|(?=$))(.*)$`, "i");
const TAILLE = /^(?:(?:mets|rends)[- ]?)?(?:l['’]|cette |la )?(?:image|photo) (?:en )?plus (?:petite?|grande?)$/i;
const RETRAIT = /^(?:enl[eè]ve|retire|supprime) (?:l['’]|cette |la |mon |mes )?(?:image|photo)$/i;

export function ordreImage(demande: string, x: { instantSec?: number }): OrdreImage | null {
  const s = demande.replace(/\s+/g, " ").trim().replace(/[\s.!?]+$/, "");
  if (AUTRE.test(s)) return { type: "autre" };
  if (TAILLE.test(s)) return { type: "dire", phrase: PAREILLE };
  if (RETRAIT.test(s)) return { type: "dire", phrase: ENLEVER };
  const lu = PROPOSER.exec(s);
  if (!lu) return null;
  const reste = lu[2].trim();
  const ici = !!lu[1] || /(?:^| )ici$/i.test(reste);
  const brut = reste.replace(/(?:^| )ici$/i, "").trim();
  if (!brut) return { type: "dire", phrase: QUESTION };
  const mots = motsDeRecherche(brut);
  if (!mots) return { type: "dire", phrase: REFUS_MOTS };
  return { type: "proposer", mots, ...(ici && x.instantSec !== undefined ? { instantSec: x.instantSec } : {}) };
}

/** Une image acceptée se montre comme une capture : en grand, vous en petit. L'adresse est posée à l'envoi au rendu. */
export function carteDeLImage(i: { id: string; largeur: number; hauteur: number }, moment: { debutMot: number; finMot: number }): OrdreExpliquer {
  return {
    type: "poser",
    carte: { sorte: "ecran-en-grand", captureId: i.id, largeur: i.largeur, hauteur: i.hauteur, cote: "droite" },
    debutMot: moment.debutMot,
    finMot: moment.finMot,
    nom: "image d'Internet",
  };
}
