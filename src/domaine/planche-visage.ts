/**
 * PLANCHE « AVANT / APRÈS » du visage : trois moments de la prise, aux niveaux de retouche. PUR.
 * La planche se calcule à la demande, jamais dans la fabrication : elle ne retient aucune vidéo.
 */
import type { NiveauRetouche } from "./retouche-visage";

export type MomentPlanche = "bouche-fermee" | "sourire" | "geste";

/** Rectangle dans l'image : chaque nombre va de 0 à 1. */
export interface Cadre01 {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

export interface ImagePlanche {
  moment: MomentPlanche;
  niveau: NiveauRetouche;
  cle: string;
  instantSec: number;
  zones: { yeux: Cadre01; bouche: Cadre01 };
}

const PARTIE_CLE = /^[A-Za-z0-9-]+$/;

/** Identifiant du travail au serveur de montage : mêmes entrées, même identifiant, donc un seul calcul. */
export function cleTravailPlanche(x: { videoId: string; versionId: string; empreinte: string }): string {
  const parties = [x.videoId, x.versionId, x.empreinte];
  const cle = `planche_${parties.join("_")}`;
  if (!parties.every((p) => PARTIE_CLE.test(p)) || cle.length > 200) throw new Error("Identifiant de planche refusé.");
  return cle;
}

export const PHRASES_PLANCHE: Record<"preparation" | "sans-visage" | "echec" | "trop-long" | "prise-effacee" | "ancien-conteneur", string> = {
  preparation: "Images en préparation",
  "sans-visage": "Pas de visage net sur cette prise, la vidéo est faite sans retouche.",
  echec: "Les images n'ont pas pu être préparées. Votre vidéo n'est pas touchée.",
  "trop-long": "La préparation des images est trop longue. Votre vidéo n'est pas touchée.",
  "prise-effacee": "La prise de départ a été effacée : la comparaison n'est plus possible. Votre vidéo n'est pas touchée.",
  "ancien-conteneur": "La comparaison avant / après n'est pas encore possible. Votre vidéo n'est pas touchée.",
};

/** Ce que l'écran reçoit. Les adresses sont signées par le service, jamais les clés de stockage. */
export type VuePlanche =
  | { etat: "preparation" }
  | { etat: "prete"; images: (Omit<ImagePlanche, "cle"> & { url: string })[]; grain: { avec: string; sans: string } | null; niveau: NiveauRetouche }
  | { etat: "sans-planche"; raison: keyof typeof PHRASES_PLANCHE };
