import "server-only";
/**
 * X-33 : les débuts proposés pour UNE vidéo face caméra, et le choix. Un appel à Claude par recherche demandée, aucun au
 * simple affichage. Rangé dans `video.entrees.facecamOuvertures` : la version montée n'est pas touchée.
 */
import { phrasesDe } from "@/briques/effet-realiste/moment";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { Id } from "@/domaine/types";
import { controlerOuvertures, phrasesPossibles, roleOuverture, type Ouverture } from "@/moteurs/montage-facecam/ouverture";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { coupesActives, motsPourMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import { depots, ErreurStudio, maintenant } from "./_commun";
import { exigerSession } from "./auth";
import { executerRolePourVideo } from "./depense-claude-video";
import { sousVerrouVideo } from "./fabrication";
import { roleRegle, surveillerCout } from "./modele-facecam";
import { lireReglageFacecam } from "./reglages-facecam";
import { lireStyleCourant } from "./style-facecam";

export interface VueOuvertures {
  etat: "aucune" | "pretes" | "perimees" | "rien-de-mieux";
  versionId?: Id;
  propositions: Ouverture[];
  choisie: string | "origine" | null;
  /** Ce que le choix n'a pas pu faire (titre non posé). */
  phrase?: string;
}
/** `avantVersionId` : la version d'où le choix a été fait, tant que la nouvelle se fabrique. */
type Rangement = { versionId: Id; avantVersionId?: Id; propositions: Ouverture[]; choisie: string | null };

const CHAMP = "facecamOuvertures";
const PHRASES_MIN = 3;
const PANNE = "Je n'ai pas pu chercher. Votre début est gardé.";

async function ouvrir(videoId: Id) {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.ouvertureForte"))) throw new ErreurStudio("INDISPONIBLE", "Pas encore possible.");
  const video = await depots().videos.obtenir(videoId);
  const courante = video?.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
  if (!video || !courante) throw new ErreurStudio("INTROUVABLE", "Aucune version de cette vidéo.");
  if (courante.commande.formatId !== "facecam") throw new ErreurStudio("FORMAT", "Réservé aux vidéos face caméra.");
  if (courante.statut !== "prete") throw new ErreurStudio("INDISPONIBLE", "La vidéo n'est pas encore prête.");
  return { video, courante };
}

const rangementDe = (entrees: unknown) => (entrees as { [CHAMP]?: Rangement } | undefined)?.[CHAMP];

function vueDe(range: Rangement | undefined, versionId: Id): VueOuvertures {
  if (!range) return { etat: "aucune", propositions: [], choisie: null };
  const etat = range.versionId !== versionId && range.avantVersionId !== versionId ? "perimees" : range.propositions.length ? "pretes" : "rien-de-mieux";
  return { etat, versionId: range.versionId, propositions: range.propositions, choisie: range.choisie };
}

async function ranger(videoId: Id, range: Rangement): Promise<void> {
  await sousVerrouVideo(videoId, async () => {
    const video = await depots().videos.obtenir(videoId);
    if (!video) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
    await depots().videos.enregistrer({ ...video, entrees: { ...video.entrees, [CHAMP]: range }, modifieLe: maintenant() });
  });
}

export async function ouverturesDeLaVideo(videoId: Id): Promise<VueOuvertures> {
  const { video, courante } = await ouvrir(videoId);
  return vueDe(rangementDe(video.entrees), courante.id);
}

async function chercher(videoId: Id): Promise<VueOuvertures> {
  const { courante } = await ouvrir(videoId);
  const entrees = courante.commande.entrees ?? {};
  // Chargé à la demande : le monteur appellera ce service (pas de cycle au chargement).
  const { mots: dits } = await (await import("./monteur-facecam")).motsDeLaPrise(entrees);
  const facecam = lireEntreesFacecam(entrees);
  const mots = motsPourMonteur(dits, coupesActives(facecam, lireReglagesMonteur(entrees).coupesDemandees));
  const x = { mots, phrases: phrasesDe(mots), doutes: [...(facecam.coupes.doutes ?? []), ...facecam.coupes.auto.filter((c) => c.niveau && c.niveau !== "sur" && !facecam.coupes.retablies.includes(c.id))] };
  const possibles = phrasesPossibles(x);
  let propositions: Ouverture[] = [];
  if (possibles.length >= PHRASES_MIN) {
    const variable = `Phrases possibles (données) :\n${JSON.stringify(possibles)}`;
    const resultat = await surveillerCout("monteur", videoId, await executerRolePourVideo(videoId, await roleRegle("monteur", roleOuverture), { contexte: {}, variable }, { etape: "Monteur · ouverture" }));
    if (!resultat.ok || resultat.invalide) throw new ErreurStudio("INDISPONIBLE", PANNE);
    const nom = (await lireStyleCourant()).nomAffiche.trim();
    propositions = controlerOuvertures(resultat.donnees, { ...x, nomsInterdits: nom ? [nom] : [] }).bonnes;
  }
  const range: Rangement = { versionId: courante.id, propositions, choisie: null };
  await ranger(videoId, range);
  return vueDe(range, courante.id);
}

const enCours = new Map<Id, Promise<VueOuvertures>>();

/** Jamais deux recherches en même temps pour la même vidéo : la seconde reçoit le résultat de la première. */
export async function proposerOuvertures(videoId: Id): Promise<VueOuvertures> {
  await ouvrir(videoId);
  let recherche = enCours.get(videoId);
  if (!recherche) {
    recherche = chercher(videoId).finally(() => enCours.delete(videoId));
    enCours.set(videoId, recherche);
  }
  return recherche;
}

export async function choisirOuverture(videoId: Id, ouvertureId: string | "origine"): Promise<VueOuvertures> {
  const { video: lue, courante } = await ouvrir(videoId);
  const connu = rangementDe(lue.entrees);
  const versionId = lue.versionChoisieId ?? courante.id;
  // Rien n'a été cherché : le début d'origine est déjà en place, et « Chercher une phrase » doit rester.
  if (!connu && ouvertureId === "origine") return vueDe(undefined, versionId);
  const proposee = connu?.propositions.find((o) => o.id === ouvertureId);
  if (ouvertureId !== "origine" && (!proposee || (connu!.versionId !== versionId && connu!.avantVersionId !== versionId)))
    throw new ErreurStudio("INTROUVABLE", "Cette proposition n'est plus là. Cherchez à nouveau.");
  // X-33b : le choix refait la vidéo, HORS du verrou (le lancement le prend lui-même). Refusé : rien n'est rangé.
  const { versionId: neuve, propose, phrase } = await (await import("./monteur-facecam")).appliquerOuverture(videoId, proposee ?? "origine");
  const dite = phrase ? { phrase } : {};
  // Seulement proposé (« Lancer » attendu) : rien n'est encore choisi.
  if (propose) return { ...vueDe(connu, versionId), ...dite };
  // Lu et écrit dans le même verrou : une recherche finie entre-temps n'est pas écrasée.
  return sousVerrouVideo(videoId, async () => {
    const video = await depots().videos.obtenir(videoId);
    if (!video) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
    const range = rangementDe(video.entrees);
    const suivant: Rangement = {
      versionId: neuve ?? range?.versionId ?? versionId,
      ...(neuve ? { avantVersionId: versionId } : range?.avantVersionId ? { avantVersionId: range.avantVersionId } : {}),
      propositions: range?.propositions ?? [],
      choisie: ouvertureId,
    };
    await depots().videos.enregistrer({ ...video, entrees: { ...video.entrees, [CHAMP]: suivant }, modifieLe: maintenant() });
    return { ...vueDe(suivant, versionId), ...dite };
  });
}
