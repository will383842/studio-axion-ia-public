/**
 * EFFETS QUI ENVELOPPENT LA VIDÉO — fiche 30 du plan des effets V4 (Studio Axion IA).
 *
 * Le distributeur du rythme (fiche 29, `rythmeFacecam`) POSE des effets sur la vidéo. Ceux qui ENVELOPPENT la vidéo
 * ne se posent pas DANS un plan : il faut les rendre à part puis les recoller. Deux familles :
 *  - l'éventail de cartes, le téléphone 3D et le cadre vertical : leur composition reçoit la vidéo source en `src`
 *    (elle l'enveloppe), même si leur portée au catalogue du rythme est « calque » ;
 *  - les effets de portée « plein-cadre » (`fin-logo-noir` ici) : ils recouvrent toute l'image.
 * Cette brique convertit leurs poses en DEMANDES DE RENDU PAR PLAGES, prêtes pour l'opération `composition` :
 *
 *  - QUELLES PLAGES : la brique de la fiche 09 (`plagesEnveloppe`) les calcule — millisecondes → images à 25 i/s,
 *    fusion quand deux plages sont séparées de moins de 3 images, zones interdites du montage retirées (les 0,8
 *    premières secondes et la dernière seconde, les mêmes que le zoom gratuit), bascule en « entier » au-delà de
 *    60 % de la vidéo (tout est alors rendu d'un coup, sous le nom de l'effet qui commence le plus tôt) ;
 *  - UNE COMPOSITION PAR EFFET : l'id de Racine est `<Nom>-9x16` en 1080×1920 et `<Nom>-16x9` en 1920×1080 ;
 *  - LA VIDÉO SOURCE EST PASSÉE MUETTE EN `src` (`entree:source`, remplacée par l'adresse signée à la soumission) ;
 *    les compositions qui ne la lisent pas ne reçoivent aucune entrée ;
 *  - JAMAIS DEUX EFFETS SUR LA MÊME PLAGE : les plages tenues par un effet spécial du monteur sont retirées avant
 *    (l'effet spécial GAGNE) ; une plage coupée en deux garde sa plus longue partie libre, une plage entièrement
 *    tenue ne donne aucune demande ;
 *  - ÉTEINT : sans pose (c'est le cas quand `rythmeVideo.<générateur>` est éteint, le défaut), aucune demande n'est
 *    bâtie et `effets-chaine.ts` rend exactement ce qu'il rendait avant cette fiche.
 *
 * Effets qui enveloppent la vidéo mais ne sont PAS rendus ici, faute d'id de Racine ou de contenu porté par une pose :
 * `plein-ecran-icone` et `revelation-logo` (leurs mots et leur logo ne sont pas dans une pose), `noir-blanc-tampon` et
 * `etape-fond-flou` (aucune composition `<Nom>-9x16` / `<Nom>-16x9` dans Racine). Voir RESTE.md.
 *
 * LA FICHE br-feutre-pose-v1 (le trait au feutre, X1-09) convertit ici les poses de l'effet `feutre` : le feutre ne se
 * pose pas DANS un plan (portée « calque ») et ne lit pas la vidéo source, mais il DÉCORE le mot fort que la pose
 * désigne. Une pose → une demande pour la composition `TraitFeutre-<ratio>` (les planches de Racine), bâtie AVEC
 * l'objet feutre inscrit (`objets-2027`) : c'est lui qui VALIDE la zone du trait, donc jamais sur le visage ni sur la
 * bande des sous-titres. Le genre (entourage ou soulignement) vient de la graine fixe et de l'index du mot — jamais
 * d'un hasard libre. Sans mot (index inconnu, mot vide), sans pose ou sur un ratio sans composition : rien n'est
 * demandé, et `effets-chaine.ts` rend exactement ce qu'il rendait avant cette fiche.
 *
 * PUR : aucune horloge, aucun réseau, aucun `Math.random`, aucun import de service, aucun effet de bord (les poses
 * reçues ne sont jamais modifiées). TOTALE : ne lève jamais ; une entrée illisible (poses absentes, durée nulle,
 * ratio sans composition) rend `{ mode: "aucun", demandes: [] }`. Déterministe : à entrée égale, sortie égale.
 */
