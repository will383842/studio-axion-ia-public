/**
 * X-22b : un aperçu (version de statut `maquette`) ne sort jamais du studio. Toujours active, aucun réglage.
 * X-22e : lancer, arrêter et retrouver l'aperçu d'une retouche, sous le réglage `facecam.apercuRapide` (éteint). La
 * version d'un aperçu naît `maquette`, numéro 0, et le reste : son état se lit sur le TRAVAIL (`apercu`), et rien de la
 * vidéo (statut, étape, version choisie, entrées) n'est écrit.
 */
import "server-only";
import type { BlocAnimation } from "@/domaine/facecam-animation";
import type { CommandeFabrication, Id, StylesResolus, Travail, Video, VersionVideo } from "@/domaine/types";
import { heurePrete } from "@/domaine/facecam-parcours";
import { estVideoImportee } from "@/domaine/import-video-externe";
import { nouvelId } from "@/lib/ids";
import { moteurDeCommande } from "@/moteurs";
import { niveauDeLaCommande } from "@/domaine/facecam-style/niveau-animation";
import { marqueAnimation } from "@/moteurs/montage-facecam/animation";
import { plaquetteTemoin } from "@/moteurs/montage-facecam/animation-temoin";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { temoinDe } from "@/moteurs/montage-facecam/qualite-rendu";
import { sansRelectureDemandee } from "@/moteurs/montage-facecam/relecture-deux-passes";
import { empreinte, lireReprise, partiesARefaire, signatureMontage, type RepriseChaine } from "@/moteurs/montage-facecam/retouche";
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

/* X-37 : l'animation témoin est un aperçu de quelques secondes (`entrees.facecamTemoin`). Même façon de lancer,
 * d'annuler et de lire. Sous `facecam.animation.temoin` (éteint), sans effet si `facecam.apercuRapide` est éteint. */

const AUCUNE_ANIMATION = "Aucune animation n'est prévue dans cette vidéo.";
const AUCUN_AUTRE_STYLE = "Je n'ai pas d'autre style pour cette phrase.";

async function temoinAllume(): Promise<boolean> {
  return (await allume()) && (await lireReglageFacecam("facecam.animation.temoin").catch(() => false)) === true;
}

type ChoixGarde = NonNullable<RepriseChaine["animation"]>;

const modeles = (x: unknown): string[] => (Array.isArray(x) ? x.filter((m): m is string => typeof m === "string") : []);

function refusTemoin(commande: Pick<CommandeFabrication, "entrees" | "styles" | "dosageMotion">, choix: ChoixGarde | null | undefined, ecartes: string[]): string | null {
  if (!marqueAnimation(commande.entrees) || niveauDeLaCommande(commande as CommandeFabrication) === "aucun") return AUCUNE_ANIMATION;
  if (!choix?.bloc || plaquetteTemoin(choix.bloc, choix.reserve ?? [], ecartes)) return null;
  return ecartes.length ? AUCUN_AUTRE_STYLE : AUCUNE_ANIMATION;
}

/** Le dernier témoin lancé sur la version choisie (un témoin d'une autre version ne commande plus rien). */
async function dernierTemoin(videoId: Id, choisieId: Id): Promise<{ travail: Travail; version: VersionVideo } | null> {
  const tries = (await sesApercus(videoId)).sort((a, b) => a.creeLe.localeCompare(b.creeLe)).reverse();
  for (const travail of tries) {
    const version = travail.versionId ? await depots().versions.obtenir(travail.versionId) : null;
    if (version && version.parentVersionId === choisieId && temoinDe(version.commande)) return { travail, version };
  }
  return null;
}

const animationDe = (t: Travail) => (t.parametres?.chaine as EtatChaine | undefined)?.animation;

