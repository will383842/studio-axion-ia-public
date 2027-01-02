/**
 * X-19b, étape 5 : l'envoi groupé du carnet au monteur. Une remarque n'est « envoyée » qu'une fois l'échange écrit dans
 * le fil : toute panne avant laisse tout « à envoyer ».
 * Le monteur n'a pas encore d'option `remarques` : tant qu'elle n'est pas branchée, l'envoi est refusé.
 */
import "server-only";
import type { RemarqueFacecam } from "@/domaine/remarques-facecam";
import type { Id } from "@/domaine/types";
import { ecrireParametre, ErreurStudio, journaliser, maintenant } from "./_commun";
import { sousVerrouVideo } from "./fabrication";
import type { ReponseFil } from "./monteur-facecam";
import { listerRemarques, type VueRemarque } from "./remarques-facecam";

export type DiscuterRemarques = (videoId: Id, texte: string, options: { remarques: readonly RemarqueFacecam[] }) => Promise<ReponseFil>;

// À remplacer par `discuterAvecMonteur` le jour où il accepte `remarques`.
const pasBranche: DiscuterRemarques = async () => {
  throw new ErreurStudio("INDISPONIBLE", "L'envoi au monteur n'est pas encore possible : vos remarques sont gardées.");
};

const sansPlace = (liste: VueRemarque[]): RemarqueFacecam[] => liste.map(({ place, ...r }) => (void place, r));

/** Un envoi à la fois par vidéo : le second attend, puis ne trouve plus rien à envoyer. */
const files = new Map<Id, Promise<unknown>>();

export async function envoyerRemarques(videoId: Id, ids: readonly Id[], discuter: DiscuterRemarques = pasBranche): Promise<{ remarques: VueRemarque[]; reponse?: ReponseFil }> {
  const precedent = files.get(videoId) ?? Promise.resolve();
  const envoi = precedent.catch(() => undefined).then(() => envoyer(videoId, ids, discuter));
  files.set(videoId, envoi);
  try {
    return await envoi;
  } finally {
    if (files.get(videoId) === envoi) files.delete(videoId);
  }
}

async function envoyer(videoId: Id, ids: readonly Id[], discuter: DiscuterRemarques): Promise<{ remarques: VueRemarque[]; reponse?: ReponseFil }> {
  // Session, réglages et propriété de la vidéo sont vérifiés par la lecture.
  const liste = await listerRemarques(videoId);
  const choisies = sansPlace(liste).filter((r) => r.etat === "a_envoyer" && ids.includes(r.id));
  if (!choisies.length) return { remarques: liste };
  // Hors du verrou de la vidéo : le monteur le prend lui-même, et il n'est pas réentrant.
  const reponse = await discuter(videoId, "", { remarques: choisies });
  const parties = new Set(choisies.map((r) => r.id));
  await sousVerrouVideo(videoId, async () => {
    // Relu : une remarque ajoutée ou retirée pendant l'appel est respectée.
    const suivante = sansPlace(await listerRemarques(videoId)).map((r) => (parties.has(r.id) ? { ...r, etat: "envoyee" as const, envoyeeLe: maintenant(), echangeId: reponse.monteur.id } : r));
    await ecrireParametre(`facecam.remarques.${videoId}`, suivante);
  });
  await journaliser("facecam", `Remarques envoyées pour la vidéo ${videoId} : ${choisies.length}`).catch(() => undefined);
  return { remarques: await listerRemarques(videoId), reponse };
}
