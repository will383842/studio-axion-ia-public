/**
 * Les trois gestes de l'arrêt clair du face caméra (fiche B-06) : réessayer la mise en texte, livrer sans montage,
 * relancer les sous-titres. Un double clic rend le même travail.
 */
import "server-only";
import type { Id, Travail, Video } from "@/domaine/types";
import { BRIQUE_SANS_SOUS_TITRES } from "@/moteurs/montage-facecam/arret-clair";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { depots, ErreurStudio, sousVerrou } from "./_commun";
import { exigerSession } from "./auth";
import { lancerRetouche } from "./fabrication";
import { reessayerTravail } from "./travaux";

const CONSIGNE_RELANCE = "Sous-titres relancés";

async function videoFacecam(videoId: Id): Promise<Video> {
  await exigerSession();
  const video = await depots().videos.obtenir(videoId);
  if (!video || video.corbeilleLe || video.formatId !== "facecam") throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe pas.");
  return video;
}

const chaineDe = (t: Travail | null | undefined) => t?.parametres?.chaine as EtatChaine | undefined;
const parti = (t: Travail | null | undefined) => t?.statut === "en_file" || t?.statut === "en_cours";
const pasEnEchec = () => new ErreurStudio("PAS_EN_ECHEC", "Ce travail n'est pas en échec.");

async function derniereFabrication(videoId: Id): Promise<Travail | undefined> {
  const liste = await depots().travaux.lister((t) => t.cibleId === videoId && t.type === "fabrication");
  return liste.sort((a, b) => b.creeLe.localeCompare(a.creeLe))[0];
}

/** Pose ou retire le choix « sans montage », puis relance le travail arrêté. */
async function relancerArret(videoId: Id, sansMontage: boolean): Promise<{ travailId: Id }> {
  await videoFacecam(videoId);
  const travail = await derniereFabrication(videoId);
  if (!travail) throw pasEnEchec();
  const dejaParti = await sousVerrou(async () => {
    const t = await depots().travaux.obtenir(travail.id);
    const chaine = chaineDe(t);
    if (parti(t) && chaine) return true;
    if (!t || t.statut !== "echec" || chaine?.echec?.brique !== "transcrire" || !chaine.echec.motif) throw pasEnEchec();
    if (sansMontage && chaine.echec.motif === "illisible") throw new ErreurStudio("ILLISIBLE", "Cette vidéo ne peut pas être livrée : choisissez-en une autre.");
    const suivante: EtatChaine = { ...chaine };
    if (sansMontage) suivante.sansMontage = true;
    else delete suivante.sansMontage;
    await depots().travaux.enregistrer({ ...t, parametres: { ...t.parametres, chaine: suivante } });
    return false;
  });
  // HORS du verrou : il n'est pas réentrant.
  if (!dejaParti) {
    try {
      await reessayerTravail(travail.id);
    } catch (e) {
      if (!(e instanceof ErreurStudio && e.code === "PAS_EN_ECHEC" && parti(await depots().travaux.obtenir(travail.id)))) throw e;
    }
  }
  return { travailId: travail.id };
}

export const reessayerMiseEnTexte = (videoId: Id): Promise<{ travailId: Id }> => relancerArret(videoId, false);
export const livrerSansMontage = (videoId: Id): Promise<{ travailId: Id }> => relancerArret(videoId, true);

/** La version choisie est sortie sans sous-titres : une retouche aux entrées inchangées ne refait que l'habillage. */
export async function relancerHabillage(videoId: Id): Promise<{ travailId: Id }> {
  const video = await videoFacecam(videoId);
  const version = video.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
  const sauts = (version?.projetMontage as { sauts?: { brique: string }[] } | undefined)?.sauts;
  if (!version || !sauts?.some((s) => s.brique === BRIQUE_SANS_SOUS_TITRES)) throw new ErreurStudio("RIEN_A_RELANCER", "Cette vidéo a déjà ses sous-titres.");
  const { travailId } = await lancerRetouche(videoId, [], CONSIGNE_RELANCE, { entrees: version.commande.entrees ?? {} });
  return { travailId };
}
