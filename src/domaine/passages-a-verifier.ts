/**
 * LA LISTE « À VÉRIFIER » (B-11c). PUR, client et serveur. Toutes les bornes sont en secondes de la PRISE.
 */
import type { ChoixPassage, PassageAVerifier } from "@/moteurs/montage-facecam/monteur/choix-passages";

const REDITE = "Vous avez peut-être redit cette phrase.";
const HESITATION = "Une hésitation, collée à un mot.";
const BLANC = "Un blanc où vous parlez peut-être.";
const RACCORD = "La coupe s'entend un peu.";

export const PHRASES_RAISON: Record<string, string> = {
  "sans-preuve": REDITE,
  "reprise-partielle": REDITE,
  "dite-autrement": REDITE,
  "relecture-claude": "Cette phrase semble recommencée avec d'autres mots.",
  repetition: "Un mot répété : voulu ou non ?",
  marqueur: HESITATION,
  "long-euh": HESITATION,
  "euh-colle": HESITATION,
  "mot-mal-entendu": BLANC,
  "parole-probable": BLANC,
  "raccord-clic": RACCORD,
  "raccord-saut": RACCORD,
  "raccord-trou": RACCORD,
  "raccord-colle": RACCORD,
};

/** La phrase de la première raison connue : jamais un identifiant à l'écran. */
export function raisonEnClair(p: Pick<PassageAVerifier, "raisons" | "type">): string {
  const connue = p.raisons.find((r) => Object.hasOwn(PHRASES_RAISON, r));
  return connue ? PHRASES_RAISON[connue] : "Un passage à écouter.";
}

export const PAS_DECALAGE_SEC = 0.05;
export const ECOUTE_SEC = 1.5;

const centiemes = (x: number) => Math.round(x * 100) / 100;

type Bornes = { debutSec: number; finSec: number };

/** Un pas sur un bord. Un pas qui inverserait les bornes est ignoré. */
export function decaler(p: Bornes, bord: "debut" | "fin", sens: -1 | 1): Bornes {
  const valeur = Math.max(0, centiemes((bord === "debut" ? p.debutSec : p.finSec) + sens * PAS_DECALAGE_SEC));
  const suivant = { debutSec: p.debutSec, finSec: p.finSec, ...(bord === "debut" ? { debutSec: valeur } : { finSec: valeur }) };
  return suivant.finSec > suivant.debutSec ? suivant : { debutSec: p.debutSec, finSec: p.finSec };
}

/** Moins d'un demi-pas d'écart : l'arrondi au centième, pas un décalage. */
export function memesBornes(a: Bornes, b: Bornes): boolean {
  return Math.abs(a.debutSec - b.debutSec) < PAS_DECALAGE_SEC / 2 && Math.abs(a.finSec - b.finSec) < PAS_DECALAGE_SEC / 2;
}

export interface ChoixEnCours {
  [id: string]: ChoixPassage;
}

/** Seulement ce qui change, dans l'ordre de la liste. */
export function choixAEnvoyer(passages: readonly PassageAVerifier[], choix: ChoixEnCours): ChoixPassage[] {
  return passages.flatMap((p) => {
    const c = choix[p.id];
    if (!c) return [];
    const inchange = c.choix === "couper" ? p.etat === "coupe" : c.choix === "garder" ? p.etat === "garde" : memesBornes(c, p);
    return inchange ? [] : [c];
  });
}

/** `dureeSec` à 0 : durée inconnue, aucune borne haute. */
const dansLaPrise = (debutSec: number, finSec: number, dureeSec: number): Bornes => ({
  debutSec: Math.max(0, debutSec),
  finSec: dureeSec > 0 ? Math.min(dureeSec, finSec) : finSec,
});

/** « Écouter avant » : la prise telle quelle autour du passage. */
export function trancheAvant(p: Bornes, dureeSec: number): Bornes {
  return dansLaPrise(p.debutSec - ECOUTE_SEC, p.finSec + ECOUTE_SEC, dureeSec);
}

/** « Écouter après » : ce qui reste avant et après, sans le passage. */
export function tranchesApres(p: Bornes, dureeSec: number): readonly [Bornes, Bornes] {
  return [dansLaPrise(p.debutSec - ECOUTE_SEC, p.debutSec, dureeSec), dansLaPrise(p.finSec, p.finSec + ECOUTE_SEC, dureeSec)];
}
