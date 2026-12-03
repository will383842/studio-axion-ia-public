/**
 * St-3 · ÉCART ENTRE LE STUDIO ET LE SITE (module PUR). Plan § 2.5 : le site rend la liste des images actives (`visuelId`, `index`,
 * `sha256`, `chemin`, `fichierPresent`), le Studio la compare à ses épingles éligibles.
 *  - éligible mais absente, d'une autre image (sha256), d'une autre page (chemin) ou sans fichier sur le volume : à publier ;
 *  - active sur le site mais plus éligible : à retirer.
 */
export interface ImageActiveSite {
  visuelId: string;
  index: number;
  sha256: string;
  chemin: string;
  /** Faux : la ligne existe mais le fichier manque sur le volume du site. Absent : non précisé (traité comme présent). */
  fichierPresent?: boolean;
}
export interface ImageEligible {
  visuelId: string;
  index: number;
  sha256: string;
  chemin: string;
}
export interface Ecart {
  aPublier: ImageEligible[];
  aRetirer: ImageActiveSite[];
}

const cle = (x: { visuelId: string; index: number }) => `${x.visuelId}:${x.index}`;

export function calculerEcart(site: readonly ImageActiveSite[], eligibles: readonly ImageEligible[]): Ecart {
  const surLeSite = new Map(site.map((s) => [cle(s), s]));
  const attendues = new Set(eligibles.map(cle));
  const aPublier = eligibles.filter((e) => {
    const s = surLeSite.get(cle(e));
    return !s || s.sha256 !== e.sha256 || s.chemin !== e.chemin || s.fichierPresent === false;
  });
  const aRetirer = site.filter((s) => !attendues.has(cle(s)));
  return { aPublier, aRetirer };
}