import type { Intervalle } from "@/briques/coupes";
import { aleaGraine } from "@/briques/motion/petits-objets/graine";
import { OBJET_FEUTRE_ENTOURAGE, OBJET_FEUTRE_SOULIGNEMENT } from "@/briques/motion/petits-objets/objets-2027";
import type { GenreTraitFeutre } from "@/briques/motion/petits-objets/trait-feutre";
import type { TonObjet, ZoneObjet } from "@/briques/motion/petits-objets/contrat";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, PoseEffet } from "@/briques/rythme-video/effets/contrat";
import { plagesEnveloppe, PORTEES_ENVELOPPANTES, type PlageEnveloppe } from "@/briques/rythme-video/enveloppe-video";
import { DEBUT_INTERDIT_SEC, FIN_INTERDITE_SEC } from "@/briques/zoom-gratuit/regles";
import type { DemandeRendu } from "@/fournisseurs/types";

/** Cadence de travail du rythme et des effets (`IPS_ENVELOPPE`) : les plages sont en images de 1/25 s. */
export const FPS_ENVELOPPES = 25;

/** Les deux ratios qui ont une composition dans Racine (`<Nom>-9x16` / `<Nom>-16x9`). */
export type RatioEnveloppe = "9:16" | "16:9";

/** Largeur de la toile de chaque ratio (1080 en 9:16, 1920 en 16:9). */
export const LARGEURS_ENVELOPPES: Readonly<Record<RatioEnveloppe, number>> = Object.freeze({ "9:16": 1080, "16:9": 1920 });

/** Hauteur de la toile de chaque ratio (1920 en 9:16, 1080 en 16:9). */
export const HAUTEURS_ENVELOPPES: Readonly<Record<RatioEnveloppe, number>> = Object.freeze({ "9:16": 1920, "16:9": 1080 });

/** Nom de l'entrée de la vidéo source dans la demande (`entree:source`), toujours MUETTE dans la composition. */
export const ENTREE_SOURCE = "source";

/**
 * CRF des effets qui enveloppent la vidéo : même valeur que `CRF_EFFETS` d'`effets-chaine.ts` (la piste montée est en
 * 10 bits, l'effet dure quelques secondes) ; recopiée ici pour ne pas importer `effets-chaine.ts`, qui importe ce
 * fichier.
 */
export const CRF_ENVELOPPES = 10;

/** Nombre de cartes de l'éventail selon le ratio : 3 en 9:16, 4 en 16:9 (comme les planches de la fiche 26). */
export const CARTES_EVENTAIL: Readonly<Record<RatioEnveloppe, number>> = Object.freeze({ "9:16": 3, "16:9": 4 });

/** Ce qu'une plage donne à la composition : la vidéo source (muette), les images de la plage et la toile. */
export interface ContextePlage {
  /** Adresse d'entrée de la vidéo source MUETTE (`entree:source`), remplacée par l'adresse signée à la soumission. */
  source: string;
  /** Première image de la plage (comprise). */
  debutImage: number;
  /** Nombre d'images de la plage. */
  dureeImages: number;
  ratio: RatioEnveloppe;
  largeur: number;
  hauteur: number;
  /** Cadence des images de la plage (absente : `FPS_ENVELOPPES`). */
  imagesParSec?: number;
}

/** Un effet qui enveloppe la vidéo : son id au catalogue, sa composition dans Racine, ses propriétés. */
export interface EffetEnveloppant {
  /** Id du catalogue du rythme (`rythme-video/effets/catalogue.ts`). */
  id: string;
  /** Nom de la composition dans Racine : les ids rendus sont `<Nom>-9x16` et `<Nom>-16x9`. */
  nom: string;
  /** L'effet lit la vidéo source : elle lui est passée en `src`, toujours muette. */
  litSource: boolean;
  /** Propriétés de la composition pour une plage (aucune horloge, aucun hasard : que des nombres de la plage). */
  proprietes: (c: ContextePlage) => Record<string, unknown>;
}

/**
 * Les effets qui enveloppent la vidéo, dans l'ordre de la fiche : l'éventail, le téléphone, le cadre (leur
 * composition reçoit la vidéo source) et le plein cadre (`fin-logo-noir`). Table gelée.
 */
