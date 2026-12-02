/**
 * PLAGES À RENDRE POUR LES EFFETS QUI ENVELOPPENT LA VIDÉO — fiche 09 du plan des effets V4 (Studio Axion IA).
 *
 * Un effet de portée « enveloppe-video » (`noir-blanc-tampon`) ou « plein-cadre » (`etape-fond-flou`, `fin-logo-noir`)
 * recouvre l'image ENTIÈRE : il ne se pose pas dans un plan, il faut le rendre à part puis le recoller (brique
 * `rendu-par-plages`). Cette brique-ci dit QUELLES plages d'images rendre : celles que les poses retenues couvrent,
 * jamais plus.
 *
 * Règles de la fiche 09 :
 *  - seules les poses dont l'effet a une portée « enveloppe-video » ou « plein-cadre » (lue dans le catalogue) sont
 *    gardées : les autres vivent DANS le plan, pas autour de la vidéo ;
 *  - les millisecondes deviennent des images (25 i/s) : une image est couverte dès que la pose la touche ;
 *  - deux plages séparées par MOINS de 3 images n'en font qu'une (un écart de 3 images ou plus se voit) ;
 *  - tout est borné à la vidéo, puis rogné sur les zones interdites du montage : les 0,8 premières secondes et la
 *    dernière seconde, les mêmes que le zoom gratuit (`DEBUT_INTERDIT_SEC`, `FIN_INTERDITE_SEC`) ;
 *  - si les plages couvrent plus de 60 % de la vidéo, mieux vaut tout rendre : `mode: "entier"`.
 *
 * PUR : aucune horloge, aucun réseau, aucun `Math.random`, aucun import de service, aucun effet de bord (les poses
 * reçues ne sont jamais modifiées). TOTALE : ne lève jamais ; une entrée illisible (poses absentes, catalogue vide,
 * durée nulle) rend `{ mode: "aucun", plages: [] }`.
 */
import type { DescripteurEffet, PorteeEffet, PoseEffet } from "@/briques/rythme-video/effets/contrat";
import { DEBUT_INTERDIT_SEC, FIN_INTERDITE_SEC } from "@/briques/zoom-gratuit/regles";

/** Portées qui habillent toute la vidéo : ce sont elles qui imposent un rendu par plages. */
export const PORTEES_ENVELOPPANTES: readonly PorteeEffet[] = Object.freeze(["enveloppe-video", "plein-cadre"]);

/** Cadence de travail : le plan des effets V4 ne connaît que 25 i/s (`FPS_EFFETS`). */
export const IPS_ENVELOPPE = 25;

/** Deux plages séparées par MOINS que cet écart (images) n'en font qu'une. */
export const ECART_FUSION_IMAGES = 3;

/** Part de la vidéo au-delà de laquelle mieux vaut tout rendre (même seuil que `plagesARerendre`). */
export const PART_MAX_ENVELOPPE = 0.6;

/** Une plage d'images à rendre, bornes comprises, comme celles de `rendu-par-plages`. */
export interface PlageEnveloppe {
  /** Première image de la plage (comprise). */
  debut: number;
  /** Dernière image de la plage (comprise). */
  fin: number;
  /** Effet porteur de la plage : celui qui commence le plus tôt (une fusion garde ce nom). */
  effetId: string;
}

/** Décision de rendu : rien à rendre, ces plages, ou toute la vidéo. */
export interface PlagesEnveloppe {
  mode: "aucun" | "plages" | "entier";
  plages: PlageEnveloppe[];
}

/** Ce que la décision a besoin de savoir de la vidéo. */
export interface EntreeEnveloppe {
  /** Cadence de la vidéo. */
  ips: 25;
  /** Nombre d'images de la vidéo (la dernière image est `dureeImages - 1`). */
  dureeImages: number;
}

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/** Liste d'entrées : tout ce qui n'est pas un tableau rend une liste vide (fonction totale). */
function tableau<T>(valeur: unknown): readonly T[] {
  return Array.isArray(valeur) ? (valeur as readonly T[]) : [];
}

const estPorteeEnveloppante = (valeur: unknown): valeur is PorteeEffet =>
  typeof valeur === "string" && (PORTEES_ENVELOPPANTES as readonly string[]).includes(valeur);

/** Cadence retenue : celle demandée si elle est lisible, 25 i/s sinon. */
const cadence = (valeur: unknown): number => (fini(valeur) && valeur > 0 ? valeur : IPS_ENVELOPPE);

/**
 * Nombre d'images couvertes par une durée en secondes (0,8 s = 20 images à 25 i/s). L'arrondi à l'image la plus
 * proche évite qu'un 0,8 s mal représenté en binaire ne glisse à 21 images.
 */
const imagesDeSecondes = (secondes: number, ips: number): number => Math.max(0, Math.round(secondes * ips));

/**
 * Ids des effets qui enveloppent la vidéo, d'après le catalogue. Un descripteur illisible (sans id, sans portée
 * connue) est ignoré : la pose qui s'y réfère tombe, comme une pose dont l'effet est inconnu.
 */
