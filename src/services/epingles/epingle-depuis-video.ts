/**
 * ÉPINGLE VIDÉO DEPUIS UNE VIDÉO DU STUDIO (V1f) : à partir du fichier MP4 PRÊT d'une sortie de rendu, fabrique les
 * données de l'épingle (`EpingleVisuel.video`) et la ligne de lot à donner à l'import existant (`analyserLot` /
 * `importerLot`, même forme que `ligneLotImageArticle`).
 *
 * Rien n'est écrit, rien n'est envoyé, aucune seconde minuterie : l'épingle naîtra « à valider » au calendrier par
 * l'import, comme les épingles d'article. Les dépendances sont injectées (fiches Fichier, stockage, horloge) : les
 * tests n'appellent ni le réseau ni le stockage réel.
 *
 * Règles de l'audit Opus :
 * - sha256 et taille viennent de la fiche Fichier ; statut « pret » ET sha256 présent, sinon refus ;
 * - la taille est RELUE dans le stockage (`tailleObjet`) et doit égaler celle de la fiche ;
 * - mime EXACT « video/mp4 » et clé en « .mp4 » ;
 * - largeur, hauteur et durée viennent de la SORTIE DE RENDU (jamais d'une saisie) ;
 * - `raisonsVideoEpingle` (la règle la plus stricte) décide ; une vignette image reste obligatoire.
 */
import "server-only";
import type { Depot } from "@/domaine/depots";
import type { EpingleDuLot } from "@/domaine/epingles/format-lot";
import { raisonsVideoEpingle } from "@/domaine/epingles/video";
import type { Fichier } from "@/domaine/types";
import type { EpingleVisuel } from "@/domaine/visuels/visuel";
import type { StockageFichiers } from "@/fournisseurs/types";
import { cleEpingle } from "./cle-epingle";

type VideoEpingleRangée = NonNullable<EpingleVisuel["video"]>;
type ImageEpingleRangée = EpingleVisuel["image"];

/**
 * Partie utile d'une sortie de rendu du Studio (`Sortie`) : la fiche Fichier du MP4, l'image d'aperçu qui existe déjà,
 * la résolution et la durée MESURÉES par le rendu. Un vrai `Sortie` est accepté tel quel (structurellement).
 */
export interface SortieVideoDuStudio {
  videoId: string;
  fichierId: string;
  /** Fiche Fichier de l'image d'aperçu du rendu (vignette), quand elle existe. */
  vignetteFichierId?: string;
  /** « 1080x1920 » : dimensions de la sortie de rendu. */
  resolution: string;
  /** Durée de la sortie de rendu, en secondes. */
  dureeSec: number;
}

/** Champs éditoriaux de la ligne de lot (mêmes que `ligneLotImageArticle`, sans image : c'est l'aperçu de la vidéo). */
export interface EpingleVideoAConstruire {
  titre: string;
  description: string;
  url: string;
  tableau: string;
  texteAlternatif: string;
  contenuIA: boolean;
}

export interface DepsEpingleDepuisVideo {
  fichiers: Pick<Depot<Fichier>, "obtenir">;
  stockage: Pick<StockageFichiers, "tailleObjet">;
  maintenant(): string;
}

export interface EpingleVideoFabriquee {
  video: VideoEpingleRangée;
  image: ImageEpingleRangée;
  /** Clé K1 de l'import, calculée sur la VIDÉO (et non sur la vignette) : deux appels = même clé. */
  cle: string;
  ligne: EpingleDuLot;
  construiteLe: string;
}

export type ResultatEpingleDepuisVideo =
  | ({ ok: true } & EpingleVideoFabriquee)
  | { ok: false; raisons: string[] };

const RESOLUTION = /^(\d+)\s*[x×]\s*(\d+)$/i;
const EXTENSION_MP4 = /\.mp4$/i;

const refus = (raisons: string[]): ResultatEpingleDepuisVideo => ({ ok: false, raisons: [...new Set(raisons)] });

function estMimeImage(m: string): m is ImageEpingleRangée["mime"] {
  return m === "image/jpeg" || m === "image/png" || m === "image/webp";
}

/** Image d'épingle prise sur l'aperçu existant ; null si la fiche n'est pas un aperçu image complet et prêt. */
function imageDepuisApercu(f: Fichier | null): { nom: string; image: ImageEpingleRangée } | null {
  if (!f || f.statut !== "pret" || !f.cleStockage || !f.nom || !f.sha256) return null;
  if (!estMimeImage(f.mime)) return null;
  if (typeof f.largeur !== "number" || f.largeur <= 0 || typeof f.hauteur !== "number" || f.hauteur <= 0) return null;
  if (typeof f.taille !== "number" || f.taille <= 0) return null;
  return {
    nom: f.nom,
    image: { cle: f.cleStockage, largeur: f.largeur, hauteur: f.hauteur, mime: f.mime, sha256: f.sha256, taille: f.taille },
  };
}

