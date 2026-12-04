/**
 * RÉGLAGE « MOT QUI GROSSIT » (X1-01) DES GÉNÉRATEURS : une clé par générateur, `sousTitres.poidsVariable.<générateur>`.
 * ALLUMÉ par défaut (Williams, 02/12) : le défaut passé à la lecture est `true`, et SEUL le booléen exact `true` allume (`"true"`, `1`,
 * `{ actif: true }`, une liste ou une lecture en échec restent éteints).
 *
 * PUR : ce module ne lit rien lui-même ; la lecture est INJECTÉE (`lireParametre` côté service), comme
 * `briques/plan-scenes-generateurs/reglage.ts`. Il ne pose aucun effet de bord, n'ouvre aucune connexion et ne lève
 * jamais. Sans pose (réglage absent, faux ou illisible), la commande garde exactement le style d'avant.
 *
 * Le style est le même que celui de l'image → vidéo (`style.poidsVariable = true`, `ValeurStyleSousTitres`) : le mot dit
 * passe de la graisse 500 à 800 pendant sa prononciation. Le drapeau se pose dans `styles.sousTitres.valeur`, jamais
 * dans `reglages.ts` (le réglage n'a pas de clé prévue là-bas).
 */
import type { StyleResolu, StylesResolus, ValeurStyleSousTitres } from "@/domaine/types";

/** Les générateurs branchés par cette fiche. */
export const GENERATEURS_POIDS_VARIABLE = ["facecam", "demo-facecam", "avocat", "cas-concret", "tutoriel-outil"] as const;
export type GenerateurPoidsVariable = (typeof GENERATEURS_POIDS_VARIABLE)[number];

/** Préfixe des clés de réglage (le générateur suit le dernier point). */
export const PREFIXE_CLE_POIDS_VARIABLE = "sousTitres.poidsVariable";

/** Clé du réglage d'un générateur : `sousTitres.poidsVariable.<générateur>`. */
export function clePoidsVariable(generateur: GenerateurPoidsVariable | string): string {
  return `${PREFIXE_CLE_POIDS_VARIABLE}.${generateur}`;
}

/** Même clé, sous les noms qu'utilisent les chaînes et l'inventaire des réglages. */
export const cleReglagePoidsVariable = clePoidsVariable;
export const CLES_REGLAGE_POIDS_VARIABLE: Record<GenerateurPoidsVariable, string> = {
  facecam: clePoidsVariable("facecam"),
  "demo-facecam": clePoidsVariable("demo-facecam"),
  avocat: clePoidsVariable("avocat"),
  "cas-concret": clePoidsVariable("cas-concret"),
  "tutoriel-outil": clePoidsVariable("tutoriel-outil"),
};

/** Lecture injectée (celle de `services/_commun`, un double dans les tests). */
export type LireReglage = (cle: string, defaut: unknown) => Promise<unknown>;

/** Seul `true` exact allume : tout le reste (« true », 1, objet, liste, `null`, absent) éteint. */
export function estPoidsVariableAllume(valeur: unknown): valeur is true {
  return valeur === true;
}

/** Prédicat simple : `poidsVariableAllume(valeur)` dit si la valeur lue allume (seul `true` exact). */
export function poidsVariableAllume(valeur: unknown): boolean;
/** Lecture du réglage d'un générateur par la fonction injectée. */
export function poidsVariableAllume(generateur: GenerateurPoidsVariable, lire: LireReglage): Promise<boolean>;
/**
 * Réglage d'un générateur, lu par la fonction injectée. Allumé par défaut ; éteint par `false` ou en cas d échec de lecture ; ne lève jamais.
 * Avec une seule valeur (et non un lecteur), c'est le prédicat : `poidsVariableAllume(true)` vaut `true`.
 */
export function poidsVariableAllume(generateurOuValeur: GenerateurPoidsVariable | unknown, lire?: LireReglage): boolean | Promise<boolean> {
  if (typeof lire !== "function") return estPoidsVariableAllume(generateurOuValeur);
  return (async () => {
    try {
      return estPoidsVariableAllume(await lire(clePoidsVariable(generateurOuValeur as GenerateurPoidsVariable), true));
    } catch {
      return false;
    }
  })();
}

/** Alias explicites (même décision) pour les chaînes et les tests. */
export const poidsVariableActif = poidsVariableAllume;
export const lirePoidsVariable = poidsVariableAllume;
export const lireReglagePoidsVariable = poidsVariableAllume;
export const reglagePoidsVariable = poidsVariableAllume;

/** Valeur de style avec le drapeau posé ; `allume` faux : la valeur reçue, telle quelle. */
export function valeurAvecPoidsVariable(valeur: ValeurStyleSousTitres | undefined, allume: boolean): ValeurStyleSousTitres | undefined {
  return allume && valeur ? { ...valeur, poidsVariable: true as const } : valeur;
}

/** Style résolu avec le drapeau posé ; `allume` faux, style absent ou sans valeur : le style reçu, tel quel. */
export function styleAvecPoidsVariable(style: StyleResolu<ValeurStyleSousTitres> | null | undefined, allume: boolean): StyleResolu<ValeurStyleSousTitres> | null | undefined {
  return !allume || !style ? style : { ...style, valeur: valeurAvecPoidsVariable(style.valeur, true) };
}

/** Styles résolus d'une commande avec le drapeau posé sur les sous-titres ; `allume` faux : l'objet reçu, tel quel. */
export function stylesAvecPoidsVariable(styles: StylesResolus, allume: boolean): StylesResolus {
  return allume ? { ...styles, sousTitres: styleAvecPoidsVariable(styles.sousTitres, true) } : styles;
}
