/** D-16c : le décor commun des essais de la scène inventée. Dépôts en mémoire, réponses enregistrées, aucun réseau. */
import scenes from "../fixtures/scene-inventee/scenes.json";

export const VIDEO = "v-04";
export const BONNE = scenes.bonnes[0]!;
export const MOTS = BONNE.mots;
export const REPONSE = BONNE.reponse;
/** Une réponse qui se lit, mais dont un mot est hors de la liste : fautive. */
export const FAUTIVE = { scene: { ...REPONSE.scene!, motFin: 999 } };
