/**
 * Fiche X-25a : images libres de droits prises sur internet. Fonctions PURES. Rien n'entre dans une vidéo sans la preuve
 * de sa licence ET un « oui » : `imageUtilisable` est la seule porte.
 */
export type EtatImage = "controle" | "en-attente" | "acceptee" | "refusee" | "ecartee";
export type RaisonEcart = "licence" | "credit-obligatoire" | "adresse" | "trop-lourde" | "pas-une-image" | "trop-petite" | "visage" | "panne";

export interface PreuveImage {
  source: "pexels" | "pixabay";
  page: string;
  auteur?: string;
  licence: string;
  adresseLicence: string;
  conditionsLuesLe: string;
  empreinte: string;
  recueLe: string;
}

export interface ImageInternet {
  id: string;
  etat: EtatImage;
  raison?: RaisonEcart;
  cle?: string;
  largeur: number;
  hauteur: number;
  preuve: PreuveImage;
  reponse?: { oui: boolean; le: string };
}

const MOTS_MAX = 5;
const SIGNES_MAX = 60;
const CHIFFRES_MAX = 5;

/** Les seuls mots qui sortent du serveur : 1 à 5, 60 signes ; ni numéro long, ni adresse, ni courriel. Sinon `null`. */
export function motsDeRecherche(brut: string): string | null {
  const net = brut.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!net || net.length > SIGNES_MAX || net.split(" ").length > MOTS_MAX) return null;
  // Lettres, chiffres, espaces, apostrophes et tirets : un courriel ou une adresse ne passent pas.
  if (!/^[\p{L}\p{M}\p{N} '’-]+$/u.test(net) || !/\p{L}/u.test(net)) return null;
  if ((net.match(/\p{N}/gu)?.length ?? 0) > CHIFFRES_MAX) return null;
  return net;
}

export function imageUtilisable(i: ImageInternet): boolean {
  const p = i.preuve;
  return (
    i.etat === "acceptee" &&
    i.reponse?.oui === true &&
    !!i.cle &&
    [p?.source, p?.page, p?.licence, p?.adresseLicence, p?.conditionsLuesLe, p?.empreinte, p?.recueLe].every((x) => typeof x === "string" && x.length > 0)
  );
}