export const EFFETS_ENVELOPPANTS: readonly EffetEnveloppant[] = Object.freeze([
  {
    id: "eventail-cartes",
    nom: "EventailCartes",
    litSource: true,
    // 2 à 4 cartes verticales : la même vidéo source dans chaque carte, l'ouverture part de la première image.
    proprietes: ({ source, debutImage, ratio }) => ({
      sources: Array.from({ length: CARTES_EVENTAIL[ratio] }, () => ({ src: source, debutImage })),
      debut: 0,
      fond: "noir",
    }),
  },
  {
    id: "telephone-3d",
    nom: "TelephoneTroisD",
    litSource: true,
    // Un seul téléphone : le mode suit le ratio, comme les planches (inclinaison en 9:16, bascule en 16:9).
    proprietes: ({ source, debutImage, ratio }) => ({ src: source, debutImage, mode: ratio === "9:16" ? "incline" : "bascule", n: 1, debut: 0 }),
  },
  {
    id: "cadre-vertical",
    nom: "CadreVerticalSombre",
    litSource: true,
    proprietes: ({ source, debutImage }) => ({ src: source, debutImage }),
  },
  {
    id: "fin-logo-noir",
    nom: "FinLogoNoir",
    litSource: false,
    // Effet plein cadre : il ne lit pas la vidéo, sa durée est celle de la plage (bornée par la composition).
    proprietes: ({ dureeImages, largeur, hauteur, imagesParSec = FPS_ENVELOPPES }) => ({ largeur, hauteur, dureeMs: Math.round((dureeImages / imagesParSec) * 1000), fps: imagesParSec }),
  },
]);

/** L'effet enveloppant d'un id, ou `undefined` : un id inconnu ne donne aucune demande. */
export function effetEnveloppant(effetId: unknown): EffetEnveloppant | undefined {
  return typeof effetId === "string" ? EFFETS_ENVELOPPANTS.find((e) => e.id === effetId) : undefined;
}

/**
 * Catalogue lu par la brique de la fiche 09 : les effets de la table, avec la portée « enveloppe-video » pour ceux
 * dont la composition reçoit la vidéo en `src` (l'éventail, le téléphone et le cadre ont la portée « calque » au
 * catalogue : c'est cette fiche qui dit qu'ils enveloppent la vidéo). Tout le reste du catalogue est ignoré.
 */
const CATALOGUE_ENVELOPPANT: readonly DescripteurEffet[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_ENVELOPPANTS.some((e) => e.id === d.id)).map((d) =>
    PORTEES_ENVELOPPANTES.includes(d.portee) ? d : Object.freeze({ ...d, portee: "enveloppe-video" as const }),
  ),
);

/** Ce que la conversion a besoin de savoir du montage. */
export interface EntreeEnveloppesRythme {
  /**
   * Poses du distributeur (sortie de `rythmeFacecam`), en millisecondes du MONTAGE. Absentes ou vides : rien n'est
   * demandé (c'est le cas quand le réglage du rythme est éteint : le défaut).
   */
  poses?: readonly PoseEffet[];
  /** Ratio de sortie : « 9:16 » ou « 16:9 » (les seuls qui ont une composition). */
  ratio: unknown;
  /** Durée de la vidéo montée (s) : elle fixe le nombre d'images et les zones interdites. */
  dureeSec: number;
  /** Préfixe des clés R2 des effets (`facecam/<vidéo>/<version>/effets`). */
  prefixe: string;
  /** Clé R2 de la piste montée : la vidéo source MUETTE passée en `src`. */
  sourceCle: string;
  /** Plages (s, temps du montage) déjà tenues par un effet spécial du monteur : l'effet spécial GAGNE. */
  occupees?: readonly Intervalle[];
  /** Cadence de la vidéo montée (absente : `FPS_ENVELOPPES`, et la demande ne la porte pas). */
  imagesParSec?: number;
}

/** Une demande de rendu par plage : de quoi bâtir l'opération `composition` de studio-rendu. */
export interface DemandeEnveloppe {
  /** Effet de la plage (id du catalogue du rythme). */
  effetId: string;
  /** Composition de Racine, ratio compris (`EventailCartes-9x16`). */
  composition: string;
  /** Clé R2 du MP4 rendu. */
  cle: string;
  /** Première seconde de la plage. */
  debutSec: number;
  /** Fin de la plage (exclue : `(dernière image + 1) / 25`). */
  finSec: number;
  /** Entrées de la demande : la vidéo source quand l'effet la lit (`entree:source` → clé R2). */
  entrees: Record<string, string>;
  /** Paramètres de l'opération `composition` sans mode (`composition` + `proprietes`). */
  parametres: { composition: string; proprietes: Record<string, unknown> };
  /** Cadence de la demande, seulement si l'entrée la donnait. */
  imagesParSec?: number;
}

/** Décision : rien à rendre, ou les demandes des plages retenues. */
export interface EnveloppesRythme {
  mode: "aucun" | "plages" | "entier";
  demandes: DemandeEnveloppe[];
}

