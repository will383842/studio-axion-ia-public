/**
 * C11-C2-b — l'effet « Étape N qui monte » entre au catalogue du plan de scènes, PORTE FERMÉE.
 * La pièce est de famille `objet` : la porte C9-33 la garde (consigne, validateur et retouche l'ignorent tant que son
 * identifiant n'est pas dans `objetsPermis`), et sa capacité `objet.etiquette` n'est permise par aucun profil du code.
 * Rien n'est allumé : aucun plan, aucune vidéo ne change.
 *
 * Lu par le rendu : imports RELATIFS seulement ; ne JAMAIS importer `plan-scenes-objets/registre.ts` (AM-18).
 */
import type { DefinitionBrique } from "../catalogue";
import type { DefinitionObjet } from "../../motion/petits-objets/contrat";
import { EXEMPLES_ETAPE_QUI_MONTE, OBJET_ETAPE_QUI_MONTE } from "../../motion/titres-couverture/etape-qui-monte";
import type { RenduBrique } from "./index";
import { envelopperObjets } from "./objets";
import { graineObjet } from "./objets-inscrits";

/** L'identifiant de la pièce est celui de la définition de l'objet : la même chaîne des deux côtés. */
const ETAPE_MONTANTE = "objet-etape-qui-monte";

const PIECES = envelopperObjets([OBJET_ETAPE_QUI_MONTE as DefinitionObjet<unknown>], graineObjet);

/* Les clés sont écrites EN CLAIR, jamais `[ETAPE_MONTANTE]` : une clé calculée laisse dans `keyof` un littéral
 * « frais », donc élargissable en `string` — `IdPiece` (keyof du catalogue) y perdrait son union de littéraux et
 * le validateur ses types (`let piece = pieceLaPlusProche(…)` deviendrait `string`). `satisfies` garde la clé et
 * la constante accordées. */
export const BRIQUES_ETAPE_MONTANTE = {
  "objet-etape-qui-monte": {
    id: ETAPE_MONTANTE,
    nom: "Étape qui monte",
    description: "Le titre d'étape (« Étape 3 · Le bon réflexe ») en bandeau : il monte doucement, tient, puis s'efface.",
    famille: "objet",
    alias: ["étape qui monte", "titre d'étape", "titre de couverture"],
    toile: OBJET_ETAPE_QUI_MONTE.toile,
    schema: PIECES[ETAPE_MONTANTE].schema,
    exemple: EXEMPLES_ETAPE_QUI_MONTE[0],
  },
} as const satisfies Record<typeof ETAPE_MONTANTE, DefinitionBrique>;

export const RENDUS_ETAPE_MONTANTE = {
  "objet-etape-qui-monte": PIECES[ETAPE_MONTANTE].Rendu as RenduBrique,
} as const satisfies Record<typeof ETAPE_MONTANTE, RenduBrique>;