function idsEnveloppants(catalogue: unknown): Set<string> {
  const ids = new Set<string>();
  for (const effet of tableau<DescripteurEffet>(catalogue)) {
    if (!effet || typeof effet !== "object") continue;
    if (typeof effet.id !== "string" || effet.id === "") continue;
    if (estPorteeEnveloppante(effet.portee)) ids.add(effet.id);
  }
  return ids;
}

/**
 * Une pose convertie en images, ou `null` si elle ne dit rien d'exploitable : effet hors des portées retenues,
 * horaires illisibles, ou pose vide (`finMs ≤ debutMs`).
 *
 * Une image `n` couvre `[n / ips ; (n + 1) / ips)`. La pose couvre donc de la première image qu'elle touche
 * (`floor`) à la dernière qu'elle touche (`ceil - 1`) : une pose de 4 s à 6 s, à 25 i/s, couvre les images 100 à 149.
 */
function plageDePose(pose: PoseEffet | undefined, ids: ReadonlySet<string>, ips: number): PlageEnveloppe | null {
  if (!pose || typeof pose !== "object") return null;
  if (typeof pose.effetId !== "string" || !ids.has(pose.effetId)) return null;
  if (!fini(pose.debutMs) || !fini(pose.finMs)) return null;
  const debut = Math.floor((pose.debutMs * ips) / 1000);
  const fin = Math.ceil((pose.finMs * ips) / 1000) - 1;
  if (fin < debut) return null;
  return { debut, fin, effetId: pose.effetId };
}

/** Trie par début, puis par fin, puis par id (déterminisme : deux poses identiques ne dépendent pas de l'ordre reçu). */
function trier(plages: PlageEnveloppe[]): PlageEnveloppe[] {
  return plages.sort(
    (a, b) => a.debut - b.debut || a.fin - b.fin || (a.effetId < b.effetId ? -1 : a.effetId > b.effetId ? 1 : 0),
  );
}

/** Fusionne les plages qui se chevauchent ou que sépare moins de `ECART_FUSION_IMAGES` images. */
function fusionner(triees: readonly PlageEnveloppe[]): PlageEnveloppe[] {
  const fusion: PlageEnveloppe[] = [];
  for (const plage of triees) {
    const derniere = fusion[fusion.length - 1];
    if (derniere && plage.debut - derniere.fin - 1 < ECART_FUSION_IMAGES) {
      derniere.fin = Math.max(derniere.fin, plage.fin);
      continue;
    }
    fusion.push({ ...plage });
  }
  return fusion;
}

/**
 * Les plages d'images à rendre pour les effets qui enveloppent la vidéo, d'après les poses du distributeur.
 *
 * `catalogue` est celui du rythme (`CATALOGUE_EFFETS_RYTHME`) : il donne la portée de chaque `effetId`. Rien à
 * rendre, des plages, ou toute la vidéo (`mode: "entier"` quand les plages couvrent plus de 60 % des images).
 * Déterministe et totale : à entrée égale, résultat égal ; aucune entrée ne fait lever.
 */
export function plagesEnveloppe(
  poses: readonly PoseEffet[],
  catalogue: readonly DescripteurEffet[],
  e: EntreeEnveloppe,
): PlagesEnveloppe {
  const dureeImages = fini(e?.dureeImages) && e.dureeImages > 0 ? Math.trunc(e.dureeImages) : 0;
  if (dureeImages === 0) return { mode: "aucun", plages: [] };
  const ips = cadence(e?.ips);
  const ids = idsEnveloppants(catalogue);

  const brutes: PlageEnveloppe[] = [];
  for (const pose of tableau<PoseEffet>(poses)) {
    const plage = plageDePose(pose, ids, ips);
    if (plage) brutes.push(plage);
  }
  if (brutes.length === 0) return { mode: "aucun", plages: [] };

  // Fusion AVANT bornage (ordre de la fiche) : deux poses qui se touchent autour de la fin de la vidéo n'en font
  // qu'une, et le rognage des zones interdites s'applique ensuite à la plage entière.
  const fusion = fusionner(trier(brutes));

  // Zones interdites du montage : les 0,8 premières secondes et la dernière seconde. Elles sont DANS la vidéo, donc
  // borner à la vidéo puis rogner sur [premier ; dernier] revient à faire les deux.
  const premier = imagesDeSecondes(DEBUT_INTERDIT_SEC, ips);
  const dernier = dureeImages - 1 - imagesDeSecondes(FIN_INTERDITE_SEC, ips);
  const gardees: PlageEnveloppe[] = [];
  for (const plage of fusion) {
    const debut = Math.max(premier, plage.debut);
    const fin = Math.min(dernier, plage.fin);
    if (fin >= debut) gardees.push({ debut, fin, effetId: plage.effetId });
  }
  if (gardees.length === 0) return { mode: "aucun", plages: [] };

  const total = gardees.reduce((images, plage) => images + (plage.fin - plage.debut + 1), 0);
  if (total > PART_MAX_ENVELOPPE * dureeImages) return { mode: "entier", plages: [] };
  return { mode: "plages", plages: gardees };
}