/** Un effet suivi par la chaîne (`EffetChaine` d'`effets-chaine.ts`), sans l'import qui ferait un cycle. */
export interface EffetEnveloppeChaine {
  id: string;
  demande: DemandeRendu;
  statut: "attente";
  essais: number;
  debutSec: number;
  finSec: number;
  lectures: Record<string, string>;
}

const aucun = (): EnveloppesRythme => ({ mode: "aucun", demandes: [] });

/** Nombre d'images d'une durée en secondes (0 pour une durée illisible ou nulle). */
const images = (secondes: number, ips = FPS_ENVELOPPES): number => (Number.isFinite(secondes) && secondes > 0 ? Math.max(0, Math.round(secondes * ips)) : 0);

/** Cadence retenue : celle donnée si elle est lisible, `FPS_ENVELOPPES` sinon. */
const cadenceDe = (valeur: unknown): number => (typeof valeur === "number" && Number.isFinite(valeur) && valeur > 0 ? valeur : FPS_ENVELOPPES);

/** Le ratio demandé, ou `undefined` : seuls 9:16 et 16:9 ont une composition. */
const ratioRetenu = (valeur: unknown): RatioEnveloppe | undefined => (valeur === "9:16" || valeur === "16:9" ? valeur : undefined);

/**
 * Id de l'effet qui commence le plus tôt (à égalité : celui qui finit le plus tôt, puis l'id le plus petit) : c'est
 * lui qui porte la plage entière quand la brique bascule en « entier » — même règle que la fusion de la fiche 09,
 * qui garde le nom de l'effet qui commence le plus tôt.
 */
function premierEffetEnveloppant(poses: readonly PoseEffet[]): string | undefined {
  let meilleur: { effetId: string; debutMs: number; finMs: number } | undefined;
  for (const pose of poses) {
    if (!pose || typeof pose.effetId !== "string" || !effetEnveloppant(pose.effetId)) continue;
    const debutMs = Number.isFinite(pose.debutMs) ? pose.debutMs : 0;
    const finMs = Number.isFinite(pose.finMs) ? pose.finMs : 0;
    if (!meilleur || debutMs < meilleur.debutMs || (debutMs === meilleur.debutMs && (finMs < meilleur.finMs || (finMs === meilleur.finMs && pose.effetId < meilleur.effetId)))) {
      meilleur = { effetId: pose.effetId, debutMs, finMs };
    }
  }
  return meilleur?.effetId;
}

/** La vidéo entière, hors zones interdites : la plage du mode « entier » (tout rendre d'un coup). */
function plageEntiere(poses: readonly PoseEffet[], dureeImages: number, ips = FPS_ENVELOPPES): PlageEnveloppe | undefined {
  const effetId = premierEffetEnveloppant(poses);
  if (!effetId) return undefined;
  const debut = images(DEBUT_INTERDIT_SEC, ips);
  const fin = dureeImages - 1 - images(FIN_INTERDITE_SEC, ips);
  return fin >= debut ? { debut, fin, effetId } : undefined;
}

/**
 * Bornes en images d'un intervalle en secondes. Les millisecondes deviennent des images AVANT l'arrondi (mêmes
 * règles que la brique de la fiche 09) : un 2,2 s mal représenté en binaire ne glisse pas d'une image.
 */
function bornesImages(intervalle: Intervalle, ips = FPS_ENVELOPPES): { debut: number; fin: number } | undefined {
  if (!intervalle || !Number.isFinite(intervalle.debutSec) || !Number.isFinite(intervalle.finSec)) return undefined;
  return {
    debut: Math.floor((Math.round(intervalle.debutSec * 1000) * ips) / 1000),
    fin: Math.ceil((Math.round(intervalle.finSec * 1000) * ips) / 1000) - 1,
  };
}

/**
 * La plus longue partie d'une plage que les plages occupées ne touchent pas (une image est occupée dès qu'un
 * intervalle la touche). `undefined` : toute la plage est occupée.
 */
function plusLonguePartieLibre(plage: PlageEnveloppe, occupees: readonly Intervalle[], ips = FPS_ENVELOPPES): { debut: number; fin: number } | undefined {
  let parties: { debut: number; fin: number }[] = [{ debut: plage.debut, fin: plage.fin }];
  for (const occupee of occupees) {
    const bornes = bornesImages(occupee, ips);
    if (!bornes) continue;
    const { debut, fin } = bornes;
    const suite: { debut: number; fin: number }[] = [];
    for (const partie of parties) {
      if (fin < partie.debut || debut > partie.fin) {
        suite.push(partie);
        continue;
      }
      if (debut > partie.debut) suite.push({ debut: partie.debut, fin: debut - 1 });
      if (fin < partie.fin) suite.push({ debut: fin + 1, fin: partie.fin });
    }
    parties = suite;
  }
  let meilleure: { debut: number; fin: number } | undefined;
  for (const partie of parties) if (!meilleure || partie.fin - partie.debut > meilleure.fin - meilleure.debut) meilleure = partie;
  return meilleure;
}

