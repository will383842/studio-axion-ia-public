import "server-only";
/**
 * D-16c : « Inventer une scène ». `proposerScene` est LE SEUL chemin qui dépense : un appel par clic, deux si la première
 * réponse est fautive, jamais trois. Rien n'entre dans la vidéo sans le « oui » donné sur les trois images.
 * Rangé dans `video.entrees.facecamScene`.
 */
import { lireEntreesFacecam } from "@/domaine/facecam";
import { lireBlocAnimation, versTemps, type BlocAnimation, type MotMonte, type PlaquetteAncree } from "@/domaine/facecam-animation";
import { empreinteScene, MODELE_SCENE, sceneAcceptee, type SceneInventee } from "@/domaine/scene-inventee";
import type { Id } from "@/domaine/types";
import { obtenirServiceRendu } from "@/fournisseurs/rendu/client";
import { executerRendu } from "@/fournisseurs/rendu/attente";
import type { DemandeRendu } from "@/fournisseurs/types";
import { nouvelId } from "@/lib/ids";
import { appliquerRetouches, lireRetouches, type RetoucheAnimation } from "@/moteurs/montage-facecam/animation-retouches";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import type { EtatScene, VueScene } from "@/moteurs/montage-facecam/monteur/ordres-scene";
import { coupesActives, motsPourMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import { lireReprise } from "@/moteurs/montage-facecam/retouche";
import { jugerScene, messageScene, roleScene, type ContexteScene } from "@/moteurs/montage-facecam/scene-inventee-choix";
import { depots, ErreurStudio, fournisseur, maintenant } from "./_commun";
import { exigerSession } from "./auth";
import { capacitesDisponibles } from "./capacites-conteneurs";
import { executerRolePourVideo } from "./depense-claude-video";
import { sousVerrouVideo } from "./fabrication";
import { roleRegle, surveillerCout } from "./modele-facecam";
import { lireReglageFacecam } from "./reglages-facecam";
import { lireStyleCourant } from "./style-facecam";

export type { EtatScene, VueScene };

type VersionLue = NonNullable<Awaited<ReturnType<ReturnType<typeof depots>["versions"]["obtenir"]>>>;
const CHAMP = "facecamScene";
const REGLAGES = ["facecam.animation.sceneOriginale", "facecam.animation.etape", "facecam.renduSurPiste"];
const PANNE = "Je n'ai pas pu chercher. Votre vidéo ne change pas.";
const IMAGES_MAX_MS = 60_000;
const IPS = 30;
/** La sortie de la scène : la dernière image montrée la précède. */
const SORTIE_IMAGES = 6;

interface Rangement {
  versionId: Id;
  etat: "en-cours" | "en-attente" | "posee" | "refusee" | "rien" | "echec" | "perimee";
  sceneId?: string;
  plaquette?: PlaquetteAncree;
  /** L'animation dont la scène prend la place : `id` avant le « oui », la plaquette gardée après, pour la remettre. */
  remplaceId?: string;
  remplacee?: PlaquetteAncree;
  /** La première réponse, fautive, rangée AVANT le renvoi : une reprise ne la repaie pas. */
  premiere?: unknown;
  images?: string[];
  /** Empreinte de la scène montrée sur les images. */
  empreinte?: string;
}

export async function scenesOuvertes(): Promise<boolean> {
  for (const cle of REGLAGES) if ((await lireReglageFacecam<boolean>(cle).catch(() => false)) !== true) return false;
  return true;
}

const rangementDe = (entrees: unknown) => (entrees as { [CHAMP]?: Rangement } | undefined)?.[CHAMP];

async function ouvrir(videoId: Id) {
  await exigerSession();
  if (!(await scenesOuvertes())) throw new ErreurStudio("FONCTION_ETEINTE", "Pas encore possible.");
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const courante = video?.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!video || !courante) throw new ErreurStudio("INTROUVABLE", "Aucune version de cette vidéo.");
  if (courante.commande.formatId !== "facecam") throw new ErreurStudio("FORMAT", "Réservé aux vidéos face caméra.");
  const enCours = (await d.versions.lister((v) => v.videoId === videoId && v.statut === "en_fabrication" && v.numero > courante.numero)).sort((a, b) => b.numero - a.numero);
  return { video, courante, enCours: enCours[0] ?? null };
}

