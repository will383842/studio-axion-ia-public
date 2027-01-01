/**
 * X-27b : ASSEZ DE PLACE SUR LE DISQUE. Accroche `apresMiseEnTexte` (appelée à chaque tour, avant tout repli). Un travail
 * refusé faute de place (`disque_plein`, contrôle allumé côté aligneur seulement) arrête le montage avec un message clair,
 * jamais une vidéo sans sous-titres ou sans retouche. La brique `export` n'est pas un travail : « Relancer » garde tout ce
 * qui est fait, et les travaux retirés ici repartent sous un identifiant neuf.
 */
import type { Accroche } from "./accroches";
import type { CleTravailChaine } from "./chaine";

export const MESSAGE_DISQUE_PLEIN = "Le serveur n'a plus assez de place. Votre vidéo est gardée : relancez le montage dans un moment.";

/** `controle` (images de relecture) n'y est pas : il est facultatif. */
const TRAVAUX: readonly CleTravailChaine[] = ["transcrire", "visages", "son", "passe", "cadrage"];

export const arreterSiDisquePlein: Accroche = async ({ etat }) => {
  const pleins = TRAVAUX.filter((n) => etat.travaux[n]?.statut === "echec" && etat.travaux[n]?.erreur?.code === "disque_plein");
  if (!pleins.length) return "continuer";
  for (const n of pleins) delete etat.travaux[n];
  etat.echec = { brique: "export", message: MESSAGE_DISQUE_PLEIN, reessayable: true };
  return "attendre";
};