/** Clé R2 d'une demande : le préfixe des effets, l'effet et la première image de la plage (unique et stable). */
const cleDe = (prefixe: string, effetId: string, debutImage: number): string => `${prefixe}/enveloppe-${effetId}-${debutImage}.mp4`;

/** Identifiant de rendu : la clé, réduite comme celle des effets spéciaux (idempotent d'une reprise à l'autre). */
const idRendu = (cle: string): string => cle.replace(/[^A-Za-z0-9_-]/g, "-").slice(-120);

/** Bâtit la demande d'une plage libre, pour l'effet qui la porte. */
function demandeDe(effet: EffetEnveloppant, plage: { debut: number; fin: number }, ratio: RatioEnveloppe, e: EntreeEnveloppesRythme): DemandeEnveloppe {
  const composition = `${effet.nom}-${ratio.replace(":", "x")}`;
  const source = `entree:${ENTREE_SOURCE}`;
  const dureeImages = plage.fin - plage.debut + 1;
  const ips = cadenceDe(e.imagesParSec);
  const cadence = e.imagesParSec === undefined ? {} : { imagesParSec: ips };
  return {
    effetId: effet.id,
    composition,
    cle: cleDe(e.prefixe, effet.id, plage.debut),
    debutSec: plage.debut / ips,
    finSec: (plage.fin + 1) / ips,
    ...cadence,
    entrees: effet.litSource ? { [ENTREE_SOURCE]: e.sourceCle } : {},
    parametres: {
      composition,
      proprietes: effet.proprietes({ source, debutImage: plage.debut, dureeImages, ratio, largeur: LARGEURS_ENVELOPPES[ratio], hauteur: HAUTEURS_ENVELOPPES[ratio], ...cadence }),
    },
  };
}

/**
 * Les demandes de rendu des effets qui enveloppent la vidéo, d'après les poses du distributeur.
 *
 * Sans pose (réglage du rythme éteint), sans durée, ou sur un ratio sans composition : `{ mode: "aucun", demandes:
 * [] }`. Sinon une demande par plage retenue, dans l'ordre des plages, la composition de l'effet de la plage, la
 * vidéo source muette en `src` pour ceux qui la lisent.
 */
export function enveloppesRythme(e: EntreeEnveloppesRythme): EnveloppesRythme {
  const poses: readonly PoseEffet[] = Array.isArray(e?.poses) ? e.poses : [];
  const ratio = ratioRetenu(e?.ratio);
  const ips = cadenceDe(e?.imagesParSec);
  const dureeImages = images(e?.dureeSec, ips);
  if (!ratio || dureeImages === 0) return aucun();
  // La brique de la fiche 09 type sa cadence `25` mais compte avec le nombre reçu.
  const decision = plagesEnveloppe(poses, CATALOGUE_ENVELOPPANT, { ips: ips as 25, dureeImages });
  if (decision.mode === "aucun") return aucun();
  const plages: readonly PlageEnveloppe[] = decision.mode === "plages" ? decision.plages : [plageEntiere(poses, dureeImages, ips)].filter((p): p is PlageEnveloppe => !!p);
  const occupees: readonly Intervalle[] = Array.isArray(e.occupees) ? e.occupees : [];
  const demandes: DemandeEnveloppe[] = [];
  for (const plage of plages) {
    const effet = effetEnveloppant(plage.effetId);
    if (!effet) continue;
    // L'effet spécial du monteur gagne : la plage est rognée sur ce qu'il tient, vide : rien n'est demandé.
    const libre = plusLonguePartieLibre(plage, occupees, ips);
    if (!libre) continue;
    demandes.push(demandeDe(effet, libre, ratio, e));
  }
  // Toutes les plages tenues par un effet spécial : rien à rendre (la chaîne n'attend aucune demande).
  return demandes.length ? { mode: decision.mode, demandes } : aucun();
}