/** Les mots du montage choisi, et son bloc d'animations, retouches d'après rejouées ; `bloc` : `null` s'il n'y en a pas. */
async function lire(courante: VersionLue, derniere: VersionLue) {
  const gardee = (lireReprise(courante.projetMontage as never) as { animation?: { bloc?: unknown; rejouees?: number } } | undefined)?.animation;
  const bloc = lireBlocAnimation(gardee?.bloc);
  const entrees = courante.commande.entrees ?? {};
  // Chargé à la demande : le monteur appelle ce service (pas de cycle au chargement).
  const { mots: dits } = await (await import("./monteur-facecam")).motsDeLaPrise(entrees);
  const facecam = lireEntreesFacecam(entrees);
  const mots: MotMonte[] = motsPourMonteur(dits, coupesActives(facecam, lireReglagesMonteur(entrees).coupesDemandees))
    .filter((m) => m.monteeSec !== null)
    .sort((a, b) => a.monteeSec! - b.monteeSec!)
    .map((m) => ({ mot: m.mot, debutSec: m.monteeSec!, finSec: m.monteeSec! + (m.finPriseSec - m.debutPriseSec), priseSec: m.debutPriseSec }));
  const retouches = lireRetouches(derniere.commande.entrees ?? {}).slice(gardee?.rejouees ?? 0);
  const actuel: BlocAnimation | null = bloc && appliquerRetouches({ bloc, reserve: [], retouches, mots }).bloc;
  const dureeSec = Math.max(mots.at(-1)?.finSec ?? 0, Number((courante.projetMontage as { reprise?: { dureeSec?: number } } | undefined)?.reprise?.dureeSec) || 0);
  return { mots, bloc: actuel, dureeSec, passages: facecam.passages };
}

const posee = (bloc: BlocAnimation | null) => bloc?.plaquettes.find((p) => p.modele === MODELE_SCENE);

function moment(p: PlaquetteAncree, bloc: BlocAnimation, mots: readonly MotMonte[]) {
  const [e] = versTemps({ ...bloc, plaquettes: [p] }, mots);
  return e ? { debutSec: e.debut, finSec: e.fin } : {};
}

async function ecrire(videoId: Id, range: Rangement): Promise<void> {
  await sousVerrouVideo(videoId, async () => {
    const video = await depots().videos.obtenir(videoId);
    if (!video) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
    await depots().videos.enregistrer({ ...video, entrees: { ...video.entrees, [CHAMP]: range }, modifieLe: maintenant() });
  });
}

async function effacerImages(cles: readonly string[] | undefined): Promise<void> {
  const stockage = await fournisseur("stockage");
  for (const cle of cles ?? []) await stockage.supprimer?.(cle).catch(() => undefined);
}

async function vue(videoId: Id): Promise<VueScene> {
  const { video, courante, enCours } = await ouvrir(videoId);
  const range = rangementDe(video.entrees);
  const { bloc, mots } = await lire(courante, enCours ?? courante);
  const dedans = posee(bloc);
  if (dedans) return { etat: "posee", id: range?.sceneId ?? dedans.id, ...(dedans.raison ? { raison: dedans.raison } : {}), ...moment(dedans, bloc!, mots), ...(range?.remplacee ? { remplace: true } : {}) };
  if (!range || range.etat === "en-cours") return { etat: "aucune" };
  const attend = range.etat === "en-attente" || range.etat === "echec";
  if (range.versionId !== courante.id) return { etat: attend || range.etat === "perimee" ? "perimee" : "aucune" };
  // « posée » puis retirée d'une autre façon : le bouton revient.
  if (range.etat === "posee") return { etat: "aucune" };
  if (range.etat !== "en-attente" || !range.plaquette || !bloc) return { etat: range.etat, ...(range.sceneId ? { id: range.sceneId } : {}) };
  const stockage = await fournisseur("stockage");
  const images = await Promise.all((range.images ?? []).map((cle) => (stockage.urlLectureDuree ? stockage.urlLectureDuree(cle, 3600) : stockage.urlLecture(cle))));
  return { etat: "en-attente", id: range.sceneId, raison: range.plaquette.raison, ...moment(range.plaquette, bloc, mots), remplace: !!range.remplaceId, images };
}

