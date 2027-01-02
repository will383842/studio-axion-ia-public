import "server-only";
/**
 * X-19b : le carnet de remarques, rangé dans `facecam.remarques.<vidéo>`. Lire puis écrire sous le verrou de la vidéo.
 * L'envoi groupé au monteur (étape 5) n'est pas ici : rien n'appelle encore ce service.
 */
import { z } from "zod";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { placerRemarque, REMARQUES, texteDeRemarque, type RemarqueFacecam } from "@/domaine/remarques-facecam";
import type { Id } from "@/domaine/types";
import { lireReglagesMonteur, type EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { coupesActives, monteeVersPrise } from "@/moteurs/montage-facecam/monteur/temps";
import { nouvelId } from "@/lib/ids";
import { depots, ecrireParametre, ErreurStudio, journaliser, maintenant } from "./_commun";
import { exigerSession } from "./auth";
import { sousVerrouVideo } from "./fabrication";
import { lireReglageFacecam } from "./reglages-facecam";

export interface VueRemarque extends RemarqueFacecam {
  place: { sec: number } | { retire: true };
}


const schema = z.array(
  z.looseObject({
    id: z.string(),
    versionId: z.string(),
    dansPriseSec: z.number(),
    dansMontageSec: z.number(),
    texte: z.string(),
    etat: z.enum(["a_envoyer", "envoyee"]),
    creeLe: z.string(),
  }),
);

async function lire(videoId: Id): Promise<RemarqueFacecam[]> {
  // Par le registre (donnée inscrite `facecam.remarques.*`) ; rien de rangé : `null`.
  const lu = schema.safeParse((await lireReglageFacecam<unknown>(`facecam.remarques.${videoId}`)) ?? []);
  // Illisible : on le dit, on n'écrase pas.
  if (!lu.success) throw new ErreurStudio("DONNEE_ILLISIBLE", "Le carnet de remarques est illisible : rien n'a été changé.");
  return lu.data;
}

async function ouvrir(videoId: Id) {
  await exigerSession();
  // Les retours n'agissent qu'avec l'écran unique et la confirmation du chat.
  for (const r of ["facecam.retours", "facecam.ecranUnique", "facecam.chat.confirmation"]) {
    if ((await lireReglageFacecam<boolean>(r)) !== true) throw new ErreurStudio("INDISPONIBLE", "Pas encore possible.");
  }
  const video = await depots().videos.obtenir(videoId);
  if (!video || video.corbeilleLe) throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
  if (video.formatId !== "facecam") throw new ErreurStudio("FORMAT", "Réservé aux vidéos face caméra.");
  return video;
}

async function etatDeLaVersion(videoId: Id, versionId: Id | undefined): Promise<EtatMonteur> {
  const version = versionId ? await depots().versions.obtenir(versionId) : null;
  if (!version || version.videoId !== videoId || version.commande.formatId !== "facecam") throw new ErreurStudio("INTROUVABLE", "Cette version n'est pas celle de la vidéo.");
  const entrees = version.commande.entrees ?? {};
  return { facecam: lireEntreesFacecam(entrees), reglages: lireReglagesMonteur(entrees) };
}

async function vues(videoId: Id, versionChoisieId: Id | undefined, liste: RemarqueFacecam[]): Promise<VueRemarque[]> {
  if (!liste.length) return [];
  const etat = await etatDeLaVersion(videoId, versionChoisieId);
  return liste.map((r) => ({ ...r, place: placerRemarque(r, etat) }));
}

export async function listerRemarques(videoId: Id): Promise<VueRemarque[]> {
  const video = await ouvrir(videoId);
  return vues(videoId, video.versionChoisieId, await lire(videoId));
}

async function changer(videoId: Id, geste: (liste: RemarqueFacecam[]) => RemarqueFacecam[] | Promise<RemarqueFacecam[]>): Promise<VueRemarque[]> {
  const video = await ouvrir(videoId);
  const liste = await sousVerrouVideo(videoId, async () => {
    const suivante = await geste(await lire(videoId));
    await ecrireParametre(`facecam.remarques.${videoId}`, suivante);
    return suivante;
  });
  // Jamais le texte d'une remarque au journal.
  await journaliser("facecam", `Remarques de la vidéo ${videoId} : ${liste.length}`).catch(() => undefined);
  return vues(videoId, video.versionChoisieId, liste);
}

function texteValide(brut: string): string {
  const lu = texteDeRemarque(brut);
  if ("erreur" in lu) throw new ErreurStudio("REMARQUE_REFUSEE", lu.erreur);
  return lu.texte;
}

export async function ajouterRemarque(videoId: Id, x: { versionId: Id; dansMontageSec: number; texte: string }): Promise<VueRemarque[]> {
  return changer(videoId, async (liste) => {
    const texte = texteValide(x.texte);
    if (!Number.isFinite(x.dansMontageSec) || x.dansMontageSec < 0) throw new ErreurStudio("REMARQUE_REFUSEE", "Ce moment n'existe pas dans la vidéo.");
    if (liste.filter((r) => r.etat === "a_envoyer").length >= REMARQUES.aEnvoyerMax) throw new ErreurStudio("REMARQUE_REFUSEE", `${REMARQUES.aEnvoyerMax} remarques attendent déjà : envoyez-les d'abord.`);
    // Les coupes de la version REGARDÉE, pas de la courante.
    const etat = await etatDeLaVersion(videoId, x.versionId);
    const dansPriseSec = monteeVersPrise(x.dansMontageSec, coupesActives(etat.facecam, etat.reglages.coupesDemandees));
    const suivante: RemarqueFacecam[] = [...liste, { id: nouvelId("rem"), versionId: x.versionId, dansPriseSec, dansMontageSec: x.dansMontageSec, texte, etat: "a_envoyer", creeLe: maintenant() }];
    // Au-delà du plafond, les envoyées les plus anciennes partent ; jamais une remarque à envoyer.
    let enTrop = suivante.length - REMARQUES.gardeesMax;
    return suivante.filter((r) => !(r.etat === "envoyee" && enTrop-- > 0));
  });
}

export async function modifierRemarque(videoId: Id, id: Id, texte: string): Promise<VueRemarque[]> {
  return changer(videoId, (liste) => {
    const visee = liste.find((r) => r.id === id);
    if (!visee) throw new ErreurStudio("INTROUVABLE", "Cette remarque n'existe plus.");
    if (visee.etat === "envoyee") throw new ErreurStudio("REMARQUE_REFUSEE", "Cette remarque est déjà envoyée.");
    const neuf = texteValide(texte);
    return liste.map((r) => (r.id === id ? { ...r, texte: neuf } : r));
  });
}

/** Retirer du carnet ne change rien à la vidéo, même pour une remarque envoyée. */
export async function retirerRemarque(videoId: Id, id: Id): Promise<VueRemarque[]> {
  return changer(videoId, (liste) => liste.filter((r) => r.id !== id));
}