/**
 * Fabrique la vidéo de l'épingle et sa ligne de lot. Ne lève pas pour un refus métier : rend `ok: false` avec toutes
 * les raisons (celles de `raisonsVideoEpingle` telles quelles). Aucune écriture, aucun envoi.
 */
export async function fabriquerEpingleDepuisVideo(
  sortie: SortieVideoDuStudio,
  pin: EpingleVideoAConstruire,
  deps: DepsEpingleDepuisVideo,
): Promise<ResultatEpingleDepuisVideo> {
  const fiche = await deps.fichiers.obtenir(sortie.fichierId);
  if (!fiche) return refus(["vidéo : fiche Fichier introuvable"]);

  const raisons: string[] = [];
  if (fiche.statut !== "pret") raisons.push("vidéo : fiche Fichier pas encore prête");
  if (!fiche.sha256) raisons.push("vidéo : empreinte (sha256) absente de la fiche");
  if (fiche.mime !== "video/mp4") raisons.push("vidéo : mime exact « video/mp4 » attendu");
  if (!EXTENSION_MP4.test(fiche.cleStockage ?? "")) raisons.push("vidéo : la clé de stockage doit finir par .mp4");
  if (!sortie.videoId) raisons.push("vidéo : identifiant de la vidéo du Studio manquant");

  // Dimensions et durée : UNIQUEMENT la sortie de rendu, jamais une saisie ni la fiche.
  const m = RESOLUTION.exec((sortie.resolution ?? "").trim());
  const largeur = m ? Number(m[1]) : Number.NaN;
  const hauteur = m ? Number(m[2]) : Number.NaN;
  const dureeSec = sortie.dureeSec;
  raisons.push(...raisonsVideoEpingle({ mime: fiche.mime, largeur, hauteur, dureeSec, taille: fiche.taille }));

  // Vignette image OBLIGATOIRE : l'aperçu existant de la vidéo, tel qu'il est rangé.
  const apercu = imageDepuisApercu(sortie.vignetteFichierId ? await deps.fichiers.obtenir(sortie.vignetteFichierId) : null);
  if (!apercu) raisons.push("vignette manquante");

  if (raisons.length) return refus(raisons);
  // Après le refus ci-dessus, ces deux faits sont acquis : on les réaffirme pour que le type les voie.
  if (!apercu) return refus(["vignette manquante"]);
  const sha256 = fiche.sha256;
  if (!sha256) return refus(["vidéo : empreinte (sha256) absente de la fiche"]);

  // Taille RELUE dans le stockage : elle doit être celle de la fiche, sinon la fiche ne décrit pas l'objet.
  if (typeof deps.stockage.tailleObjet !== "function") return refus(["vidéo : le stockage ne relit pas la taille"]);
  let tailleStockage: number | null;
  try {
    tailleStockage = await deps.stockage.tailleObjet(fiche.cleStockage);
  } catch {
    return refus(["vidéo : le stockage n'a pas répondu"]);
  }
  if (tailleStockage === null) return refus(["vidéo : objet absent du stockage"]);
  if (tailleStockage !== fiche.taille) {
    return refus([`vidéo : taille du stockage (${tailleStockage}) différente de la fiche (${fiche.taille})`]);
  }

  // Ici seulement tout est vérifié : la fiche est prête, empreintée, MP4, et le stockage confirme sa taille.
  const video: VideoEpingleRangée = {
    cle: fiche.cleStockage,
    mime: "video/mp4",
    largeur,
    hauteur,
    dureeSec,
    taille: fiche.taille,
    sha256,
    videoId: sortie.videoId,
  };
  // K1 : la clé se calcule sur la VIDÉO (même règle que V1d), d'où une clé stable et propre à cette vidéo.
  const cle = cleEpingle({ lien: pin.url, imageSha256: sha256 });
  const ligne: EpingleDuLot = {
    titre: pin.titre,
    description: pin.description,
    url: pin.url,
    tableau: pin.tableau,
    texteAlternatif: pin.texteAlternatif,
    contenuIA: pin.contenuIA,
    cle,
    image: apercu.nom,
  };

  return { ok: true, video, image: apercu.image, cle, ligne, construiteLe: deps.maintenant() };
}