/** Lecture seule : aucun appel, aucun rendu. */
export async function sceneDeLaVideo(videoId: Id): Promise<VueScene> {
  return vue(videoId);
}

/** Les trois images (un tiers, deux tiers, fin de pose), une à la fois, 60 s pour les trois, sans nouvel essai. */
async function rendreImages(videoId: Id, sceneId: string, plaquette: PlaquetteAncree, bloc: BlocAnimation, mots: readonly MotMonte[]): Promise<string[] | null> {
  try {
    const [e] = versTemps({ ...bloc, plaquettes: [plaquette] }, mots);
    const scene = (e as { scene?: SceneInventee } | undefined)?.scene;
    const stockage = await fournisseur("stockage");
    if (!e || !scene || !stockage.urlDepotDuree) return null;
    const duree = Math.max(1, Math.round((e.fin - e.debut) * IPS));
    const instants = (e.instants ?? []).map((t) => Math.max(0, Math.round((t - e.debut) * IPS)));
    const numeros = [Math.round(duree / 3), Math.round((2 * duree) / 3), Math.max(0, duree - SORTIE_IMAGES - 1)];
    const limite = Date.now() + IMAGES_MAX_MS;
    const cles: string[] = [];
    for (const [k, image] of numeros.entries()) {
      const delaiMs = limite - Date.now();
      if (delaiMs <= 0) return null;
      const cle = `facecam/${videoId}/apercus/scene-${sceneId}-${k + 1}.jpg`;
      const demande: DemandeRendu = {
        idRendu: `${sceneId}-${k + 1}-${Date.now().toString(36)}`,
        operation: "image-fixe",
        file: "courte",
        entrees: {},
        sortie: { urlDepot: await stockage.urlDepotDuree(cle, 3600, "image/jpeg"), cle },
        parametres: { composition: "SceneInventeeSeule", image, format: "jpeg", proprietes: { scene, instants, duree } },
      };
      await executerRendu(obtenirServiceRendu(), demande, { delaiMs, essais: 0 });
      cles.push(cle);
    }
    return cles;
  } catch (e) {
    console.warn(`[facecam] images de la scène ${videoId} :`, e instanceof Error ? e.message : e);
    return null;
  }
}

