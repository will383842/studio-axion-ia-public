/**
 * STYLE VERROUILLÉ DU FACE CAMÉRA : un seul objet numéroté, dont la copie est figée dans chaque commande. PUR.
 * Changer le style plus tard ne modifie jamais une vidéo déjà commandée. Champ absent = comportement d'aujourd'hui.
 * Un champ ajouté plus tard reste facultatif.
 */
import { z } from "zod";
import type { CouleurCharte2027, PoliceCharte2027 } from "@/briques/charte/charte-2027";
import type { RatioFacecam } from "@/briques/formats-facecam/ratios";
import { ANIMATION_NEUTRE, schemaAnimation } from "./facecam-style/animation";
import { BRUITAGES_NEUTRES, schemaBruitages } from "./facecam-style/bruitages";
import { COULEURS_NEUTRES, schemaCouleurs } from "./facecam-style/couleurs";
import { COUPES_NEUTRES, schemaCoupes } from "./facecam-style/coupes";
import { PLANS_NEUTRES, schemaPlans } from "./facecam-style/plans";
import { schemaSon, SON_NEUTRE } from "./facecam-style/son";
import { schemaSortie, SORTIE_NEUTRE } from "./facecam-style/sortie";
import { schemaSousTitres, SOUS_TITRES_NEUTRES } from "./facecam-style/sous-titres";
import { schemaTexte } from "./facecam-style/texte";
import { schemaVisage, VISAGE_NEUTRE } from "./facecam-style/visage";
import type { CommandeFabrication } from "./types";

export type FormatFacecam = RatioFacecam;

export interface StyleVerrouille {
  version: 1;
  numero: number;
  nomAffiche: string;
  marqueEcrite: string;
  visage: { retouche: "aucun" | "naturel" | "soigne"; peauCible: { L: number; a: number; b: number; mesure: "apres-lut-bt709"; version: 1 } | null; dents: "aucune" | "naturelle" | "claire"; stabiliserLumiere: boolean; demanderValidation: boolean; retoucheActive?: true; dentsActives?: true };
  couleurs: { lutId: string | null; intensite: number }; // 0-100
  plans: { plusieurs: boolean; densite: "calme" | "normal" | "vif"; agrandissementMaxPct: 100 | 115 | 130; auBonMoment?: boolean /* absent = éteint : `plusieurs` et `densite` ne sont pas lus */ };
  son: { profilSon: "actuel" | "clair" | "naturel" | "aucun"; alertesSon: boolean };
  coupes: { aligneur: "actuel" | "libre" | "sans"; miseEnTexte: string /* "small" aujourd'hui */; fauxPositifs: boolean; coupeAuCreux: boolean; rythmeCoupes: "actuel" | "serre" | "naturel" | "pose"; reprisesAvecTexte: boolean; niveauxDeConfiance: boolean; reprisesClaude: boolean; reecoute: boolean; controleRaccords: boolean };
  texte?: { police: PoliceCharte2027; graisses: number[]; couleurs: { accent: CouleurCharte2027; clair: CouleurCharte2027; sombre: CouleurCharte2027 } }; // absent = polices et couleurs d'aujourd'hui
  sousTitres: { modeleId: string; motsParGroupe: number; position: "bas" | "milieu" };
  bruitages: { niveau: "aucun" | "discrets" | "marques"; volume: number }; // dB -6..+6, 0 par défaut
  animation: { niveauParDefaut: "aucun" | "sobre" | "equilibre" | "dynamique" /* défaut "equilibre" */; parMinute?: boolean /* absent = éteint : le niveau ne compte pas les animations par minute */ };
  sortie: { cadence?: 25 | 30 | "comme-le-film" /* absent = 25, comme aujourd'hui */; formats?: FormatFacecam[] /* absent = entrees.facecamFormats */; exportSoigne: boolean };
}

/** D'où vient la valeur figée d'un champ (clé = chemin, par exemple `sousTitres.modeleId`). */
export type OrigineStyle = "video" | "style" | "defaut";

const objetStyle = z.strictObject({
  version: z.literal(1),
  numero: z.number().int().min(0),
  nomAffiche: z.string().max(80),
  marqueEcrite: z.string().max(80),
  visage: schemaVisage,
  couleurs: schemaCouleurs,
  plans: schemaPlans,
  son: schemaSon,
  coupes: schemaCoupes,
  texte: schemaTexte.optional(),
  sousTitres: schemaSousTitres,
  bruitages: schemaBruitages,
  animation: schemaAnimation,
  sortie: schemaSortie,
});

export const schemaStyleVerrouille: z.ZodType<StyleVerrouille> = objetStyle;

/* Contrôle à la compilation : les clés du type et du schéma sont les mêmes, partie par partie. */
type Ecart<A, B> = Exclude<keyof NonNullable<A>, keyof NonNullable<B>> | Exclude<keyof NonNullable<B>, keyof NonNullable<A>>;
type Schema = z.infer<typeof objetStyle>;
type Partie = { [P in keyof StyleVerrouille]-?: NonNullable<StyleVerrouille[P]> extends object ? P : never }[keyof StyleVerrouille];
type EcartsDeCles =
  | Ecart<Schema, StyleVerrouille>
  | { [P in Partie]: Ecart<Schema[P], StyleVerrouille[P]> }[Partie]
  | Ecart<NonNullable<Schema["visage"]>["peauCible"], StyleVerrouille["visage"]["peauCible"]>
  | Ecart<NonNullable<Schema["texte"]>["couleurs"], NonNullable<StyleVerrouille["texte"]>["couleurs"]>;
/** Si `tsc` rougit ici, le champ nommé dans l'erreur n'est que d'un côté. */
export const CLES_TYPE_ET_SCHEMA: [EcartsDeCles] extends [never] ? true : EcartsDeCles = true;

/** Le comportement d'aujourd'hui. Numéro 0 : jamais enregistré (le premier style enregistré porte le n° 1). */
export const STYLE_NEUTRE: StyleVerrouille = {
  version: 1,
  numero: 0,
  nomAffiche: "Face caméra",
  // La marque écrite est une valeur en base, jamais dans le code.
  marqueEcrite: "",
  visage: VISAGE_NEUTRE,
  couleurs: COULEURS_NEUTRES,
  plans: PLANS_NEUTRES,
  son: SON_NEUTRE,
  coupes: COUPES_NEUTRES,
  sousTitres: SOUS_TITRES_NEUTRES,
  bruitages: BRUITAGES_NEUTRES,
  animation: ANIMATION_NEUTRE,
  sortie: SORTIE_NEUTRE,
};

/** Style figé dans une commande ; pas de style (ancienne commande, autre format) = neutre. */
export function styleDeLaCommande(commande: Pick<CommandeFabrication, "styles">): StyleVerrouille {
  return commande.styles?.styleVerrouille ?? structuredClone(STYLE_NEUTRE);
}