/** Ce que le témoin a choisi, tant que le niveau et le style d'animation n'ont pas changé depuis. */
function gardeDuTemoin(t: { travail: Travail; version: VersionVideo } | null, pour: CommandeFabrication): ChoixGarde | null {
  if (!t) return null;
  const a = animationDe(t.travail);
  const marque = (c: CommandeFabrication) => JSON.stringify([niveauDeLaCommande(c), c.styles?.styleVerrouille?.animation ?? null]);
  if (!a?.bloc || marque(t.version.commande) !== marque(pour)) return null;
  return { bloc: a.bloc, ...(a.reserve ? { reserve: a.reserve } : {}), ...(a.gardes ? { gardes: a.gardes } : {}), ...(a.motsCle ? { motsCle: a.motsCle } : {}) };
}

export async function temoinPossible(videoId: Id): Promise<{ possible: true } | { possible: false; raison: string }> {
  await exigerSession();
  const e = await etatApercu(videoId);
  if (!e.possible) return e;
  if (!(await temoinAllume())) return { possible: false, raison: PAS_POSSIBLE };
  const raison = refusTemoin(e.choisie.commande, lireReprise(e.choisie.projetMontage)?.animation, modeles(e.choisie.commande.entrees?.facecamAnimationEcartes));
  return raison ? { possible: false, raison } : { possible: true };
}

/** Le choix gardé du dernier témoin, encore valable ; `null` : la vraie vidéo choisit comme sans témoin. */
export async function choixDuTemoin(videoId: Id): Promise<BlocAnimation | null> {
  await exigerSession();
  if (!(await temoinAllume())) return null;
  const video = await depots().videos.obtenir(videoId);
  const choisie = video?.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
  return choisie ? (gardeDuTemoin(await dernierTemoin(videoId, choisie.id), choisie.commande)?.bloc ?? null) : null;
}

/** Ce que « Faire la vidéo » reprend du dernier témoin (`lancerRetouche`). Réglage éteint ou sans témoin : rien. */
export async function repriseDuTemoin(videoId: Id, choisieId: Id, pour: CommandeFabrication): Promise<Record<string, unknown>> {
  if (!(await temoinAllume())) return {};
  const t = await dernierTemoin(videoId, choisieId);
  if (!t) return {};
  const ecartes = temoinDe(t.version.commande)!.modelesEcartes;
  const choix = gardeDuTemoin(t, pour);
  return { ...(ecartes.length ? { facecamAnimationEcartes: ecartes } : {}), ...(choix ? { facecamChoixTemoin: choix } : {}) };
}

/** « Autre style » : un nouveau témoin, avec le modèle montré écarté. Les choix sont ceux du témoin d'avant. */
export async function autreStyle(videoId: Id): Promise<{ travailId: Id; versionId: Id; pretVers?: string }> {
  await exigerSession();
  const e = await etatApercu(videoId);
  if (!e.possible) throw new ErreurStudio("APERCU_INDISPONIBLE", e.raison);
  const t = await dernierTemoin(videoId, e.choisie.id);
  const montre = t ? animationDe(t.travail)?.posees?.[0]?.id : undefined;
  if (!t || !montre || t.travail.statut !== "termine") throw new ErreurStudio("APERCU_INDISPONIBLE", "Attendez que l'animation témoin soit prête.");
  const { facecamTemoin: _t, facecamQualite: _q, facecamApercu: _a, facecamChoixTemoin: _c, ...entrees } = t.version.commande.entrees ?? {};
  void _t;
  void _q;
  void _a;
  void _c;
  return lancerApercu(videoId, { entrees, styles: t.version.commande.styles }, { temoin: true, modelesEcartes: [...temoinDe(t.version.commande)!.modelesEcartes, montre] });
}

/**
 * L'aperçu d'une retouche : seuls les changements qui ne refont pas l'image. Aucune réservation (format sans prix), aucun
 * appel au monteur ni effet payant (la chaîne les écarte en aperçu). Un aperçu en cours est arrêté d'abord.
 *
 * UNE VRAIE RETOUCHE PASSE DEVANT : `lancerRetouche` ne sait rien de l'aperçu (le jeton de calcul la ferait attendre
 * derrière lui). L'écran appelle donc `annulerApercu` avant « Faire la vidéo ».
 */