async function chercher(videoId: Id): Promise<VueScene> {
  const { video, courante, enCours } = await ouvrir(videoId);
  if (courante.statut !== "prete" || enCours) throw new ErreurStudio("INDISPONIBLE", "La vidéo n'est pas encore prête.");
  const { mots, bloc, dureeSec, passages } = await lire(courante, courante);
  if (!bloc) throw new ErreurStudio("INDISPONIBLE", "Cette vidéo n'a pas d'animations : pas de scène possible.");
  if (bloc.niveau !== "dynamique") throw new ErreurStudio("INDISPONIBLE", "Passez les animations sur Intense pour en inventer une.");
  if ((await capacitesDisponibles(["facecam-animation.scene"], "rendu"))[0]?.etat !== "disponible") throw new ErreurStudio("INDISPONIBLE", "Pas encore possible : le rendu ne sait pas encore la dessiner.");
  if (posee(bloc)) throw new ErreurStudio("INDISPONIBLE", "Une seule par vidéo : enlevez l'autre d'abord.");
  const avant = rangementDe(video.entrees);
  const ici = avant?.versionId === courante.id ? avant : undefined;

  const finir = async (sceneId: string, plaquette: PlaquetteAncree, remplaceId: string | undefined): Promise<VueScene> => {
    // Rangée AVANT les images : après un redémarrage, « Réessayer » ne refait qu'elles.
    await ecrire(videoId, { versionId: courante.id, etat: "echec", sceneId, plaquette, ...(remplaceId ? { remplaceId } : {}) });
    const images = await rendreImages(videoId, sceneId, plaquette, bloc, mots);
    const scene = plaquette.contenu.scene!;
    // Un « non » donné au chat pendant le rendu tient : rien n'est écrit par-dessus.
    const depuis = rangementDe((await depots().videos.obtenir(videoId))?.entrees);
    if (depuis?.sceneId === sceneId && depuis.etat === "refusee") {
      await effacerImages(images ?? undefined);
      return vue(videoId);
    }
    await ecrire(videoId, { versionId: courante.id, etat: images ? "en-attente" : "echec", sceneId, plaquette, ...(remplaceId ? { remplaceId } : {}), ...(images ? { images, empreinte: empreinteScene(scene) } : {}) });
    return vue(videoId);
  };
  // « Réessayer » après des images ratées : la scène est gardée, rien n'est redemandé.
  if (ici?.etat === "echec" && ici.sceneId && ici.plaquette) return finir(ici.sceneId, ici.plaquette, ici.remplaceId);

  const nom = (await lireStyleCourant()).nomAffiche.trim();
  const x: ContexteScene = {
    mots,
    dureeSec,
    niveau: bloc.niveau,
    occupes: passages.map((p) => ({ debutSec: p.debutSec, finSec: p.finSec })),
    bloc,
    demandees: bloc.plaquettes.filter((p) => p.modele === "capture-inclinee" || p.raison === "Demandée au chat.").map((p) => p.id),
    nomsInterdits: nom ? [nom] : [],
  };
  const appeler = async (variable: string): Promise<unknown> => {
    const r = await surveillerCout("monteur", videoId, await executerRolePourVideo(videoId, await roleRegle("monteur", roleScene()), { contexte: {}, variable }, { etape: "Monteur · scène inventée" }));
    if (!r.ok) throw new ErreurStudio("INDISPONIBLE", PANNE);
    return r.invalide ? null : r.donnees;
  };

  let reponse: unknown = ici?.etat === "en-cours" ? ici.premiere : undefined;
  if (reponse === undefined) {
    await effacerImages(avant?.images);
    reponse = await appeler(messageScene(x));
  }
  let juge = jugerScene(reponse, x);
  if ("fautes" in juge) {
    await ecrire(videoId, { versionId: courante.id, etat: "en-cours", premiere: reponse });
    juge = jugerScene(await appeler(messageScene(x, juge.fautes)), x);
  }
  if (!("scene" in juge)) {
    await ecrire(videoId, { versionId: courante.id, etat: "rien" });
    return vue(videoId);
  }
  return finir(nouvelId("scene"), juge.plaquette, juge.remplace);
}

const recherches = new Map<Id, Promise<VueScene>>();

/** Jamais deux recherches en même temps pour la même vidéo : la seconde reçoit le résultat de la première. */
export async function proposerScene(videoId: Id): Promise<VueScene> {
  await ouvrir(videoId);
  let recherche = recherches.get(videoId);
  if (!recherche) {
    recherche = chercher(videoId).finally(() => recherches.delete(videoId));
    recherches.set(videoId, recherche);
  }
  return recherche;
}

/** Retirer la scène posée, puis remettre l'animation qu'elle avait remplacée. */
function retrait(bloc: BlocAnimation | null, range: Rangement | undefined): RetoucheAnimation[] | null {
  const dedans = posee(bloc);
  if (!dedans) return null;
  return [{ type: "retirer", id: dedans.id }, ...(range?.remplacee ? [{ type: "ajouter" as const, plaquette: range.remplacee }] : [])];
}