/**
 * La demande d'une plage au format d'un effet suivi par la chaîne (`EffetChaine`) : opération `composition` sans
 * mode, file longue, CRF des effets, adresse de dépôt signée. `lectures` porte les clés R2 à signer en lecture à la
 * soumission (`entree:source` → la vidéo source).
 */
export function effetEnveloppeChaine(demande: DemandeEnveloppe, urlDepot: string): EffetEnveloppeChaine {
  return {
    id: `enveloppe-${demande.effetId}-${Math.round(demande.debutSec * cadenceDe(demande.imagesParSec))}`,
    demande: {
      idRendu: idRendu(demande.cle),
      operation: "composition",
      file: "longue",
      entrees: {},
      sortie: { urlDepot, cle: demande.cle },
      parametres: { ...demande.parametres, crf: CRF_ENVELOPPES } as unknown as Record<string, unknown>,
    },
    statut: "attente",
    essais: 0,
    debutSec: demande.debutSec,
    finSec: demande.finSec,
    lectures: demande.entrees,
  };
}

/* ================================================================================================================== */
/* LE FEUTRE (fiche br-feutre-pose-v1) : le trait au feutre — entourage ou soulignement — sur le mot fort du rythme    */
/* ================================================================================================================== */

/** Id du descripteur du catalogue (`rythme-video/effets/catalogue.ts`) que cette section convertit. */
export const ID_FEUTRE = "feutre";

/** Nom de la composition dans Racine : les ids rendus sont `<Nom>-9x16` et `<Nom>-16x9` (planches X1-09). */
export const COMPOSITION_FEUTRE = "TraitFeutre";

/**
 * Graine FIXE du feutre : elle ne choisit que le GENRE du trait (aucun hasard libre, comme `GRAINE_RYTHME` du
 * distributeur). Deux appels identiques rendent donc le même genre pour le même mot.
 */
export const GRAINE_FEUTRE = 2027;

/** Taille du mot marqué, en px : celle des planches de Racine (96 en 9:16, 84 en 16:9). */
export const TAILLE_MOT_FEUTRE: Readonly<Record<RatioEnveloppe, number>> = Object.freeze({ "9:16": 96, "16:9": 84 });

/** Fond du trait : les planches du feutre se rendent sur le noir de la charte. */
export const FOND_FEUTRE = "noir";

/**
 * Zones du trait en % du cadre, celles des planches de Racine : le soulignement court JUSTE AU-DESSUS de la bande des
 * sous-titres (y 59,5 → 61,5), l'entourage JUSTE EN DESSOUS (y 72 → 90 en 9:16, 72 → 92 en 16:9). Les deux évitent la
 * zone du visage et la bande des sous-titres — c'est l'objet inscrit qui le garantit (voir `valider` ci-dessous).
 */
export const ZONES_FEUTRE: Readonly<Record<RatioEnveloppe, Readonly<Record<GenreTraitFeutre, ZoneObjet>>>> = Object.freeze({
  "9:16": Object.freeze({
    soulignement: Object.freeze({ x: 12, y: 59.5, largeur: 76, hauteur: 2 }),
    entourage: Object.freeze({ x: 10, y: 72, largeur: 80, hauteur: 18 }),
  }),
  "16:9": Object.freeze({
    soulignement: Object.freeze({ x: 12, y: 59.5, largeur: 76, hauteur: 2 }),
    entourage: Object.freeze({ x: 10, y: 72, largeur: 80, hauteur: 20 }),
  }),
});

/** Ton du trait par genre : l'entourage MARQUE le mot (accent), le soulignement l'accompagne (neutre) — planches. */
export const TONS_FEUTRE: Readonly<Record<GenreTraitFeutre, TonObjet>> = Object.freeze({ entourage: "accent", soulignement: "neutre" });

/**
 * L'objet feutre INSCRIT (`objets-2027`, pièce pure `trait-feutre.ts`) : c'est lui qui valide la zone de chaque genre.
 * Sa `valider` refuse une boîte qui touche le visage ou la bande des sous-titres, sort du cadre, ou dépasse 60 % de la
 * surface : une zone refusée ne donne aucune demande (jamais de trait posé à l'aveugle).
 */
const OBJETS_FEUTRE = Object.freeze({ entourage: OBJET_FEUTRE_ENTOURAGE, soulignement: OBJET_FEUTRE_SOULIGNEMENT });

/** Mot du montage, réduit à ce que le feutre marque : son texte (compatible `MotHorodate`). */
export interface MotFeutre {
  mot: string;
}

