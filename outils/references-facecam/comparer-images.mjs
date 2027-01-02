/**
 * D-26 : deux images (ancien code, nouveau code) sont-elles « la même » ? PUR.
 *
 * Ce contrôle ne voit NI la retouche du visage, NI les coupes, NI le son : il ne regarde que ce qui est dessiné par
 * dessus un personnage inventé (sous-titres, cartes, cadre). `references-facecam` et les essais Python s'occupent du
 * reste.
 *
 * Deux seuils : 0,5 % de l'image, et 1 % de la seule bande du texte (un mot court déplacé de 20 px ne change qu'environ
 * un quart de pour cent de l'image).
 */
import { comparerImages } from "../../tests/images-reference/comparer";

export const SEUIL_IMAGE = 0.005;
export const SEUIL_BANDE = 0.01;

/**
 * @typedef {{ largeur: number, hauteur: number, rgba: Uint8Array }} Image
 * @typedef {{ haut: number, bas: number }} Bande lignes de pixels [haut, bas) de l'image comparée
 */

/** Réunit les lignes des bandes (sans les compter deux fois). */
function lignesDe(bandes, hauteur) {
  const lignes = new Set();
  for (const b of bandes) for (let y = Math.max(0, Math.floor(b.haut)); y < Math.min(hauteur, Math.ceil(b.bas)); y++) lignes.add(y);
  return [...lignes];
}

/** Les seules lignes données, recollées en une image. */
function extraire(image, lignes) {
  const rgba = new Uint8Array(lignes.length * image.largeur * 4);
  lignes.forEach((y, i) => rgba.set(image.rgba.subarray(y * image.largeur * 4, (y + 1) * image.largeur * 4), i * image.largeur * 4));
  return { largeur: image.largeur, hauteur: lignes.length, rgba };
}

/**
 * @param {Image | null} avant
 * @param {Image | null} apres
 * @param {Bande | Bande[]} [bande] bandes du texte, avant ET après
 * @returns {{ partImage: number, partBande: number, change: boolean }}
 */
export function comparerCas(avant, apres, bande = []) {
  if (!avant || !apres || avant.largeur !== apres.largeur || avant.hauteur !== apres.hauteur) return { partImage: 1, partBande: 1, change: true };
  const partImage = comparerImages(avant, apres).partEcart;
  const lignes = lignesDe([bande].flat(), avant.hauteur);
  const partBande = lignes.length ? comparerImages(extraire(avant, lignes), extraire(apres, lignes)).partEcart : 0;
  return { partImage, partBande, change: partImage > SEUIL_IMAGE || partBande > SEUIL_BANDE };
}

/**
 * Les changements sans acceptation EXACTE (même cas, même image, même empreinte de la nouvelle image, raison écrite).
 * @template {{ cas: string, image: number, empreinteApres: string }} C
 * @param {C[]} changes
 * @param {{ cas: string, image: number, empreinteApres: string, raison?: string }[]} acceptees
 * @returns {C[]}
 */
export function nonAcceptes(changes, acceptees) {
  return changes.filter((c) => !acceptees.some((a) => a.cas === c.cas && a.image === c.image && a.empreinteApres === c.empreinteApres && !!a.raison?.trim()));
}