/** Les retouches qui retirent la scène de la vidéo ; `null` : il n'y en a pas. Pour le chat. */
export async function retouchesDeRetrait(videoId: Id): Promise<RetoucheAnimation[] | null> {
  const { video, courante, enCours } = await ouvrir(videoId);
  const { bloc } = await lire(courante, enCours ?? courante);
  return retrait(bloc, rangementDe(video.entrees));
}

async function repondre(videoId: Id, sceneId: string, reponse: "oui" | "non"): Promise<{ vue: VueScene; phrase: string }> {
  const { video, courante, enCours } = await ouvrir(videoId);
  const range = rangementDe(video.entrees);
  const { bloc } = await lire(courante, enCours ?? courante);
  const rendre = async (phrase: string) => ({ vue: await vue(videoId), phrase });
  const pose = async (retouches: RetoucheAnimation[], phrase: string) => (await import("./monteur-facecam")).poserAnimationAcceptee(videoId, retouches, phrase);
  const dedans = posee(bloc);

  if (dedans) {
    if (reponse === "oui") return rendre("Elle est déjà dans la vidéo.");
    if (enCours) return rendre("Une version se fabrique : répondez quand elle sera prête.");
    return rendre((await pose(retrait(bloc, range)!, "J'ai enlevé la scène.")).phrase);
  }
  if (!range || range.sceneId !== sceneId) return rendre("La vidéo a changé depuis cette idée.");
  if (reponse === "non") {
    await effacerImages(range.images);
    const { images: _images, ...reste } = range;
    void _images;
    await ecrire(videoId, { ...reste, etat: "refusee" });
    // Un « oui » resté en attente de « Lancer » ne doit plus pouvoir poser la scène.
    await (await import("./monteur-facecam")).perimerPropositionsDeScene(videoId);
    return rendre("Notée : votre vidéo ne change pas.");
  }
  if (enCours) return rendre("Une version se fabrique : répondez quand elle sera prête.");
  const scene = range.plaquette?.contenu.scene;
  if (range.etat !== "en-attente" || range.versionId !== courante.id || courante.statut !== "prete" || !bloc || !scene || range.images?.length !== 3 || range.empreinte !== empreinteScene(scene)) {
    await ecrire(videoId, { ...range, etat: "perimee" });
    return rendre("La vidéo a changé depuis cette idée.");
  }
  const plaquette: PlaquetteAncree = { ...range.plaquette!, contenu: { ...range.plaquette!.contenu, accord: { le: maintenant(), empreinte: range.empreinte } } };
  // La porte du rendu, vérifiée avant de fabriquer quoi que ce soit.
  if (!sceneAcceptee(plaquette.contenu)) return rendre("La vidéo a changé depuis cette idée.");
  const remplacee = range.remplaceId ? bloc.plaquettes.find((p) => p.id === range.remplaceId) : undefined;
  // AJOUTER d'abord : dans l'autre ordre, la scène prendrait l'identifiant libéré et le retrait rejoué l'enlèverait.
  const retouches: RetoucheAnimation[] = [{ type: "ajouter", plaquette }, ...(remplacee ? [{ type: "retirer" as const, id: remplacee.id }] : [])];
  const garde: Rangement = { ...range, ...(remplacee ? { remplacee } : {}) };
  await ecrire(videoId, garde);
  const r = await pose(retouches, "La scène entre dans votre vidéo.");
  if (r.posee) await ecrire(videoId, { ...garde, etat: "posee" });
  return rendre(r.phrase);
}

const reponses = new Map<Id, Promise<unknown>>();

/** Une réponse à la fois par vidéo : deux « oui », une seule version. */
export async function repondreScene(videoId: Id, sceneId: string, reponse: "oui" | "non"): Promise<{ vue: VueScene; phrase: string }> {
  await ouvrir(videoId);
  const suite = (reponses.get(videoId) ?? Promise.resolve()).catch(() => undefined).then(() => repondre(videoId, sceneId, reponse));
  reponses.set(videoId, suite);
  return suite;
}