/** Ce que la conversion du feutre a besoin de savoir du montage. */
export interface EntreeFeutresRythme {
  /** Poses du distributeur (`rythmeFacecam`), en millisecondes du MONTAGE. Absentes ou vides : rien n'est demandé. */
  poses?: readonly PoseEffet[];
  /** Mots du montage, dans l'ordre : `PoseEffet.motIndex` les indexe. Le feutre marque le mot de la pose. */
  mots?: readonly MotFeutre[];
  /** Ratio de sortie : « 9:16 » ou « 16:9 » (les seuls qui ont une composition). */
  ratio: unknown;
  /** Durée de la vidéo montée (s) : elle fixe le nombre d'images et les zones interdites. */
  dureeSec: number;
  /** Préfixe des clés R2 des effets (`facecam/<vidéo>/<version>/effets`). */
  prefixe: string;
  /** Graine du genre du trait (défaut `GRAINE_FEUTRE`) : une graine illisible retombe sur le défaut. */
  graine?: number;
  /** Cadence de la vidéo montée (absente : `FPS_ENVELOPPES`, et la demande ne la porte pas). */
  imagesParSec?: number;
}

/** Une demande de rendu du feutre : de quoi bâtir l'opération `composition` de studio-rendu. */
export interface DemandeFeutre {
  /** Effet de la pose (id du catalogue du rythme). */
  effetId: string;
  /** Index du mot marqué (temps du montage) : c'est lui qui nomme la clé et l'identifiant de rendu. */
  motIndex: number;
  /** Genre du trait : `entourage` (contour fermé) ou `soulignement` (trait ouvert). */
  genre: GenreTraitFeutre;
  /** Composition de Racine, ratio compris (`<Nom>-9x16`). */
  composition: string;
  /** Clé R2 du MP4 rendu. */
  cle: string;
  /** Première seconde de la plage. */
  debutSec: number;
  /** Fin de la plage (exclue : `(dernière image + 1) / 25`). */
  finSec: number;
  /** Entrées de la demande : toujours vides, le feutre ne lit PAS la vidéo source. */
  entrees: Record<string, string>;
  /** Paramètres de l'opération `composition` sans mode (`composition` + `proprietes`). */
  parametres: { composition: string; proprietes: Record<string, unknown> };
  /** Cadence de la demande, seulement si l'entrée la donnait. */
  imagesParSec?: number;
}

/** Décision du feutre : rien à rendre, ou les demandes des poses retenues (jamais « entier » : un trait est bref). */
export interface FeutresRythme {
  mode: "aucun" | "plages";
  demandes: DemandeFeutre[];
}

const aucunFeutre = (): FeutresRythme => ({ mode: "aucun", demandes: [] });

/** Genre du trait : tiré de la graine fixe et de l'index du mot (`aleaGraine`), jamais d'un hasard libre. */
const genreFeutre = (graine: number, motIndex: number): GenreTraitFeutre => (aleaGraine(graine, motIndex) < 0.5 ? "entourage" : "soulignement");

/** Graine retenue : celle demandée si c'est un entier ≥ 0, `GRAINE_FEUTRE` sinon. */
const graineFeutre = (valeur: unknown): number => (Number.isInteger(valeur) && (valeur as number) >= 0 && (valeur as number) <= 0xffffffff ? (valeur as number) : GRAINE_FEUTRE);

/** Clé R2 d'une demande : le préfixe des effets, le mot marqué et la première image de la plage (unique et stable). */
const cleFeutre = (prefixe: string, motIndex: number, debutImage: number): string => `${prefixe}/feutre-${motIndex}-${debutImage}.mp4`;

/** Le mot d'une pose, ou `undefined` : index inconnu, hors liste, ou mot vide (le feutre ne marque rien). */
function motDeLaPose(pose: PoseEffet, mots: readonly MotFeutre[]): string | undefined {
  if (!Number.isInteger(pose.motIndex) || pose.motIndex < 0 || pose.motIndex >= mots.length) return undefined;
  const mot = mots[pose.motIndex]?.mot;
  return typeof mot === "string" && mot !== "" ? mot : undefined;
}

/**
 * La demande d'une pose retenue : la composition du ratio, le mot marqué, la zone du genre VALIDÉE par l'objet inscrit
 * et la plage ramenée aux images du montage (bornes comprises).
 */
