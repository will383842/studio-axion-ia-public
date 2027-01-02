/**
 * ARRÊT CLAIR DU FACE CAMÉRA (fiche B-06) : les règles et les phrases. PUR. Une vidéo brute n'est jamais présentée comme
 * finie : sans parole écrite, le montage s'arrête, la prise est gardée, et la personne filmée choisit.
 */
import { estHesitation } from "@/briques/coupes/texte";
import type { MotHorodate } from "@/domaine/types";
import type { EtatChaine, SuiviTravail } from "./chaine";
import { BRIQUE_SANS_SOUS_TITRES } from "./arret-clair-noms";
import { gardesDepuisCoupes } from "./retouche";

export type MotifArret = "mise-en-texte" | "aucune-voix" | "illisible";

export const PHRASES_ARRET: Record<MotifArret, string> = {
  "mise-en-texte": "La mise en texte n'a pas abouti. Votre prise est gardée.",
  "aucune-voix": "Aucune voix entendue. Votre prise est gardée.",
  illisible: "Cette vidéo n'a pas pu être lue. Votre prise est gardée.",
};

/** Le nom que la chaîne écrit dans `sauts` quand l'habillage manque : « Relancer les sous-titres » le cherche. */
export { BRIQUE_SANS_SOUS_TITRES };
export const PHRASE_SOUS_TITRES_MANQUANTS = "Sous-titres manquants : vous pouvez les relancer.";

/** Message écrit par `studio-aligneur` (`transcrire.py`) pour une prise sans piste son. */
const PRISE_SANS_SON = "La prise n'a pas de son.";
const MOTS_MIN = 3;
/** Une prise de cette durée ou moins n'est jamais arrêtée faute de voix. */
const DUREE_SANS_ARRET_SEC = 10;
/** Durée sous laquelle les coupes sont abandonnées (pour une prise au moins aussi longue). */
const RESTE_MIN_SEC = 5;

/** `mots` à `null` : lecture impossible (on ne sait rien, on n'arrête pas ici). Un échec réessayable ne dit rien. */
export function motifArret(o: { transcription: SuiviTravail; mots: MotHorodate[] | null; dureeSec: number }): MotifArret | null {
  const t = o.transcription;
  if (t.statut === "echec") {
    if (t.erreur?.reessayable) return null;
    if (t.erreur?.message === PRISE_SANS_SON) return "aucune-voix";
    return t.erreur?.code === "fichier-inaccessible" ? "illisible" : "mise-en-texte";
  }
  if (t.statut !== "termine" || !o.mots || o.dureeSec <= DUREE_SANS_ARRET_SEC) return null;
  return o.mots.filter((m) => !estHesitation(m.mot)).length < MOTS_MIN ? "aucune-voix" : null;
}

/**
 * Il reste moins de 5 s d'une prise qui en faisait 5 ou plus : les seules coupes « consigne » si elles laissent 5 s, sinon
 * aucune coupe. La liste, les gardes et la durée changent ENSEMBLE (sinon les coupes reviendraient à la retouche).
 */
export function gardesSiTropCourt(c: NonNullable<EtatChaine["coupes"]>): Pick<NonNullable<EtatChaine["coupes"]>, "liste" | "gardes" | "dureeSortieSec"> | null {
  if (c.dureeSortieSec >= RESTE_MIN_SEC || c.dureeSourceSec < RESTE_MIN_SEC) return null;
  const consignes = c.liste.filter((x) => x.type === "consigne");
  const gardes = gardesDepuisCoupes(consignes, c.dureeSourceSec);
  const duree = +gardes.reduce((s, g) => s + g.finSec - g.debutSec, 0).toFixed(3);
  return duree >= RESTE_MIN_SEC ? { liste: consignes, gardes, dureeSortieSec: duree } : priseEntiere(c.dureeSourceSec);
}

/** La prise sans aucune coupe. */
export function priseEntiere(dureeSec: number): Pick<NonNullable<EtatChaine["coupes"]>, "liste" | "gardes" | "dureeSortieSec"> {
  return { liste: [], gardes: [{ debutSec: 0, finSec: dureeSec }], dureeSortieSec: dureeSec };
}
