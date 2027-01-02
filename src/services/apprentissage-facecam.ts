import "server-only";
/**
 * X-34 : les règles à retenir, comptées sur les dernières vidéos face caméra. Proposer ne fait que lire ; rien n'est écrit
 * sans « Oui » ou « Non ». Aucun appel à Claude, aucune version lancée.
 */
import { appliquerReglages, CHAMPS } from "@/domaine/reglages-facecam-ecran";
import type { Id } from "@/domaine/types";
import { APPRENTISSAGE, reglesProposees, type RegleApprise, type VideoCorrigee } from "@/moteurs/montage-facecam/monteur/apprentissage";
import { depots, ErreurStudio } from "./_commun";
import { exigerSession } from "./auth";
import { lireReglageFacecam } from "./reglages-facecam";
import { garderDansLeStyle, ouvertureDesReglages } from "./style-facecam";

export interface VueRegles {
  numeroDuStyle: number;
  proposees: RegleApprise[];
}

// Chargé à la demande : le monteur appellera ce service (pas de cycle au chargement).
const monteur = () => import("./monteur-facecam");

async function ouvrir(videoId: Id) {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.styleApprend"))) throw new ErreurStudio("INDISPONIBLE", "Pas encore possible.");
  const video = await depots().videos.obtenir(videoId);
  const courante = video?.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
  if (!video || video.corbeilleLe || !courante) throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
  if (courante.commande.formatId !== "facecam") throw new ErreurStudio("FORMAT", "Réservé aux vidéos face caméra.");
  if (courante.statut !== "prete") throw new ErreurStudio("INDISPONIBLE", "La vidéo n'est pas encore prête.");
}

async function dernieresVideos(): Promise<VideoCorrigee[]> {
  const { filMonteur, valeursDeLaVersion } = await monteur();
  const videos = await depots().videos.lister((v) => v.formatId === "facecam" && !v.corbeilleLe && !!v.versionChoisieId);
  const recentes = videos.sort((a, b) => b.creeLe.localeCompare(a.creeLe)).slice(0, APPRENTISSAGE.videosLues);
  return Promise.all(
    recentes.map(async (video) => {
      const version = await depots().versions.obtenir(video.versionChoisieId!);
      const origine = version?.commande.styles?.styleOrigine ?? {};
      const fil = await filMonteur(video.id);
      // Comprise : la réponse qui suit a fait une version, ou a compris chaque point.
      const demandes = fil.flatMap((m, i) => {
        const reponse = m.de === "will" ? fil[i + 1] : undefined;
        const comprise = reponse?.de === "monteur" && (!!reponse.versionId || (!!reponse.resumes?.length && reponse.resumes.every((r) => r.comprise)));
        return comprise ? [m.texte] : [];
      });
      return {
        videoId: video.id,
        le: video.creeLe,
        valeurs: version ? await valeursDeLaVersion(video, version.commande) : {},
        choisis: CHAMPS.filter((c) => origine[c.chemin] === "video").map((c) => c.cle),
        demandes,
      };
    }),
  );
}

export async function proposerRegles(videoId: Id): Promise<VueRegles> {
  await ouvrir(videoId);
  const { listerHabitudes, listerRefus, valeursDeLaVersion } = await monteur();
  const { courant, ouverts } = await ouvertureDesReglages();
  const video = (await depots().videos.obtenir(videoId))!;
  const enVigueur = await valeursDeLaVersion(video, { formatId: "facecam", entrees: {}, styles: { styleVerrouille: courant } } as never);
  const proposees = reglesProposees({ videos: await dernieresVideos(), courant: enVigueur, ouverts, refusees: await listerRefus(), habitudes: (await listerHabitudes()).map((h) => h.texte) });
  return { numeroDuStyle: courant.numero, proposees };
}

/** La règle est RECALCULÉE avant d'écrire : ce que l'écran a montré ne fait pas foi. */
export async function repondreRegle(videoId: Id, regleId: string, reponse: "oui" | "non", numeroLu: number): Promise<VueRegles> {
  const regle = (await proposerRegles(videoId)).proposees.find((r) => r.id === regleId);
  if (!regle) throw new ErreurStudio("REGLES_CHANGEES", "Ces règles ont changé, rechargez.");
  if (reponse === "non") await (await monteur()).refuserRegle(regle.id);
  else if (regle.sorte === "habitude") await (await monteur()).ajouterHabitude(regle.texte);
  else {
    const { courant } = await ouvertureDesReglages();
    const deLaVideo = appliquerReglages({ styles: { styleVerrouille: courant, styleOrigine: {} } as never, valeurs: regle.valeur, courant }).styleVerrouille!;
    await garderDansLeStyle({ geste: { garderPourMesVideos: true, numeroLu }, deLaVideo, champs: [regle.champ], teint: courant.visage.peauCible });
  }
  return proposerRegles(videoId);
}
