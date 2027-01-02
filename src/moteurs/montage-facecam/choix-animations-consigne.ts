/** D-06 : ce qui est demandé à Claude pour choisir les animations. PUR. La consigne est la MÊME d'une vidéo à l'autre. */
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { MotMonte } from "@/domaine/facecam-animation";
import { MODELE_ECRITURE } from "@/fournisseurs/claude/tarifs";
import type { DefinitionRole } from "@/generateur/roles/types";
import { catalogueV4Ouvert } from "../montage-facecam-animee/realisateur/catalogue-v4-extensions";
import { blocExemples } from "./choix-animations-exemples";
import { IDEES, modelesProposes, nombreDemande, RAISON_MAX, schemaChoix } from "./choix-animations";

type Fiche = ReturnType<typeof catalogueV4Ouvert>[number];

const plage = (nom: string, [a, b]: readonly [number, number]) => (b === 0 ? "" : ` ${a === b ? a : `${a} à ${b}`} ${nom}`);
const ligne = (f: Fiche) =>
  `- ${f.id} [${[plage("mots", f.textes), plage("lignes", f.lignes)].join("").trim()}${f.exigeNombreDit ? ", nombre" : ""}] : ${f.contenu.split(" ; ")[0].replace(/\bWill\b/g, "la personne").slice(0, 150)}`;

/** D-14 : avec `exemples`, une seconde consigne fixe ; sans, celle de D-06 à l'octet. */
export function consigneChoix(x: { exemples?: boolean } = {}): string {
  const consigne = [
    "Tu choisis les quelques animations qui aident à comprendre une vidéo où une personne parle face à la caméra.",
    `Une animation = une idée DITE, parmi : ${IDEES.join(", ")}. Zéro animation est une bonne réponse.`,
    "Classe-les de la plus utile à la moins utile. Ne remplis jamais pour remplir.",
    "Affiche les mots EXACTS de la personne, et seulement des nombres qu'elle dit. Une liste a trois éléments au plus.",
    "Si la première idée est dite tôt, montre-la tôt ; n'en invente pas pour le début.",
    "N'affiche aucun nom de personne ni de fonction.",
    "Tu désignes les moments par des NUMÉROS DE MOTS (« mot » : le premier, « motFin » : le dernier), jamais par des secondes.",
    "Dans « lignes », chaque ligne porte le numéro du mot où elle est dite.",
    `« raison » : une phrase courte en français simple, ${RAISON_MAX} caractères au plus.`,
    "Réponds par le JSON seul : {\"choix\":[{\"modele\",\"mot\",\"motFin\",\"mots\",\"lignes\",\"nombre\",\"valeurs\",\"idee\",\"raison\"}]}.",
    "",
    "Modèles permis (identifiant [ce qu'il faut remplir] : ce qu'il montre) :",
    ...modelesProposes().map(ligne),
  ].join("\n");
  return x.exemples ? `${consigne}\n\n${blocExemples()}` : consigne;
}

/** Des numéros, des mots, un niveau et des passages pris : ni image, ni son, ni nom de vidéo. */
export function messageChoix(x: {
  niveau: DosageMotion;
  mots: readonly MotMonte[];
  dureeSec: number;
  occupes: readonly { debutSec: number; finSec: number }[];
  /** Modèles des dernières vidéos : un conseil pour varier, jamais une faute. */
  historique?: readonly (readonly string[])[];
}): string {
  const { max, reserve } = nombreDemande(x.niveau, x.dureeSec);
  const pris = x.occupes.flatMap((o) => {
    const dedans = x.mots.flatMap((m, i) => (m.debutSec < o.finSec && m.finSec > o.debutSec ? [i] : []));
    return dedans.length ? [`${dedans[0]} à ${dedans.at(-1)}`] : [];
  });
  const vus = [...new Set((x.historique ?? []).slice(0, 5).flat())];
  return [
    `Niveau : ${x.niveau}. ${max + reserve} animations au plus, les ${max} premières seront posées.`,
    ...(pris.length ? [`Passages déjà pris (numéros de mots) : ${pris.join(", ")}.`] : []),
    ...(vus.length ? [`Déjà vus récemment, à varier si possible : ${vus.join(", ")}.`] : []),
    "Mots :",
    x.mots.map((m, i) => `${i}:${m.mot}`).join(" "),
  ].join("\n");
}

export function roleChoixAnimations(x: { exemples?: boolean } = {}): DefinitionRole {
  return {
    id: "choix-animations-facecam",
    version: 1,
    consigne: consigneChoix(x),
    schema: schemaChoix,
    modele: MODELE_ECRITURE,
    effort: "low",
    maxTokens: 8000,
    delaiTotalMs: 300_000,
    sansPhrasesFixes: true,
    // Sans Claude relié : aucune animation choisie.
    simuler: () => ({ choix: [] }),
  };
}
