import "server-only";
/**
 * X-38 : les extraits proposés pour UNE longue vidéo face caméra. Un appel à Claude par recherche demandée, aucun au
 * simple affichage. Rangé dans `video.entrees.facecamExtraits` : la vidéo et ses versions ne sont pas touchées.
 * Créer un extrait : une vidéo face caméra ordinaire, sur la MÊME prise (rien n'est copié), coupée au passage.
 */
import { phrasesDe } from "@/briques/effet-realiste/moment";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { Id } from "@/domaine/types";
import { controlerExtraits, coupesPourExtrait, EXTRAITS, roleExtraits, type Extrait } from "@/moteurs/montage-facecam/extraits";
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
/** `aLancer` : la vidéo existe mais n'a pas encore été remise à la fabrication ; le clic suivant la reprend. */
type Rangement = { versionId: Id; propositions: Extrait[]; crees: Record<string, Id>; aLancer?: string[] };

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
  return { etat, propositions: range.propositions.map((e) => (range.crees[e.id] && !range.aLancer?.includes(e.id) ? { ...e, videoId: range.crees[e.id] } : e)) };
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
    const avant = rangementDe(video.entrees);
    const suivant: Rangement = { versionId: courante.id, propositions, crees: avant?.crees ?? {}, ...(avant?.aLancer ? { aLancer: avant.aLancer } : {}) };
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

/** Lit le rangement et l'écrit sous le verrou de la vidéo d'origine. */
async function changerRangement(videoId: Id, f: (r: Rangement) => Rangement): Promise<void> {
  await sousVerrouVideo(videoId, async () => {
    const video = await depots().videos.obtenir(videoId);
    const range = video && rangementDe(video.entrees);
    if (!video || !range) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
    await depots().videos.enregistrer({ ...video, entrees: { ...video.entrees, [CHAMP]: f(range) }, modifieLe: maintenant() });
  });
}

/** La vidéo de l'extrait, sur la même prise : créée, réglée, pas encore lancée. */
async function preparerVideo(videoId: Id, e: Extrait, entreesOrigine: Record<string, unknown>): Promise<{ videoId: Id; varianteId: Id }> {
  const origine = (await depots().videos.obtenir(videoId))!.entrees as { prises?: { rushId?: Id; fichierId?: Id; dureeSec?: number }[]; priseRetenueId?: Id };
  const prises = origine.prises ?? [];
  const source = prises.find((p) => p.rushId === origine.priseRetenueId) ?? prises.at(-1);
  if (!source?.fichierId) throw new ErreurStudio("INTROUVABLE", "La prise de cette vidéo n'est plus là.");

  const deja = rangementDe((await depots().videos.obtenir(videoId))!.entrees)!.crees[e.id];
  const existante = deja ? await depots().videos.obtenir(deja) : null;
  let cible = existante && !existante.corbeilleLe && existante.varianteId ? { videoId: existante.id, varianteId: existante.varianteId } : undefined;
  if (!cible) {
    const [{ creerVersionFacecamDepuisTexte }, { creerSeance, enregistrerPrise }] = await Promise.all([import("./envoi-facecam"), import("./tournage")]);
    // Sans texte : jamais celui de l'original, que le montage comparerait à toute la prise.
    const { varianteId } = await creerVersionFacecamDepuisTexte(undefined, e.debut.split(" ").slice(0, 10).join(" "));
    const seance = await creerSeance([varianteId]);
    const neuve = await enregistrerPrise({ seanceId: seance.id, varianteId, fichierId: source.fichierId, dureeSec: source.dureeSec ?? 0 });
    cible = { videoId: neuve.videoId, varianteId };
    await changerRangement(videoId, (r) => ({ ...r, crees: { ...r.crees, [e.id]: cible!.videoId }, aLancer: [...new Set([...(r.aLancer ?? []), e.id])] }));
  }
  // Écrit à chaque essai : une reprise après une panne repart avec les mêmes réglages.
  const { dureePriseSec } = await prise(entreesOrigine);
  const video = (await depots().videos.obtenir(cible.videoId))!;
  const entrees = (video.entrees ?? {}) as Record<string, unknown>;
  const facecam = lireEntreesFacecam(entrees);
  await depots().videos.modifier(cible.videoId, {
    entrees: {
      ...entrees,
      facecam: { ...facecam, coupes: { ...facecam.coupes, retablies: lireEntreesFacecam(entreesOrigine).coupes.retablies } },
      facecamMonteur: { ...(entrees.facecamMonteur as object | undefined), coupesDemandees: coupesPourExtrait(e, dureePriseSec, lireReglagesMonteur(entreesOrigine).coupesDemandees) },
      facecamExtraitDe: { videoId, extraitId: e.id },
    },
  });
  return cible;
}

type Creation = { creees: { extraitId: string; videoId: Id }[]; echecs: { extraitId: string; phrase: string }[] };

async function creer(videoId: Id, ids: readonly string[]): Promise<Creation> {
  const { video, courante } = await ouvrir(videoId);
  const range = rangementDe(video.entrees);
  if (!range || range.versionId !== courante.id) throw new ErreurStudio("PERIMEE", "La vidéo a changé. Cherchez à nouveau.");
  const r: Creation = { creees: [], echecs: [] };
  for (const e of range.propositions.filter((p) => ids.includes(p.id))) {
    try {
      const etat = rangementDe((await depots().videos.obtenir(videoId))!.entrees)!;
      if (etat.crees[e.id] && !etat.aLancer?.includes(e.id)) {
        r.creees.push({ extraitId: e.id, videoId: etat.crees[e.id] });
        continue;
      }
      const cible = await preparerVideo(videoId, e, courante.commande.entrees ?? {});
      const marquer = () => changerRangement(videoId, (x) => ({ ...x, aLancer: (x.aLancer ?? []).filter((i) => i !== e.id) }));
      try {
        const { monterJeLis } = await import("./fabrication-reseaux");
        await monterJeLis(cible.varianteId, { confirme: false });
        await marquer();
      } catch (err) {
        if (!(err instanceof ErreurStudio)) throw err;
        // Comme après un envoi refusé : la vidéo attend (X-06 la relance, réglage allumé).
        await import("./relance-facecam").then((m) => m.noterAttente(cible.videoId, cible.varianteId, err)).catch(() => undefined);
        await marquer();
        r.echecs.push({ extraitId: e.id, phrase: err.message });
      }
      r.creees.push({ extraitId: e.id, videoId: cible.videoId });
    } catch (err) {
      console.warn("[studio] extrait non créé :", err instanceof Error ? err.message : err);
      r.echecs.push({ extraitId: e.id, phrase: err instanceof ErreurStudio ? err.message : "Cet extrait n'a pas pu être créé. Réessayez." });
    }
  }
  return r;
}

const creations = new Map<Id, Promise<unknown>>();

/** Un geste à la fois par vidéo : double clic ou deux onglets, une seule vidéo par extrait. */
export async function creerExtraits(videoId: Id, ids: string[]): Promise<Creation> {
  await ouvrir(videoId);
  const suite = (creations.get(videoId) ?? Promise.resolve()).catch(() => undefined).then(() => creer(videoId, ids));
  creations.set(videoId, suite);
  return suite;
}
