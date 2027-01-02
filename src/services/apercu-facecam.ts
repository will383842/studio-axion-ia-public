/**
 * X-22b : un aperçu (version de statut `maquette`) ne sort jamais du studio. Toujours active, aucun réglage.
 * X-22e : lancer, arrêter et retrouver l'aperçu d'une retouche, sous le réglage `facecam.apercuRapide` (éteint). La
 * version d'un aperçu naît `maquette`, numéro 0, et le reste : son état se lit sur le TRAVAIL (`apercu`), et rien de la
 * vidéo (statut, étape, version choisie, entrées) n'est écrit.
 */
import "server-only";
import type { CommandeFabrication, Id, StylesResolus, Travail, Video, VersionVideo } from "@/domaine/types";
import { heurePrete } from "@/domaine/facecam-parcours";
import { estVideoImportee } from "@/domaine/import-video-externe";
import { nouvelId } from "@/lib/ids";
import { moteurDeCommande } from "@/moteurs";
import { sansRelectureDemandee } from "@/moteurs/montage-facecam/relecture-deux-passes";
import { empreinte, lireReprise, partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { depots, ErreurStudio, horodatage, journaliser } from "./_commun";
import { exigerSession } from "./auth";
import { capaciteDisponible } from "./capacites-conteneurs";
import { preparerReglagesMoteur } from "./cas-concret-reglages";
import { parentDeLaVersion, sousVerrouVideo } from "./fabrication";
import { urlFichier } from "./fichiers";
import { lireReglageFacecam } from "./reglages-facecam";
import { annulerTravail } from "./travaux";

/** Version absente ou introuvable (vidéos anciennes ou importées) : `false`, l'appelant garde son comportement. */
export async function estApercu(versionId: Id | null | undefined): Promise<boolean> {
  if (!versionId) return false;
  return (await depots().versions.obtenir(versionId))?.statut === "maquette";
}

export async function exigerVersionFinale(versionId: Id): Promise<void> {
  if (await estApercu(versionId)) throw new ErreurStudio("APERCU_SEULEMENT", "C'est un aperçu, pas la vidéo finale.");
}

const PAS_POSSIBLE = "Pas encore possible.";

async function allume(): Promise<boolean> {
  return (await lireReglageFacecam("facecam.apercuRapide").catch(() => false)) === true;
}

type Etat = { possible: true; video: Video; choisie: VersionVideo } | { possible: false; raison: string };

async function etatApercu(videoId: Id): Promise<Etat> {
  const non = (raison: string): Etat => ({ possible: false, raison });
  if (!(await allume())) return non(PAS_POSSIBLE);
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  if (!video || video.corbeilleLe || video.statut === "archivee") return non("Cette vidéo n'existe plus.");
  const choisie = video.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (video.formatId !== "facecam" || (choisie && choisie.commande.formatId !== "facecam") || video.estDemo || estVideoImportee(video)) return non(PAS_POSSIBLE);
  if (!choisie || choisie.statut !== "prete") return non("Le premier montage part en entier.");
  if (video.statut !== "prete") return non("La vraie vidéo est en fabrication.");
  if ((await capaciteDisponible("composition.apercu", "rendu")).etat !== "disponible") return non("L'aperçu n'est pas encore disponible.");
  return { possible: true, video, choisie };
}

export async function apercuPossible(videoId: Id): Promise<{ possible: true } | { possible: false; raison: string }> {
  await exigerSession();
  const e = await etatApercu(videoId);
  return e.possible ? { possible: true } : e;
}

/** Ce que l'aperçu doit suivre : les réglages gardés sur la vidéo. Changés depuis : l'aperçu est périmé. */
const reglagesDe = (v: Video) => empreinte(JSON.stringify([v.styles ?? {}, v.ratios]));

const signature = (entrees: Record<string, unknown> | undefined, styles: StylesResolus) => signatureMontage(entrees, styles.styleVerrouille);

/**
 * L'aperçu d'une retouche : seuls les changements qui ne refont pas l'image. Aucune réservation (format sans prix), aucun
 * appel au monteur ni effet payant (la chaîne les écarte en aperçu). Un aperçu en cours est arrêté d'abord.
 *
 * UNE VRAIE RETOUCHE PASSE DEVANT : `lancerRetouche` ne sait rien de l'aperçu (le jeton de calcul la ferait attendre
 * derrière lui). L'écran appelle donc `annulerApercu` avant « Faire la vidéo ».
 */
export async function lancerApercu(videoId: Id, changement: { entrees?: Record<string, unknown>; styles?: StylesResolus }): Promise<{ travailId: Id; versionId: Id; pretVers?: string }> {
  await exigerSession();
  return sousVerrouVideo(videoId, async () => {
    const e = await etatApercu(videoId);
    if (!e.possible) throw new ErreurStudio("APERCU_INDISPONIBLE", e.raison);
    const { video, choisie } = e;
    const d = depots();
    const avant = choisie.commande;
    const entrees = sansRelectureDemandee({ ...(avant.entrees ?? {}), ...(changement.entrees ?? {}) });
    const styles = changement.styles ?? avant.styles;
    const apres = signature(entrees, styles);
    const reprise = lireReprise(choisie.projetMontage);
    if (JSON.stringify(apres) === JSON.stringify(signature(avant.entrees, avant.styles)) && styles.lut?.id === avant.styles.lut?.id)
      throw new ErreurStudio("APERCU_INUTILE", "Il n'y a rien à voir : rien n'a changé.");
    if (styles.lut?.id !== avant.styles.lut?.id || partiesARefaire(reprise?.signature, apres).has("image"))
      throw new ErreurStudio("APERCU_INDISPONIBLE", "Cette retouche se voit seulement sur la vidéo finale.");

    const commande: CommandeFabrication = { ...avant, styles, entrees: { ...entrees, facecamQualite: "apercu", facecamApercu: { reglages: reglagesDe(video) } } };
    // Le même aperçu déjà en route (double envoi, deux onglets) n'est ni relancé ni arrêté.
    for (const t of (await sesApercus(videoId)).filter(enRoute)) {
      const v = t.versionId ? await d.versions.obtenir(t.versionId) : null;
      if (v?.parentVersionId === choisie.id && JSON.stringify([v.commande.entrees, v.commande.styles]) === JSON.stringify([commande.entrees, commande.styles])) return { travailId: t.id, versionId: v.id };
    }
    await preparerReglagesMoteur(commande);
    const moteur = moteurDeCommande(commande);
    if (moteur.refusRetouche?.(commande)) throw new ErreurStudio("APERCU_INDISPONIBLE", PAS_POSSIBLE);
    await arreterLesApercus(videoId);
    const versionId = nouvelId("ver");
    const travailId = nouvelId("trav");
    const travail = await moteur.retoucher({ commande, contexte: { travailId, versionId, titre: `Aperçu — ${video.titre}` }, planIds: [], consigne: "Aperçu", parent: await parentDeLaVersion(choisie) });
    // Rien de la version d'avant n'est recopié hors la commande : ni projet, ni numéro de lien suivi, ni coût.
    await d.versions.enregistrer({ id: versionId, videoId, numero: 0, statut: "maquette", choisie: false, commande, parentVersionId: choisie.id, travailId, noteRetouche: "Aperçu", coutReel: { ...choisie.coutReel, centimes: 0 }, estDemo: choisie.estDemo, ...horodatage() } as VersionVideo);
    await d.travaux.enregistrer({ ...travail, type: "apercu", estDemo: video.estDemo });
    await journaliser("retouche", `Aperçu demandé : « ${video.titre} »`, { type: "video", id: videoId });
    const pretVers = heurePrete(travail.finEstimee) ?? undefined;
    return { travailId, versionId, ...(pretVers ? { pretVers } : {}) };
  });
}

const enRoute = (t: Travail) => t.statut === "en_file" || t.statut === "en_cours";
const sesApercus = (videoId: Id) => depots().travaux.lister((t) => t.cibleId === videoId && t.type === "apercu");

/** `annulerTravail` arrête le calcul et rend sa place. Les aperçus en échec restent tels quels. */
async function arreterLesApercus(videoId: Id): Promise<boolean> {
  let annule = false;
  for (const t of (await sesApercus(videoId)).filter(enRoute)) if (await annulerTravail(t.id)) annule = true;
  return annule;
}

export async function annulerApercu(videoId: Id): Promise<{ annule: boolean }> {
  await exigerSession();
  return { annule: await arreterLesApercus(videoId) };
}

/** Le plus récent seulement. Lecture seule : les anciens restent rangés et partent avec la vidéo. */
export async function apercuDeLaVideo(videoId: Id): Promise<{ etat: "aucun" | "en-file" | "en-cours" | "pret" | "echec"; adresse?: string; perime: boolean }> {
  await exigerSession();
  const aucun = { etat: "aucun" as const, perime: false };
  if (!(await allume())) return aucun;
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  // À dates égales, le dernier enregistré.
  const t = (await sesApercus(videoId)).sort((a, b) => a.creeLe.localeCompare(b.creeLe)).at(-1);
  if (!video || !t?.versionId || t.statut === "annule") return aucun;
  const version = await d.versions.obtenir(t.versionId);
  const reglages = (version?.commande.entrees?.facecamApercu as { reglages?: string } | undefined)?.reglages;
  const perime = version?.parentVersionId !== video.versionChoisieId || reglages !== reglagesDe(video);
  if (t.statut === "echec") return { etat: "echec", perime };
  if (t.statut === "en_file") return { etat: "en-file", perime };
  const sortie = t.statut === "termine" ? await d.sorties.trouver((s) => s.versionId === t.versionId) : null;
  const adresse = sortie ? await urlFichier(sortie.fichierId) : null;
  return adresse ? { etat: "pret", adresse, perime } : { etat: "en-cours", perime };
}