export async function lancerApercu(videoId: Id, changement: { entrees?: Record<string, unknown>; styles?: StylesResolus }, portee?: { temoin: true; modelesEcartes?: string[] }): Promise<{ travailId: Id; versionId: Id; pretVers?: string }> {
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
    if (!portee && JSON.stringify(apres) === JSON.stringify(signature(avant.entrees, avant.styles)) && styles.lut?.id === avant.styles.lut?.id)
      throw new ErreurStudio("APERCU_INUTILE", "Il n'y a rien à voir : rien n'a changé.");
    if (styles.lut?.id !== avant.styles.lut?.id || partiesARefaire(reprise?.signature, apres).has("image"))
      throw new ErreurStudio("APERCU_INDISPONIBLE", "Cette retouche se voit seulement sur la vidéo finale.");

    let temoin: Record<string, unknown> = {};
    if (portee) {
      if (!(await temoinAllume())) throw new ErreurStudio("APERCU_INDISPONIBLE", PAS_POSSIBLE);
      const ecartes = [...new Set([...modeles(entrees.facecamAnimationEcartes), ...(portee.modelesEcartes ?? [])])];
      const pour = { ...avant, styles, entrees };
      const deLaVersion = reprise?.animation?.bloc ? reprise.animation : null;
      const duTemoin = deLaVersion ? null : gardeDuTemoin(await dernierTemoin(videoId, choisie.id), pour);
      const raison = refusTemoin(pour, deLaVersion ?? duTemoin, ecartes);
      if (raison) throw new ErreurStudio("APERCU_INDISPONIBLE", raison);
      temoin = { facecamTemoin: { modelesEcartes: ecartes }, ...(duTemoin ? { facecamChoixTemoin: duTemoin } : {}) };
    }
    const commande: CommandeFabrication = { ...avant, styles, entrees: { ...entrees, facecamQualite: "apercu", facecamApercu: { reglages: reglagesDe(video) }, ...temoin } };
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
    const travail = await moteur.retoucher({ commande, contexte: { travailId, versionId, titre: `${portee ? "Animation témoin" : "Aperçu"} — ${video.titre}` }, planIds: [], consigne: "Aperçu", parent: await parentDeLaVersion(choisie) });
    // Rien de la version d'avant n'est recopié hors la commande : ni projet, ni numéro de lien suivi, ni coût.
    await d.versions.enregistrer({ id: versionId, videoId, numero: 0, statut: "maquette", choisie: false, commande, parentVersionId: choisie.id, travailId, noteRetouche: portee ? "Animation témoin" : "Aperçu", coutReel: { ...choisie.coutReel, centimes: 0 }, estDemo: choisie.estDemo, ...horodatage() } as VersionVideo);
    await d.travaux.enregistrer({ ...travail, type: "apercu", estDemo: video.estDemo });
    await journaliser("retouche", `${portee ? "Animation témoin demandée" : "Aperçu demandé"} : « ${video.titre} »`, { type: "video", id: videoId });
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
export async function apercuDeLaVideo(videoId: Id): Promise<{ etat: "aucun" | "en-file" | "en-cours" | "pret" | "echec"; adresse?: string; perime: boolean; temoin?: true }> {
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
  const marque = version && temoinDe(version.commande) ? { temoin: true as const } : {};
  if (t.statut === "echec") return { etat: "echec", perime, ...marque };
  if (t.statut === "en_file") return { etat: "en-file", perime, ...marque };
  const sortie = t.statut === "termine" ? await d.sorties.trouver((s) => s.versionId === t.versionId) : null;
  const adresse = sortie ? await urlFichier(sortie.fichierId) : null;
  return adresse ? { etat: "pret", adresse, perime, ...marque } : { etat: "en-cours", perime, ...marque };
}
