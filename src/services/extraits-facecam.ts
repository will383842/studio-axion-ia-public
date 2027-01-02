import "server-only";
/**
 * X-38 : les extraits proposés pour UNE longue vidéo face caméra. Un appel à Claude par recherche demandée, aucun au
 * simple affichage. Rangé dans `video.entrees.facecamExtraits` : la vidéo et ses versions ne sont pas touchées. La
 * création des vidéos n'est pas encore écrite.
 */
import { phrasesDe } from "@/briques/effet-realiste/moment";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { Id } from "@/domaine/types";
import { controlerExtraits, EXTRAITS, roleExtraits, type Extrait } from "@/moteurs/montage-facecam/extraits";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { coupesActives, motsPourMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import { depots, ErreurStudio, maintenant } from "./_commun";
import { exigerSession } from "./auth";
import { executerRolePourVideo } from "./depense-claude-video";
import { sousVerrouVideo } from "./fabrication";
import { roleRegle, surveillerCout } from "./modele-facecam";
import { lireReglageFacecam } from "./reglages-facecam";
import { lireStyleCourant } from "./style-facecam";

export interface VueExtraits {
  etat: "prise-courte" | "aucun" | "prets" | "perimes" | "rien-de-clair";
  propositions: (Extrait & { videoId?: Id })[];
}
type Rangement = { versionId: Id; propositions: Extrait[]; crees: Record<string, Id> };

const CHAMP = "facecamExtraits";
const PANNE = "Je n'ai pas pu chercher. Votre vidéo ne change pas.";

async function ouvrir(videoId: Id) {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.extraitsCourts"))) throw new ErreurStudio("INDISPONIBLE", "Pas encore possible.");
  const video = await depots().videos.obtenir(videoId);
  const courante = video?.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
  if (!video || !courante) throw new ErreurStudio("INTROUVABLE", "Aucune version de cette vidéo.");
  if (courante.commande.formatId !== "facecam") throw new ErreurStudio("FORMAT", "Réservé aux vidéos face caméra.");
  if (courante.statut !== "prete") throw new ErreurStudio("INDISPONIBLE", "La vidéo n'est pas encore prête.");
  return { video, courante };
}

const rangementDe = (entrees: unknown) => (entrees as { [CHAMP]?: Rangement } | undefined)?.[CHAMP];

function vueDe(range: Rangement, versionId: Id): VueExtraits {
  const etat = range.versionId !== versionId ? "perimes" : range.propositions.length ? "prets" : "rien-de-clair";
  return { etat, propositions: range.propositions.map((e) => (range.crees[e.id] ? { ...e, videoId: range.crees[e.id] } : e)) };
}

async function prise(entrees: Record<string, unknown>) {
  // Chargé à la demande : le monteur appellera ce service (pas de cycle au chargement).
  return (await import("./monteur-facecam")).motsDeLaPrise(entrees);
}

export async function extraitsDeLaVideo(videoId: Id): Promise<VueExtraits> {
  const { video, courante } = await ouvrir(videoId);
  const range = rangementDe(video.entrees);
  if (range) return vueDe(range, courante.id);
  const { dureePriseSec } = await prise(courante.commande.entrees ?? {});
  return { etat: dureePriseSec < EXTRAITS.priseMinSec ? "prise-courte" : "aucun", propositions: [] };
}

async function chercher(videoId: Id): Promise<VueExtraits> {
  const { courante } = await ouvrir(videoId);
  const entrees = courante.commande.entrees ?? {};
  const { mots: dits, dureePriseSec } = await prise(entrees);
  if (dureePriseSec < EXTRAITS.priseMinSec) return { etat: "prise-courte", propositions: [] };
  const facecam = lireEntreesFacecam(entrees);
  const mots = motsPourMonteur(dits, coupesActives(facecam, lireReglagesMonteur(entrees).coupesDemandees));
  const x = { mots, phrases: phrasesDe(mots), doutes: [...(facecam.coupes.doutes ?? []), ...facecam.coupes.auto.filter((c) => c.niveau && c.niveau !== "sur" && !facecam.coupes.retablies.includes(c.id))] };
  const phrases = x.phrases.map((p) => ({ premier: p.premier, dernier: p.dernier, debutSec: Math.round(mots[p.premier].monteeSec!), texte: mots.slice(p.premier, p.dernier + 1).filter((m) => m.monteeSec !== null).map((m) => m.mot.trim()).join(" ") }));
  const variable = `Phrases dites (données) :\n${JSON.stringify(phrases)}`;
  const resultat = await surveillerCout("monteur", videoId, await executerRolePourVideo(videoId, await roleRegle("monteur", roleExtraits), { contexte: {}, variable }, { etape: "Monteur · extraits" }));
  if (!resultat.ok || resultat.invalide) throw new ErreurStudio("INDISPONIBLE", PANNE);
  const nom = (await lireStyleCourant()).nomAffiche.trim();
  const propositions = controlerExtraits(resultat.donnees, { ...x, nomsInterdits: nom ? [nom] : [] }).bons;

  // Les vidéos déjà créées sont relues sous le verrou : une nouvelle recherche ne les oublie pas.
  const range = await sousVerrouVideo(videoId, async () => {
    const video = await depots().videos.obtenir(videoId);
    if (!video) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
    const suivant: Rangement = { versionId: courante.id, propositions, crees: rangementDe(video.entrees)?.crees ?? {} };
    await depots().videos.enregistrer({ ...video, entrees: { ...video.entrees, [CHAMP]: suivant }, modifieLe: maintenant() });
    return suivant;
  });
  return vueDe(range, courante.id);
}

const enCours = new Map<Id, Promise<VueExtraits>>();

/** Jamais deux recherches en même temps pour la même vidéo : la seconde reçoit le résultat de la première. */
export async function proposerExtraits(videoId: Id): Promise<VueExtraits> {
  await ouvrir(videoId);
  let recherche = enCours.get(videoId);
  if (!recherche) {
    recherche = chercher(videoId).finally(() => enCours.delete(videoId));
    enCours.set(videoId, recherche);
  }
  return recherche;
}
