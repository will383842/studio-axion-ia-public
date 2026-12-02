/**
 * Verdict SEO/GEO d'une publication pour la pastille du calendrier : fonction PURE (aucun accès base, réseau ou horloge).
 * Affichage seulement : rien ici ne bloque un envoi (le blocage est côté Zernio).
 *
 * Périmètre = celui du service `seo-geo-publication` (#1978) : pinterest, instagram, facebook, linkedin.
 * Hors périmètre (TikTok, YouTube, autre réseau, story) ou vidéo : verdict `inconnu`, donc aucune pastille.
 * Les critères suivent la sortie réelle du service (`SortieSeoGeo`) : lien avec UTM, texte alternatif, nom de fichier.
 * Le 1er commentaire n'est PAS jugé ici : il a sa propre pastille (`pastillesCommentaire`), les deux ne peuvent donc pas se contredire.
 *
 * ÉTAT DU CÂBLAGE : la grille accepte `seoGeo` (Map clé de carte → verdict) mais AUCUN appelant ne la remplit encore.
 * Le branchement réel (calculer les booléens ci-dessous pour chaque publication) viendra dans une PR ultérieure,
 * quand les données seront fournies. Tant que `seoGeo` est absent, aucune pastille n'est affichée.
 */
import type { ReseauSeo } from "@/services/seo-geo-publication";

/** Réseaux couverts par le service #1978. */
const RESEAUX_SEO: ReadonlySet<ReseauSeo> = new Set<ReseauSeo>(["pinterest", "instagram", "facebook", "linkedin"]);

/** Média de la publication : seul « image » exige texte alternatif et nom de fichier ; « video » n'est pas couvert. */
export type MediaSeoGeo = "image" | "video" | "aucun";

/** Un élément connu : présent (vrai) ou absent (faux). `undefined` : on ne sait pas, jamais « manquant ». */
export interface EntreeVerdictSeoGeo {
  /** Réseau de la publication (chaîne libre côté calendrier) ; hors des 4 du service => aucune pastille. */
  reseau: string;
  story?: boolean;
  media?: MediaSeoGeo;
  /** `SortieSeoGeo.lienAvecUtm` non vide. */
  lien?: boolean;
  /** `SortieSeoGeo.texteAlternatif` non vide (exigé seulement pour une image). */
  texteAlternatif?: boolean;
  /** `SortieSeoGeo.nomFichier` non vide (exigé seulement pour une image). */
  nomFichier?: boolean;
}

export type EtatVerdictSeoGeo = "complet" | "incomplet" | "inconnu";

export interface VerdictSeoGeo {
  etat: EtatVerdictSeoGeo;
  /** Éléments manquants, dans l'ordre d'affichage. */
  manques: string[];
  /** Texte de la pastille (vide si inconnu : rien à afficher). */
  etiquette: string;
}

const INCONNU: VerdictSeoGeo = { etat: "inconnu", manques: [], etiquette: "" };

export function verdictSeoGeo(e: EntreeVerdictSeoGeo): VerdictSeoGeo {
  if (e.story === true || !RESEAUX_SEO.has(e.reseau as ReseauSeo)) return INCONNU;
  if (e.media !== "image" && e.media !== "aucun") return INCONNU; // vidéo ou média non précisé : pas couvert
  const requis: Array<[string, boolean | undefined]> = [["lien", e.lien]];
  if (e.media === "image") requis.push(["texte alternatif", e.texteAlternatif], ["nom de fichier", e.nomFichier]);
  const manques = requis.filter(([, v]) => v === false).map(([nom]) => nom);
  if (manques.length > 0) return { etat: "incomplet", manques, etiquette: `SEO/GEO incomplet : manque ${manques.join(", ")}` };
  if (requis.every(([, v]) => v === true)) return { etat: "complet", manques: [], etiquette: "SEO/GEO complet" };
  return INCONNU;
}

/*
 * ORIGINE DES DONNÉES AU CÂBLAGE (pas de câblage ici) :
 * - reseau, story : champs `reseau` et `story` de l'entrée du calendrier (même source que `pastillesCommentaire`).
 * - media : type de contenu de l'entrée (`EntreeCarte.type`) : « image », « carrousel » et « infographie » => "image" ;
 *   « video » => "video" ; publication texte seul => "aucun".
 * - lien : `SortieSeoGeo.lienAvecUtm` du service `genererSeoGeo` (src/services/seo-geo-publication.ts) non vide.
 * - texteAlternatif : `SortieSeoGeo.texteAlternatif` non vide.
 * - nomFichier : `SortieSeoGeo.nomFichier` non vide.
 * Une donnée non calculée reste `undefined` (jamais `false`) : le verdict est alors « inconnu », pas « incomplet ».
 */
