/**
 * La liste des versions d'une vidéo face caméra (fiche X-21) : les voir, les regarder, revenir à l'une d'elles.
 * Rien n'est copié ni effacé : revenir change seulement la version choisie. Serveur seulement.
 */
import "server-only";
import { lireFormatsFacecam } from "@/briques/formats-facecam/ratios";
import { compteRenduMontage } from "@/domaine/compte-rendu-montage";
import { differencesVersions, type VersionComparable } from "@/domaine/differences-versions";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { styleDeLaCommande } from "@/domaine/facecam-style";
import type { Id, Video, VersionVideo } from "@/domaine/types";
import { raisonDeRefus } from "@/domaine/version-choisissable";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { depots, ErreurStudio } from "./_commun";
import { exigerSession } from "./auth";
import { urlFichier } from "./fichiers";
import { choisirVersion } from "./videos";

/** Lignes dont les changements sont calculés d'office ; les autres à la demande. */
const LIGNES_CALCULEES = 10;
const CHANGEMENTS_MAX = 3;
const INCONNU = "Détail non connu.";

export interface LigneVersion {
  id: Id;
  numero: number;
  creeLe: string;
  choisie: boolean;
  refus: string | null;
  dureeSec?: number;
  parentNumero?: number;
  changements: string[];
  autres: number;
}
export interface VueVersions {
  lignes: LigneVersion[];
  enFabrication: boolean;
  publiee: boolean;
}

const estApercu = (v: VersionVideo) => v.statut === "maquette" || v.numero === 0;

async function videoFaceCamera(videoId: Id): Promise<Video> {
  await exigerSession();
  const video = await depots().videos.obtenir(videoId);
  if (!video || video.corbeilleLe || video.formatId !== "facecam") throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'a pas de liste de versions.");
  return video;
}

async function versionDeLaVideo(videoId: Id, versionId: Id): Promise<VersionVideo> {
  const version = await depots().versions.obtenir(versionId);
  if (!version || version.videoId !== videoId) throw new ErreurStudio("INTROUVABLE", "Cette version n'appartient pas à cette vidéo.");
  const refus = raisonDeRefus(version) ?? (estApercu(version) ? "C'est un aperçu, pas une version." : null);
  if (refus) throw new ErreurStudio("VERSION_NON_PRETE", refus);
  return version;
}

/** Ce qu'on compare d'une version ; `null` : elle ne dit rien de son montage. */
function comparable(version: VersionVideo): VersionComparable | null {
  const projet = version.projetMontage as Record<string, unknown> | undefined;
  if (projet?.moteur !== "montage-facecam") return null;
  const entrees = (projet.entrees ?? version.commande.entrees ?? {}) as Record<string, unknown>;
  const reglages = styleDeLaCommande(version.commande);
  return {
    compteRendu: compteRenduMontage({ entrees: version.commande.entrees ?? {}, projet, effetsRates: [], phraseCout: null }),
    reglages,
    image: lireEntreesFacecam(entrees).image,
    monteur: lireReglagesMonteur(entrees),
    formats: reglages.sortie.formats?.filter((f) => f !== "9:16") ?? lireFormatsFacecam(entrees).ratios,
  };
}

function changementsDe(version: VersionVideo, parent: VersionVideo | undefined): { changements: string[]; autres: number } {
  const note = version.noteRetouche?.trim() || INCONNU;
  if (!version.parentVersionId) return { changements: ["Première version"], autres: 0 };
  try {
    const avant = parent ? comparable(parent) : null;
    const apres = comparable(version);
    const lignes = avant && apres ? differencesVersions(avant, apres) : [];
    if (!lignes.length) return { changements: [note], autres: 0 };
    return { changements: lignes.slice(0, CHANGEMENTS_MAX), autres: Math.max(0, lignes.length - CHANGEMENTS_MAX) };
  } catch (e) {
    console.warn("[studio] liste des versions : version illisible :", e instanceof Error ? e.message : e);
    return { changements: [INCONNU], autres: 0 };
  }
}

export async function versionsDeLaVideo(videoId: Id, options: { toutes?: boolean } = {}): Promise<VueVersions> {
  const video = await videoFaceCamera(videoId);
  const d = depots();
  const [versions, sorties] = await Promise.all([d.versions.lister((v) => v.videoId === videoId), d.sorties.lister((x) => x.videoId === videoId && x.ratio === "9:16")]);
  const parId = new Map(versions.map((v) => [v.id, v]));
  const liste = versions.filter((v) => !estApercu(v)).sort((a, b) => b.numero - a.numero);
  const choisie = video.versionChoisieId ? parId.get(video.versionChoisieId) : undefined;
  const lignes = liste.map((v, i): LigneVersion => {
    const parent = v.parentVersionId ? parId.get(v.parentVersionId) : undefined;
    const dureeSec = sorties.find((x) => x.versionId === v.id)?.dureeSec;
    return {
      id: v.id,
      numero: v.numero,
      creeLe: v.creeLe,
      choisie: v.id === video.versionChoisieId,
      refus: raisonDeRefus(v),
      ...(dureeSec ? { dureeSec } : {}),
      ...(parent ? { parentNumero: parent.numero } : {}),
      ...(options.toutes || i < LIGNES_CALCULEES ? changementsDe(v, parent) : { changements: [], autres: 0 }),
    };
  });
  // Même règle que le monteur : une version en fabrication plus récente que la choisie sert de départ à la suite.
  const enFabrication = liste.some((v) => v.statut === "en_fabrication" && v.numero > (choisie?.numero ?? 0));
  return { lignes, enFabrication, publiee: video.etapeEditoriale === "publiee" };
}

/** « Regarder » : l'adresse du fichier vertical de CETTE version. Rien ne change. */
export async function lectureDeLaVersion(videoId: Id, versionId: Id): Promise<{ adresse: string; numero: number }> {
  await videoFaceCamera(videoId);
  const version = await versionDeLaVideo(videoId, versionId);
  const sorties = await depots().sorties.lister((x) => x.versionId === versionId && x.ratio === "9:16");
  const sortie = sorties.find((x) => !x.reseau) ?? sorties[0];
  const adresse = await urlFichier(sortie?.fichierId);
  if (!adresse) throw new ErreurStudio("INTROUVABLE", "Le fichier de cette version n'est pas disponible.");
  return { adresse, numero: version.numero };
}

export async function revenirAVersion(videoId: Id, versionId: Id): Promise<{ numero: number; phrase: string }> {
  await videoFaceCamera(videoId);
  const version = await versionDeLaVideo(videoId, versionId);
  await choisirVersion(videoId, versionId);
  const { enFabrication, publiee } = await versionsDeLaVideo(videoId);
  const phrase = [
    `La version ${version.numero} est la vidéo choisie.`,
    enFabrication ? "Une nouvelle version est en fabrication : elle prendra la place à la fin." : `Vos prochaines modifications partiront de la version ${version.numero}.`,
    ...(publiee ? ["La vidéo déjà publiée ne change pas."] : []),
  ].join(" ");
  return { numero: version.numero, phrase };
}
