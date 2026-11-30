/**
 * EFFETS QUI ENVELOPPENT LA VIDÉO — fiche 30 du plan des effets V4 (Studio Axion IA).
 *
 * Les poses du rythme (`rythmeFacecam`, fiche 29) désignent des effets qui ne vivent pas DANS un plan : ils
 * recouvrent l'image entière et contiennent la vidéo (éventail de cartes, téléphone, cadre vertical, plein cadre).
 * Un tel effet ne se pose pas comme un calque : il se rend À PART, sur la plage d'images qu'il couvre, et le MP4
 * obtenu se recolle sur la vidéo (la chaîne le pose en carte plein écran, exactement comme un effet spécial). Cette
 * brique convertit donc les poses en demandes de rendu par plages :
 *
 *  - QUELLES plages : `plagesEnveloppe` (fiche 09) les calcule — images de 25 i/s, fusion des plages séparées par
 *    moins de 3 images, rognage des zones interdites du montage (0,8 s au début, 1 s à la fin), bornage à la vidéo.
 *    Rien n'est recalculé ici : la brique des plages reste la seule à décider ;
 *  - UNE composition par effet : l'identifiant de Racine est `<Nom>-<ratio>` (« EventailCartes-9x16 »,
 *    « TelephoneTroisD-16x9 »). Les noms sont dans `COMPOSITIONS_ENVELOPPES` : ce sont les quatre pièces de cette
 *    fiche, dessinées dans `studio-rendu/compositions/commune/ecrans-couverture/` ;
 *  - la vidéo source MUETTE est passée en `src` (`entree:piste`) : la composition lit le montage image à partir de
 *    `debutImage`, pour `images` images. Le son de la vidéo vit à part (piste `son.flac`) : il n'est jamais rendu ici ;
 *  - JAMAIS deux effets sur la même plage : une plage qui touche un effet spécial du monteur est abandonnée
 *    (« l'effet spécial du monteur gagne » : lui a été demandé, l'effet du rythme est proposé) ;
 *  - plus de 60 % de la vidéo couverte, `plagesEnveloppe` conseille de tout rendre d'un coup : cette fiche ne sait
 *    rendre que des plages, elle ne demande donc rien (`mode: "entier"`).
 *
 * INTERRUPTEUR `ENVELOPPES_RYTHME_ACTIVES` : ÉTEINT. La chaîne le lit (`effets-chaine.ts`) et le passe en `actif` ;
 * éteint, elle rend exactement ce qu'elle rendait avant la fiche (aucune demande). Sans `actif`, c'est le drapeau qui
 * décide : la brique ne demande jamais rien d'elle-même tant qu'il est éteint. Les quatre pièces sont éteintes de leur
 * côté aussi (`EVENTAIL_CARTES_ACTIF`, `TELEPHONE_3D_ACTIF`, `CADRE_VERTICAL_SOMBRE_ACTIF`, `PLEIN_ECRAN_ICONE_ACTIF`).
 *
 * PUR : aucune horloge, aucun réseau, aucun `Math.random`, aucun import de service ; les poses reçues ne sont jamais
 * modifiées. TOTALE : ne lève jamais (poses absentes ou illisibles, durée nulle, ratio non validé → aucune demande).
 */
import type { Intervalle } from "@/briques/coupes";
import { ENTREE_PISTE, type ParametresRenduEffet } from "@/briques/effets-speciaux";
import { DIMENSIONS_FACECAM, nomRatio } from "@/briques/formats-facecam/ratios";
import { IPS_ENVELOPPE, plagesEnveloppe, type PlageEnveloppe } from "@/briques/rythme-video/enveloppe-video";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import type { DemandeRendu } from "@/fournisseurs/types";
import type { RenduEffetFacecam } from "./effets-speciaux";

/** Interrupteur de la fiche : ÉTEINT (aucune demande tant qu'il n'est pas allumé). */
export const ENVELOPPES_RYTHME_ACTIVES = false;

/**
 * Nom de la composition de Racine de chaque effet d'enveloppe : les quatre pièces de la fiche, dans l'ordre du
 * catalogue du rythme. Un effet absent de cette table ne s'enveloppe pas (il vit dans le plan) : sa pose est ignorée.
 */
