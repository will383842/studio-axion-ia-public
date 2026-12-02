/**
 * Verdict SEO/GEO d'une publication pour la pastille du calendrier : fonction PURE (aucun accès base, réseau ou horloge).
 * Affichage seulement : rien ici ne bloque un envoi (le blocage est côté Zernio).
 * Réutilise la règle « ce réseau a-t-il un 1er commentaire ? » de `pastillesCommentaire` au lieu de la recopier,
 * et les noms de réseaux du service `seo-geo-publication`.
 */
import { pastillesCommentaire } from "./pastilles";
import type { ReseauSeo } from "@/services/seo-geo-publication";

/** Un élément connu : texte présent (vrai) ou absent (faux). `undefined` : on ne sait pas, jamais « manquant ». */
export interface EntreeVerdictSeoGeo {
  reseau: ReseauSeo | string;
  story?: boolean;
  titre?: boolean;
  motCle?: boolean;
  lien?: boolean;
  texteAlternatif?: boolean;
  premierCommentaire?: boolean;
}

export type EtatVerdictSeoGeo = "complet" | "incomplet" | "inconnu";

export interface VerdictSeoGeo {
  etat: EtatVerdictSeoGeo;
  /** Éléments manquants, dans l'ordre d'affichage. */
  manques: string[];
  /** Texte de la pastille (vide si inconnu : rien à afficher). */
  etiquette: string;
}

export function verdictSeoGeo(e: EntreeVerdictSeoGeo): VerdictSeoGeo {
  const requis: Array<[string, boolean | undefined]> = [
    ["titre", e.titre],
    ["mot-clé", e.motCle],
    ["lien", e.lien],
    ["texte alternatif", e.texteAlternatif],
  ];
  // Le 1er commentaire n'est requis que si le réseau en a un (ni story, ni Pinterest, TikTok, YouTube).
  if (pastillesCommentaire({ reseau: e.reseau, story: e.story }).commentaire.etat !== "sans-objet") {
    requis.push(["1er commentaire", e.premierCommentaire]);
  }
  const manques = requis.filter(([, v]) => v === false).map(([nom]) => nom);
  if (manques.length > 0) {
    return { etat: "incomplet", manques, etiquette: `SEO/GEO incomplet : manque ${manques.join(", ")}` };
  }
  if (requis.every(([, v]) => v === true)) return { etat: "complet", manques: [], etiquette: "SEO/GEO complet" };
  return { etat: "inconnu", manques: [], etiquette: "" };
}
