import "server-only";
/**
 * X-25b : le « oui » pose l'image. Une image acceptée se montre comme une capture, en grand, au moment demandé : une
 * nouvelle version part, l'ancienne reste. Jamais avant la première version, et la vidéo n'attend jamais une réponse.
 * Confirmation du chat allumée : rien n'est fabriqué ; le monteur écrit la proposition à « Lancer » (`poserImageAcceptee`).
 */
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { Id } from "@/domaine/types";
import { appliquerExpliquer } from "@/moteurs/montage-facecam/monteur/expliquer";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { carteDeLImage } from "@/moteurs/montage-facecam/monteur/image-internet";
import { coupesActives, horloge, motsPourMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import { nouvelId } from "@/lib/ids";
import { depots, ErreurStudio } from "./_commun";
import { exigerSession } from "./auth";
import { capacitesDisponibles } from "./capacites-conteneurs";
import { lancerRetouche } from "./fabrication";
import { arreterFormatsRepris, reprendreFormatsEnCours } from "./formats-facecam";
import { imagesAcceptees, PREFIXE_IMAGE } from "./images-internet";
import { lireReglageFacecam } from "./reglages-facecam";

const LARGEUR_MOMENT_SEC = 4;
const allume = async (cle: string) => (await lireReglageFacecam<boolean>(cle).catch(() => false)) === true;

/** Rend la phrase à montrer. Lève seulement si l'image n'est pas permise (pas de oui, autre vidéo, réglage éteint). */
export async function poserImage(videoId: Id, imageId: string, instantSec?: number): Promise<string> {
  await exigerSession();
  if (!(await allume("facecam.imagesInternet"))) throw new ErreurStudio("FONCTION_ETEINTE", "Les images d'internet ne sont pas activées.");
  const id = `${PREFIXE_IMAGE}${imageId}`;
  const image = (await imagesAcceptees(videoId)).find((i) => i.id === id);
  if (!image) throw new ErreurStudio("IMAGE_INDISPONIBLE", "Cette image n'a pas votre oui.");

  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const courante = video?.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!courante || courante.statut !== "prete" || courante.commande.formatId !== "facecam") return "Notée. Vous pourrez la mettre quand la première version sera prête.";
  const enCours = await d.versions.lister((v) => v.videoId === videoId && v.statut === "en_fabrication" && v.numero > courante.numero);
  if (enCours.length) return "Notée. Une version se fabrique : mettez-la quand elle sera prête.";
  if (instantSec === undefined || !Number.isFinite(instantSec) || instantSec < 0) return "Notée. Où ? Placez le lecteur au bon moment.";
  if ((await capacitesDisponibles(["carte.ecran-en-grand"], "rendu"))[0]?.etat !== "disponible") return "Notée. Elle n'est pas encore dans la vidéo : le rendu ne sait pas encore la montrer.";
  // Avec « Lancer », une seule pose : celle du chat, qui écrit la proposition dans le fil.
  if (await allume("facecam.chat.confirmation")) return (await (await import("./monteur-facecam")).poserImageAcceptee(videoId, imageId, instantSec)).phrase;

  const entrees = courante.commande.entrees ?? {};
  const etat = { facecam: lireEntreesFacecam(entrees), reglages: lireReglagesMonteur(entrees) };
  if (etat.facecam.passages.some((p) => (p as { expliquer?: { captureId?: string } }).expliquer?.captureId === id)) return "Elle est déjà dans la vidéo.";
  // Chargé à la demande : le monteur appellera ce service (pas de cycle au chargement).
  const { motsDeLaPrise } = await import("./monteur-facecam");
  const mots = motsPourMonteur((await motsDeLaPrise(entrees)).mots, coupesActives(etat.facecam, etat.reglages.coupesDemandees));
  const debut = mots.filter((m) => m.monteeSec !== null && m.monteeSec >= instantSec).sort((a, b) => a.monteeSec! - b.monteeSec!)[0];
  if (!debut) return "Notée. Il n'y a plus de paroles à ce moment : choisissez-en un autre.";
  const fin = mots.filter((m) => m.monteeSec !== null && m.monteeSec >= debut.monteeSec! && m.monteeSec < debut.monteeSec! + LARGEUR_MOMENT_SEC).at(-1) ?? debut;
  const a = appliquerExpliquer(etat, carteDeLImage(image, { debutMot: debut.index, finMot: fin.index }), { mots, nouvelId });
  if ("refus" in a) return `Notée. ${a.refus}`;

  const suite = { ...entrees, facecam: a.etat.facecam, facecamMonteur: a.etat.reglages };
  try {
    // Un format ajouté en cours de fabrication est refait par la nouvelle version.
    const repris = await reprendreFormatsEnCours(videoId, suite);
    await lancerRetouche(videoId, [], `Monteur : image d'Internet à ${horloge(debut.monteeSec!)}`, { entrees: repris.entrees });
    await arreterFormatsRepris(repris.travaux);
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return `Notée. La nouvelle version n'a pas pu partir : ${e.message}`;
  }
  return `Je la mets à ${horloge(debut.monteeSec!)} : une nouvelle version se fabrique.`;
}
