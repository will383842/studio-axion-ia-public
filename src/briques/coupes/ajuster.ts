/**
 * COUPES-RETOUCHE-FINE (pièce 1) : déplacer le début ou la fin d'UNE coupe sans casser la liste. PUR : aucun dépôt,
 * aucun réseau, aucun réglage. Reste ÉTEINT : aucun appelant dans la chaîne existante, le curseur à l'écran viendra
 * d'une autre fiche.
 *
 * La liste reçue est supposée triée sans chevauchement (c'est ce que rend `calculerCoupes`) : chaque coupe dispose donc
 * d'une fenêtre libre entre la fin de la précédente et le début de la suivante. La coupe visée y reste, dure au moins
 * `DUREE_COUPE_MIN_SEC`, et ses bornes sont arrondies à 3 décimales comme partout dans la brique.
 *
 * La borne DEMANDÉE gagne : l'autre recule juste ce qu'il faut pour tenir la durée minimale. Les deux demandées à la
 * fois et contradictoires (début après la fin) : c'est le début qui gagne.
 */
import type { CoupeFacecam } from "../../domaine/facecam";
import { EPS } from "../../lib/tolerance";

/** Durée minimale d'une coupe retouchée (s) : en dessous, la coupe ne se voit plus à l'écran. */
export const DUREE_COUPE_MIN_SEC = 0.04;

const arrondi = (x: number) => +x.toFixed(3);
const borne = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

/**
 * Déplace le début et/ou la fin de la coupe `id` ; une borne absente reste inchangée. Rend une NOUVELLE liste, la
 * liste reçue n'est jamais modifiée : les autres coupes, l'ordre, l'id, le type et le libellé ne changent pas.
 *
 * Id inconnu, valeur non finie (borne demandée ou `dureeSec`), ou fenêtre libre plus courte que la durée minimale :
 * copie égale à l'entrée (on ne touche à rien plutôt que de casser la liste).
 */
export function ajusterCoupe(
  coupes: CoupeFacecam[],
  id: string,
  bornes: { debutSec?: number; finSec?: number },
  dureeSec: number,
): CoupeFacecam[] {
  const i = coupes.findIndex((c) => c.id === id);
  if (i < 0) return [...coupes];
  const cible = coupes[i];
  const debutDemande = bornes.debutSec;
  const finDemandee = bornes.finSec;
  if (!Number.isFinite(dureeSec)) return [...coupes];
  if (debutDemande !== undefined && !Number.isFinite(debutDemande)) return [...coupes];
  if (finDemandee !== undefined && !Number.isFinite(finDemandee)) return [...coupes];

  const precedente = coupes[i - 1];
  const suivante = coupes[i + 1];
  // Fenêtre libre de la coupe visée : [fin de la précédente, début de la suivante], bornée à [0, dureeSec]. Les coupes
  // voisines sont déjà arrondies à 3 décimales (`calculerCoupes`), la fenêtre l'est donc aussi.
  const libreDebut = arrondi(Math.max(0, precedente ? precedente.finSec : 0));
  const libreFin = arrondi(Math.min(dureeSec, suivante ? suivante.debutSec : dureeSec));
  if (libreFin - libreDebut < DUREE_COUPE_MIN_SEC - EPS) return [...coupes];

  let debutSec = arrondi(borne(debutDemande ?? cible.debutSec, libreDebut, libreFin));
  let finSec = arrondi(borne(finDemandee ?? cible.finSec, libreDebut, libreFin));
  if (finSec - debutSec < DUREE_COUPE_MIN_SEC - EPS) {
    if (finDemandee !== undefined && debutDemande === undefined) {
      // Seule la fin est demandée : le début recule, et bute sur le début de la fenêtre libre.
      debutSec = arrondi(finSec - DUREE_COUPE_MIN_SEC);
      if (debutSec < libreDebut) {
        debutSec = libreDebut;
        finSec = arrondi(libreDebut + DUREE_COUPE_MIN_SEC);
      }
    } else {
      // Le début est demandé (ou les deux) : la fin avance, et bute sur la fin de la fenêtre libre.
      finSec = arrondi(debutSec + DUREE_COUPE_MIN_SEC);
      if (finSec > libreFin) {
        finSec = libreFin;
        debutSec = arrondi(libreFin - DUREE_COUPE_MIN_SEC);
      }
    }
  }

  const sortie = [...coupes];
  sortie[i] = { ...cible, debutSec, finSec };
  return sortie;
}