export const COMPOSITIONS_ENVELOPPES: Readonly<Record<string, string>> = Object.freeze({
  "eventail-cartes": "EventailCartes",
  "telephone-3d": "TelephoneTroisD",
  "cadre-vertical": "CadreVerticalSombre",
  "plein-ecran-icone": "PleinEcranIcone",
});

/**
 * Catalogue vu par `plagesEnveloppe` : les effets de cette fiche ENVELOPPENT la vidéo (leur composition contient
 * l'image entière). Le catalogue du rythme les décrit « calque » — c'est la seule chose qui change ici, et elle est
 * dite : les autres effets du catalogue gardent leur portée, donc leurs poses ne font aucune plage.
 */
const CATALOGUE_ENVELOPPES: readonly DescripteurEffet[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => Object.hasOwn(COMPOSITIONS_ENVELOPPES, d.id)).map((d) =>
    Object.freeze({ ...d, portee: "plein-cadre" as const }),
  ),
);

/** Propriétés d'une composition d'enveloppe : la vidéo source MUETTE et la plage d'images à lire. */
export interface ProprietesEnveloppe {
  largeur: number;
  hauteur: number;
  fps: number;
  /** Nombre d'images rendues : la durée de la composition (la plage entière). */
  images: number;
  /** Vidéo source MUETTE, `entree:piste` : le montage image de la chaîne, dont le son vit à part. */
  src: string;
  /** Première image de la source lue par la composition (celle du début de la plage). */
  debutImage: number;
}

/** Un rendu d'enveloppe : ce que la chaîne soumet, et où le MP4 se pose (carte plein écran sur la plage). */
export interface RenduEnveloppe extends RenduEffetFacecam {
  /** Demande de rendu de la plage (opération `composition` existante, sans mode) ; l'adresse de dépôt est signée à la
   *  soumission par la chaîne, qui ajoute le CRF des effets (`effetChaine`). */
  demande: DemandeRendu;
}

/** Ce que la conversion a besoin de savoir de la vidéo et du montage. */
export interface EntreeEnveloppes {
  /** Poses du distributeur du rythme (`ResultatRythmeFacecam.poses`), en temps du MONTAGE. */
  poses: readonly PoseEffet[];
  /**
   * Interrupteur de la fiche : absent, `ENVELOPPES_RYTHME_ACTIVES` (ÉTEINT) décide — c'est le cas de la chaîne.
   * `true` force la conversion (allumage, tests de la brique) ; `false` ne demande rien.
   */
  actif?: boolean;
  /** Ratio de la vidéo (« 9:16 » par défaut). */
  ratio?: RatioEffet;
  /** Durée de la vidéo montée (s) : les plages sont bornées à ses images. */
  dureeSec: number;
  /** Clé R2 de la vidéo source MUETTE (entrée `piste` de chaque demande). */
  sourceCle: string;
  /** Préfixe des clés R2 des MP4 rendus (ex. `…/effets`). */
  prefixe: string;
  /** Plages (s) déjà prises par un effet spécial du monteur : elles gagnent, la plage du rythme tombe. */
  occupe?: readonly Intervalle[];
}

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/** Identifiant de rendu : même règle que les effets spéciaux (`effets-chaine.ts`), pour des clés R2 lisibles. */
const idRendu = (cle: string, essai = 0) => `${cle.replace(/[^A-Za-z0-9_-]/g, "-").slice(-120)}${essai ? `-e${essai}` : ""}`;

/**
 * Identifiant de la composition de Racine d'un effet pour un ratio : `<Nom>-9x16` ou `<Nom>-16x9`. `undefined` quand
 * l'effet n'est pas un effet d'enveloppe de cette fiche, ou quand le catalogue ne valide pas ce ratio (il ne valide
 * que 9:16 et 16:9 : un 4:5 ou un 1:1 ne se demande pas).
 */
export function compositionEnveloppe(effetId: string, ratio: RatioEffet = "9:16"): string | undefined {
  if (typeof effetId !== "string" || !Object.hasOwn(COMPOSITIONS_ENVELOPPES, effetId)) return undefined;
  const descripteur = CATALOGUE_ENVELOPPES.find((d) => d.id === effetId);
  if (!descripteur || !descripteur.ratios.includes(ratio)) return undefined;
  return `${COMPOSITIONS_ENVELOPPES[effetId]}-${nomRatio(ratio)}`;
}

