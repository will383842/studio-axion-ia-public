/**
 * PORTRAIT DE COLLABORATEUR (fiche G3) : image fixe aux couleurs d'Axion-IA.com, photo, prénom, rôle, lieu.
 * PUR, sans React, sans alias « @/ ». Deux formats : 1:1 (1080 × 1080) et 4:5 (1080 × 1350). Déterministe.
 */
export const VERSION_PORTRAIT_COLLABORATEUR = "portrait-collaborateur/1";
export type RatioPortrait = "1:1" | "4:5";
export const DIMENSIONS_PORTRAIT: Readonly<Record<RatioPortrait, { largeur: number; hauteur: number }>> = Object.freeze({
  "1:1": Object.freeze({ largeur: 1080, hauteur: 1080 }),
  "4:5": Object.freeze({ largeur: 1080, hauteur: 1350 }),
});

export type ProprietesPortrait = {
  version: typeof VERSION_PORTRAIT_COLLABORATEUR;
  prenom: string;
  /** « collaboratrice|collaborateur du réseau Axion-IA.com ». */
  role: string;
  lieu: string;
  /** Adresse de lecture de la photo (dans le stockage du Studio) ; vide : zone de photo neutre. */
  photo: string;
  ratio: RatioPortrait;
};

export function libelleRolePortrait(genre: "f" | "m" | "n"): string {
  return `${genre === "f" ? "collaboratrice" : "collaborateur"} du réseau Axion-IA.com`;
}

/** Instagram : 4:5 ; LinkedIn et Facebook : 1:1. */
export function ratioPourReseau(reseau: string): RatioPortrait {
  return reseau === "instagram" ? "4:5" : "1:1";
}

const propre = (t: string): string => t.replace(/\s+/g, " ").trim();

export function proprietesPortrait(e: { prenom: string; genre: "f" | "m" | "n"; lieu: string; photo: string; ratio: RatioPortrait }): ProprietesPortrait {
  const prenom = propre(e.prenom);
  if (!prenom) throw new Error("Portrait de collaborateur · le prénom est vide.");
  if (prenom.length > 40) throw new Error("Portrait de collaborateur · le prénom dépasse 40 signes.");
  const lieu = propre(e.lieu);
  if (lieu.length > 60) throw new Error("Portrait de collaborateur · le lieu dépasse 60 signes.");
  return { version: VERSION_PORTRAIT_COLLABORATEUR, prenom, role: libelleRolePortrait(e.genre), lieu, photo: e.photo, ratio: e.ratio };
}