function demandeFeutre(pose: PoseEffet, mot: string, genre: GenreTraitFeutre, ratio: RatioEnveloppe, graine: number, prefixe: string, plage: { debut: number; fin: number }, imagesParSec?: number): DemandeFeutre {
  const composition = `${COMPOSITION_FEUTRE}-${ratio.replace(":", "x")}`;
  return {
    effetId: ID_FEUTRE,
    motIndex: pose.motIndex,
    genre,
    composition,
    cle: cleFeutre(prefixe, pose.motIndex, plage.debut),
    debutSec: plage.debut / cadenceDe(imagesParSec),
    finSec: (plage.fin + 1) / cadenceDe(imagesParSec),
    ...(imagesParSec === undefined ? {} : { imagesParSec: cadenceDe(imagesParSec) }),
    entrees: {},
    parametres: {
      composition,
      proprietes: {
        graine,
        fond: FOND_FEUTRE,
        mot,
        tailleMotPx: TAILLE_MOT_FEUTRE[ratio],
        traits: [{ genre, zone: ZONES_FEUTRE[ratio][genre], ton: TONS_FEUTRE[genre] }],
      },
    },
  };
}

/**
 * Les demandes de rendu du trait au feutre, d'après les poses du distributeur.
 *
 * Une pose de l'effet `feutre` → une demande, si et seulement si le mot qu'elle désigne est lisible et si la zone de
 * son genre est acceptée par l'objet feutre inscrit. La plage est ramenée aux images de la vidéo puis rognée sur les
 * zones interdites du montage (0,8 s au début, 1 s à la fin), comme les enveloppes ; une pose entièrement interdite ne
 * donne aucune demande. Sans pose, sans mot, sans durée ou sur un ratio sans composition : `{ mode: "aucun" }`.
 */
export function feutresRythme(e: EntreeFeutresRythme): FeutresRythme {
  const poses: readonly PoseEffet[] = Array.isArray(e?.poses) ? e.poses : [];
  const mots: readonly MotFeutre[] = Array.isArray(e?.mots) ? e.mots : [];
  const ratio = ratioRetenu(e?.ratio);
  const ips = cadenceDe(e?.imagesParSec);
  const dureeImages = images(e?.dureeSec, ips);
  if (!ratio || dureeImages === 0) return aucunFeutre();
  const premier = images(DEBUT_INTERDIT_SEC, ips);
  const dernier = dureeImages - 1 - images(FIN_INTERDITE_SEC, ips);
  if (dernier < premier) return aucunFeutre();
  const graine = graineFeutre(e?.graine);
  const prefixe = typeof e?.prefixe === "string" ? e.prefixe : "";
  const demandes: DemandeFeutre[] = [];
  for (const pose of poses) {
    if (!pose || typeof pose !== "object" || pose.effetId !== ID_FEUTRE) continue;
    if (!Number.isFinite(pose.debutMs) || !Number.isFinite(pose.finMs)) continue;
    const mot = motDeLaPose(pose, mots);
    if (mot === undefined) continue;
    const genre = genreFeutre(graine, pose.motIndex);
    // L'objet inscrit valide la zone : refusée (visage, sous-titres, hors cadre), la pose ne donne aucune demande.
    if (!OBJETS_FEUTRE[genre].valider({ boite: ZONES_FEUTRE[ratio][genre] })) continue;
    const debut = Math.max(premier, Math.floor((pose.debutMs * ips) / 1000));
    const fin = Math.min(dernier, Math.ceil((pose.finMs * ips) / 1000) - 1);
    if (fin < debut) continue;
    demandes.push(demandeFeutre(pose, mot, genre, ratio, graine, prefixe, { debut, fin }, e.imagesParSec));
  }
  return demandes.length ? { mode: "plages", demandes } : aucunFeutre();
}

/**
 * La demande d'une pose au format d'un effet suivi par la chaîne (`EffetChaine`) : opération `composition` sans mode,
 * file longue, CRF des effets, adresse de dépôt signée. Le feutre ne lit RIEN : `lectures` est vide.
 */
export function effetFeutreChaine(demande: DemandeFeutre, urlDepot: string): EffetEnveloppeChaine {
  return {
    id: `feutre-${demande.motIndex}-${Math.round(demande.debutSec * cadenceDe(demande.imagesParSec))}`,
    demande: {
      idRendu: idRendu(demande.cle),
      operation: "composition",
      file: "longue",
      entrees: {},
      sortie: { urlDepot, cle: demande.cle },
      parametres: { ...demande.parametres, crf: CRF_ENVELOPPES } as unknown as Record<string, unknown>,
    },
    statut: "attente",
    essais: 0,
    debutSec: demande.debutSec,
    finSec: demande.finSec,
    lectures: demande.entrees,
  };
}