/**
 * La plage `[debutSec, finSec[` touche-t-elle l'intervalle occupé ? Un intervalle illisible n'occupe rien ; deux
 * plages qui se touchent bord à bord (fin de l'une = début de l'autre) ne se chevauchent pas.
 */
function chevauche(debutSec: number, finSec: number, occupe: Intervalle | undefined): boolean {
  if (!occupe || !fini(occupe.debutSec) || !fini(occupe.finSec)) return false;
  return debutSec < occupe.finSec - 1e-9 && occupe.debutSec < finSec - 1e-9;
}

/** Un rendu par plage : la composition de l'effet, la plage d'images, la source muette et la clé R2 du MP4. */
function renduDePlage(plage: PlageEnveloppe, composition: string, o: { largeur: number; hauteur: number; sourceCle: string; prefixe: string }): RenduEnveloppe {
  const images = plage.fin - plage.debut + 1;
  const cle = `${o.prefixe}/enveloppes/${plage.effetId}-${plage.debut}.mp4`;
  const proprietes: ProprietesEnveloppe = { largeur: o.largeur, hauteur: o.hauteur, fps: IPS_ENVELOPPE, images, src: `entree:${ENTREE_PISTE}`, debutImage: plage.debut };
  const parametres = { composition, proprietes };
  const demande: DemandeRendu = { idRendu: idRendu(cle), operation: "composition", file: "longue", entrees: {}, sortie: { urlDepot: "", cle }, parametres: parametres as unknown as Record<string, unknown> };
  return {
    passageId: `enveloppe-${plage.effetId}-${plage.debut}`,
    cle,
    // Les compositions sont lues par `parametres.proprietes` (même chemin que les effets spéciaux) : le type de
    // `RenduEffetFacecam` sert de contrat de passage, la forme des propriétés est celle d'une composition d'enveloppe.
    parametres: parametres as unknown as ParametresRenduEffet,
    entrees: { [ENTREE_PISTE]: o.sourceCle },
    debutSec: plage.debut / IPS_ENVELOPPE,
    finSec: (plage.fin + 1) / IPS_ENVELOPPE,
    demande,
  };
}

/**
 * Les demandes de rendu des effets qui enveloppent la vidéo : une par plage d'images couverte par une pose retenue,
 * dans l'ordre des plages (début croissant). Interrupteur éteint, aucune pose retenue, durée nulle, ratio non
 * validé : liste vide. Déterministe et totale : à entrée égale, résultat égal ; aucune entrée ne fait lever.
 */
export function demandesEnveloppes(e: EntreeEnveloppes): RenduEnveloppe[] {
  if (!(e?.actif ?? ENVELOPPES_RYTHME_ACTIVES)) return [];
  const dureeSec = fini(e?.dureeSec) ? Math.max(0, e.dureeSec) : 0;
  const dureeImages = Math.round(dureeSec * IPS_ENVELOPPE);
  const ratio = e?.ratio ?? "9:16";
  const dimensions = DIMENSIONS_FACECAM[ratio];
  if (dureeImages <= 0 || !dimensions) return [];

  const decision = plagesEnveloppe(Array.isArray(e?.poses) ? e.poses : [], CATALOGUE_ENVELOPPES, { ips: IPS_ENVELOPPE, dureeImages });
  // « aucun » : rien à rendre. « entier » (plus de 60 % de la vidéo) : cette fiche ne rend que des plages.
  if (decision.mode !== "plages") return [];

  const occupe = Array.isArray(e.occupe) ? e.occupe : [];
  const rendus: RenduEnveloppe[] = [];
  for (const plage of decision.plages) {
    const debutSec = plage.debut / IPS_ENVELOPPE;
    const finSec = (plage.fin + 1) / IPS_ENVELOPPE;
    // L'effet spécial du monteur gagne : sa plage est abandonnée en entier (une plage à moitié rendue couperait
    // l'animation de l'effet, qui part de son début).
    if (occupe.some((o) => chevauche(debutSec, finSec, o))) continue;
    const composition = compositionEnveloppe(plage.effetId, ratio);
    if (!composition) continue;
    rendus.push(renduDePlage(plage, composition, { ...dimensions, sourceCle: e.sourceCle, prefixe: e.prefixe }));
  }
  return rendus;
}
