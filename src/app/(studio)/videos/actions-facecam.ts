"use server";

/**
 * Actions serveur de « Votre vidéo » face caméra (plan facecam v4, lot D) : fil « Discuter avec mon monteur »,
 * consignes, coupes, image, version d'avant, liste des versions, habitudes et animations gardées. Chaque action renvoie un Resultat
 * sérialisable ; la session est vérifiée par chaque service.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import type { ImageFacecam } from "@/domaine/facecam";
import type { ChoixPassage } from "@/moteurs/montage-facecam/monteur/choix-passages";
import type { ModeleCarte } from "@/moteurs/montage-facecam/monteur/operations";
import { ErreurStudio, essayer, type Resultat } from "@/services/_commun";
import { repondreAvisPrise } from "@/services/envoi-facecam";
import { repondreEffacementPrise } from "@/services/garde-prise-facecam";
import { lancerVersionComplete } from "@/services/version-complete-facecam";
import { livrerSansMontage, reessayerMiseEnTexte, relancerHabillage } from "@/services/arret-clair-facecam";
import { reglerSeuilAlerte } from "@/services/cout-reel-video";
import { transcrireRemarque, type ResultatDictee } from "@/services/dictee-facecam";
import { deciderLogo, type VueLogo } from "@/services/logos-outils";
import {
  ajouterHabitude,
  annulerConsigneMonteur,
  basculerPassage,
  changerAnimationCarte,
  changerTexteCarte,
  deplacerCarte,
  discuterAvecMonteur,
  garderAnimation,
  renommerAnimation,
  retirerAnimation,
  lireInstant,
  preparerReglages,
  remettreCarteAuto,
  retirerCarteAuto,
  retirerHabitude,
  retirerPassage,
  reessayerEffetPassage,
  retoucherImage,
  trierPassages,
  validerMonLook,
  revenirVersionAvant,
  type AnimationGardee,
  type HabitudeMonteur,
  type PassagesTries,
  type ReponseFil,
} from "@/services/monteur-facecam";
import { annulerApercu, autreStyle, lancerApercu } from "@/services/apercu-facecam";
import { lectureDeLaVersion, revenirAVersion, versionsDeLaVideo, type VueVersions } from "@/services/versions-facecam";

function rafraichir(videoId?: string) {
  revalidatePath("/videos");
  if (videoId) revalidatePath(`/videos/${videoId}`);
}

export async function discuterAvecMonteurAction(videoId: string, texte: string, options: { dicte?: boolean; garderPourLesProchaines?: boolean } = {}): Promise<Resultat<ReponseFil>> {
  const r = await essayer(() => discuterAvecMonteur(videoId, texte, options));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function annulerConsigneAction(videoId: string, consigneId: string): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => annulerConsigneMonteur(videoId, consigneId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function basculerCoupeAction(videoId: string, coupeId: string, retablir: boolean): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => basculerPassage(videoId, coupeId, retablir));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

const idPassage = z.string().min(1).max(200);
const schemaChoix = z.array(
  z.discriminatedUnion("choix", [
    z.strictObject({ id: idPassage, choix: z.literal("couper") }),
    z.strictObject({ id: idPassage, choix: z.literal("garder") }),
    z.strictObject({ id: idPassage, choix: z.literal("decaler"), debutSec: z.number(), finSec: z.number() }),
  ]),
);

/** B-11b : plusieurs passages réglés d'un coup, un seul montage. */
export async function trierPassagesAction(videoId: string, choix: ChoixPassage[], versionId?: string): Promise<Resultat<PassagesTries>> {
  const r = await essayer(async () => {
    const lus = schemaChoix.safeParse(choix);
    if (!lus.success || (versionId !== undefined && typeof versionId !== "string")) throw new ErreurStudio("CHOIX_INVALIDES", "Choix illisibles : rouvrez la liste.");
    return trierPassages(videoId, lus.data, { versionId });
  });
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function retoucherImageAction(videoId: string, image: Partial<ImageFacecam>, garder: boolean): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => retoucherImage(videoId, image, { garder }));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** V6 P0 n° 5 : « C'est mon look » (premier usage, sans nouvelle version). */
export async function validerMonLookAction(videoId: string): Promise<Resultat<{ reference: boolean }>> {
  const r = await essayer(() => validerMonLook(videoId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function revenirVersionAvantAction(videoId: string): Promise<Resultat<{ versionId: string }>> {
  const r = await essayer(() => revenirVersionAvant(videoId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function garderAnimationAction(videoId: string, contenuCle: string, description: string): Promise<Resultat<AnimationGardee>> {
  const r = await essayer(() => garderAnimation(videoId, contenuCle, description));
  revalidatePath("/bibliotheque");
  if (r.ok) rafraichirFaceCamera();
  return r;
}

export async function renommerAnimationAction(id: string, nom: string): Promise<Resultat<void>> {
  const r = await essayer(() => renommerAnimation(id, nom));
  revalidatePath("/bibliotheque");
  if (r.ok) rafraichirFaceCamera();
  return r;
}

export async function retirerAnimationAction(id: string): Promise<Resultat<void>> {
  const r = await essayer(() => retirerAnimation(id));
  revalidatePath("/bibliotheque");
  if (r.ok) rafraichirFaceCamera();
  return r;
}

export async function ajouterHabitudeAction(texte: string): Promise<Resultat<HabitudeMonteur>> {
  const r = await essayer(() => ajouterHabitude(texte));
  revalidatePath("/reglages");
  if (r.ok) rafraichirFaceCamera();
  return r;
}

export async function retirerHabitudeAction(id: string): Promise<Resultat<void>> {
  const r = await essayer(() => retirerHabitude(id));
  revalidatePath("/reglages");
  if (r.ok) rafraichirFaceCamera();
  return r;
}

export async function retirerPassageAction(videoId: string, passageId: string): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => retirerPassage(videoId, passageId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** 10/10 : feuille « Cartes et effets » — retirer, remettre, déplacer, changer le texte (cartes automatiques comprises). */
export async function retirerCarteAutoAction(videoId: string, cle: string): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => retirerCarteAuto(videoId, cle));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function remettreCarteAutoAction(videoId: string, cle: string): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => remettreCarteAuto(videoId, cle));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function deplacerCarteAction(videoId: string, origine: "auto" | "monteur", id: string, instant: string): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(async () => {
    const sec = lireInstant(instant);
    if (sec === null) throw new ErreurStudio("INSTANT", "Indiquez un moment de la vidéo, par exemple 0:32.");
    return deplacerCarte(videoId, origine, id, sec);
  });
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function changerTexteCarteAction(videoId: string, origine: "auto" | "monteur", id: string, textes: string[]): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => changerTexteCarte(videoId, origine, id, textes));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function changerAnimationCarteAction(videoId: string, id: string, modele: ModeleCarte): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => changerAnimationCarte(videoId, id, modele));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function reessayerEffetAction(videoId: string, passageId: string): Promise<Resultat<{ travailId?: string; aConfirmer?: boolean }>> {
  const r = await essayer(() => reessayerEffetPassage(videoId, passageId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** B-06 : les trois gestes de l'arrêt clair. */
async function geste(videoId: string, f: (id: string) => Promise<{ travailId: string }>): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => f(videoId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** B-14 : « Monter quand même » ou « Je refilme ». */
export async function repondreAvisPriseAction(videoId: string, reponse: "monter" | "refilmer"): Promise<Resultat<{ etat: "rien" | "continue" | "annulee" }>> {
  const r = await essayer(() => repondreAvisPrise(videoId, reponse));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function reessayerMiseEnTexteAction(videoId: string): Promise<Resultat<{ travailId: string }>> {
  return geste(videoId, reessayerMiseEnTexte);
}

export async function livrerSansMontageAction(videoId: string): Promise<Resultat<{ travailId: string }>> {
  return geste(videoId, livrerSansMontage);
}

export async function relancerHabillageAction(videoId: string): Promise<Resultat<{ travailId: string }>> {
  return geste(videoId, relancerHabillage);
}

/** X-21 : la liste des versions (`toutes` : les changements de chaque ligne, pas seulement des dix premières). */
export async function versionsDeLaVideoAction(videoId: string, toutes?: boolean): Promise<Resultat<VueVersions>> {
  return essayer(() => versionsDeLaVideo(videoId, { toutes }));
}

export async function lectureDeLaVersionAction(videoId: string, versionId: string): Promise<Resultat<{ adresse: string; numero: number }>> {
  return essayer(() => lectureDeLaVersion(videoId, versionId));
}

export async function revenirAVersionAction(videoId: string, versionId: string): Promise<Resultat<{ numero: number; phrase: string }>> {
  const r = await essayer(() => revenirAVersion(videoId, versionId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** X-03 : seuil d'alerte sur le coût d'une vidéo, en centimes ; `null` : le seuil habituel. */
export async function reglerSeuilAlerteAction(centimes: number | null, videoId?: string): Promise<Resultat<number>> {
  const r = await essayer(() => reglerSeuilAlerte(centimes));
  revalidatePath("/reglages");
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** D-12b : le Oui ou le Non d'un logo. */
export async function validerLogoOutilAction(outil: string, empreinte: string, decision: "oui" | "non", videoId?: string): Promise<Resultat<VueLogo[]>> {
  const r = await essayer(() => deciderLogo(outil, empreinte, decision));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** X-19a : la dictée maison. Rien n'est gardé, donc aucun écran à rafraîchir. */
export async function transcrireRemarqueAction(donnees: FormData): Promise<Resultat<ResultatDictee>> {
  return essayer(() => {
    const son = donnees.get("son");
    if (!(son instanceof Blob)) throw new ErreurStudio("DICTEE_TYPE", "Aucun enregistrement reçu.");
    const videoId = donnees.get("videoId");
    return transcrireRemarque(typeof videoId === "string" && videoId ? videoId : null, son, Number(donnees.get("dureeSec")));
  });
}

/** X-27 : la vidéo livrée sans retouche du visage est refaite en entier ; l'actuelle reste en place. */
export async function lancerVersionCompleteAction(videoId: string): Promise<Resultat<{ travailId: string }>> {
  const r = await essayer(() => lancerVersionComplete(videoId));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** X-18b : « Oui, effacer » ou « Non, garder ». Aucun effacement dans la requête de l'écran. */
export async function repondreEffacementPriseAction(videoId: string, reponse: "oui" | "non"): Promise<Resultat<{ statut: string }>> {
  const r = await essayer(async () => ({ statut: (await repondreEffacementPrise(videoId, reponse)).statut }));
  rafraichir(videoId);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** X-22d : voir une petite version avant de lancer la vraie. Les choix de l'écran ne sont pas appliqués. */
export async function lancerApercuAction(videoId: string, changements: unknown): Promise<Resultat<{ travailId: string; pretVers?: string }>> {
  const r = await essayer(async () => {
    const p = await preparerReglages(videoId, changements);
    if ("rien" in p) throw new ErreurStudio("APERCU_INUTILE", "Il n'y a rien à voir : rien n'a changé.");
    const { travailId, pretVers } = await lancerApercu(videoId, { styles: p.styles, entrees: p.entrees });
    return { travailId, ...(pretVers ? { pretVers } : {}) };
  });
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function annulerApercuAction(videoId: string): Promise<Resultat<{ annule: boolean }>> {
  const r = await essayer(() => annulerApercu(videoId));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

/** X-37 : une animation, sur quelques secondes. Elle s'annule comme un aperçu (`annulerApercuAction`). */
export async function lancerTemoinAction(videoId: string, changements: unknown): Promise<Resultat<{ travailId: string; pretVers?: string }>> {
  const r = await essayer(async () => {
    const p = await preparerReglages(videoId, changements);
    const { travailId, pretVers } = await lancerApercu(videoId, "rien" in p ? {} : { styles: p.styles, entrees: p.entrees }, { temoin: true });
    return { travailId, ...(pretVers ? { pretVers } : {}) };
  });
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function autreStyleAction(videoId: string): Promise<Resultat<{ travailId: string; pretVers?: string }>> {
  const r = await essayer(async () => {
    const { travailId, pretVers } = await autreStyle(videoId);
    return { travailId, ...(pretVers ? { pretVers } : {}) };
  });
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}
