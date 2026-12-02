/**
 * St-1 · ÉLIGIBILITÉ D'UNE ÉPINGLE À L'AFFICHAGE SUR SA PAGE DU SITE (module PUR : aucun réseau, aucune écriture, rien n'est envoyé).
 *
 * Éligible si : famille « epingle » ; hors corbeille ; statut valide, programmé ou publié ; image seule (jamais une vidéo) ;
 * lien vers une page de la liste partagée ci-dessous, tel quel (JAMAIS de correction de lien par réimport : un lien hors
 * liste reste sur Pinterest, avec son motif) ; image présente ; texte alternatif d'au moins 80 caractères ; ni prix ni mot
 * interdit ; lot déclaré pour le site (`surSite`), source de l'image connue, personne déclarée (jamais devinée).
 * L'identifiant du visuel est `vis_${cle}` ; la clé de l'image du site est cet identifiant.
 */
import { motsInterditsEnvoiZernio } from "../../fournisseurs/publication/mots-interdits-envoi";
import { lienDuSite } from "../../fournisseurs/publication/liens-du-site";
import { contientPrix } from "./prix";

/** Longueur minimale du texte alternatif d'une image affichée sur le site. */
export const ALT_SITE_MIN = 80;
export const CREDIT_MAISON = "Axion IA SAS";
export const CREDIT_WILLIAMS = "Williams Jullin / Axion IA SAS";
export const STATUTS_ELIGIBLES_SITE: readonly string[] = ["valide", "programme", "publie"];

/**
 * LISTE PARTAGÉE DES PAGES qui reçoivent des infographies (chemins en /fr/, sans paramètres ; `[x]` = un segment).
 * À garder ALIGNÉE sur `ROUTES_AVEC_INFOGRAPHIES` du site (lot S-1, `src/server/epingles/routes-avec-infographies.ts`
 * du dépôt axion-ia, plan § 3.2). Une page ajoutée là-bas (lot S-6 : villes, secteur × activité, guides, mots) s'ajoute ici.
 */
export const ROUTES_AVEC_INFOGRAPHIES: readonly string[] = [
  "/fr/secteurs",
  "/fr/secteurs/[secteur]",
  "/fr/formations/secteurs",
  "/fr/blog/[slug]",
  "/fr/implementation",
  "/fr/implementation/agents",
  "/fr/implementation/chatbot",
  "/fr/implementation/crm-erp",
  "/fr/implementation/documents",
  "/fr/implementation/ia-custom",
  "/fr/implementation/integrations",
  "/fr/implementation/no-code",
  "/fr/implementation/processus",
  "/fr/implementation/structuration",
  "/fr/implementation/par-fonction",
  "/fr/implementation/par-fonction/[slug]",
  "/fr/sites-web-augmentes/chatbot-rag",
  "/fr/sites-web-augmentes/recherche-semantique",
  "/fr/roi",
  "/fr/a-propos",
  "/fr/equipe/williams",
  "/fr/journee-ia",
];

export type SourceImage = "maison" | "photo-williams" | { genre: "unsplash"; photographe: string; urlPhoto?: string };
export type Personne = "williams" | "aucune";
export interface DeclarationSite {
  /** Lot déclaré pour le site. Sans déclaration, l'épingle reste sur Pinterest. */
  surSite: true | "infographie-sans-personne";
  sourceImage?: SourceImage;
  personne?: Personne;
}

/** Ce que l'éligibilité lit d'un visuel (forme structurelle : le vrai `Visuel` convient). */
export interface VisuelPourSite {
  id: string;
  famille: string;
  statut: string;
  corbeilleLe?: string;
  epingle?: { titre: string; lien: string; texteAlternatif: string; cle?: string; image?: { cle?: string } | null; video?: unknown };
}

export interface ResultatSite {
  eligible: boolean;
  /** Motifs de refus en français (vide si éligible). */
  motifs: string[];
  /** `vis_${cle}` quand l'épingle a une clé. */
  visuelId?: string;
  chemin?: string;
  credit?: string;
  personne?: Personne;
  /** Sources non Axion : à publier avec le crédit du photographe. */
  sourceImage?: SourceImage;
}

const patron = (route: string) => new RegExp(`^${route.split("/").map((s) => (s.startsWith("[") ? "[^/]+" : s.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/")}$`);
const PATRONS = ROUTES_AVEC_INFOGRAPHIES.map(patron);

export const cheminDansLaListe = (chemin: string): boolean => PATRONS.some((p) => p.test(chemin));
export const idVisuelDeLaCle = (cle: string): string => `vis_${cle}`;

/** Chemin d'un lien du site, ou `undefined` si le lien porte des paramètres ou une ancre (jamais corrigé). */
export function cheminDuLien(lien: string): string | undefined {
  try {
    const u = new URL(lien.trim());
    if (u.search || u.hash) return undefined;
    const chemin = u.pathname.length > 1 ? u.pathname.replace(/\/$/, "") : u.pathname;
    return chemin;
  } catch {
    return undefined;
  }
}

export const altSuffisantPourLeSite = (alt: string): boolean => alt.replace(/\s+/g, " ").trim().length >= ALT_SITE_MIN;

/** Crédit affiché : « Axion IA SAS » seul, sauf portrait de Williams ou fond Unsplash (crédit du photographe). */
export function creditSite(source: SourceImage | undefined, personne: Personne | undefined): string | undefined {
  if (source !== undefined && typeof source === "object") return source.photographe.trim() ? source.photographe.trim() : undefined;
  if (personne === "williams" || source === "photo-williams") return CREDIT_WILLIAMS;
  return CREDIT_MAISON;
}

export function eligibleSurSite(visuel: VisuelPourSite, declaration: DeclarationSite | undefined, domaineSite: string): ResultatSite {
  const motifs: string[] = [];
  const e = visuel.epingle;
  if (visuel.famille !== "epingle" || !e) return { eligible: false, motifs: ["ce n'est pas une épingle"] };
  if (visuel.corbeilleLe) motifs.push("épingle en corbeille");
  if (!STATUTS_ELIGIBLES_SITE.includes(visuel.statut)) motifs.push("épingle pas encore validée");
  if (e.video) motifs.push("exclue : une vidéo ne part pas sur le site");
  if (!e.image?.cle) motifs.push("exclue : pas d'image");
  const alt = e.texteAlternatif.replace(/\s+/g, " ").trim();
  if (alt.length < ALT_SITE_MIN) motifs.push(`texte alternatif trop court (${alt.length} caractères, ${ALT_SITE_MIN} au moins)`);
  const texte = [alt, e.titre].join(" ");
  if (contientPrix(texte)) motifs.push("prix interdit dans les textes");
  if (motsInterditsEnvoiZernio(texte).length > 0) motifs.push("mot interdit dans les textes");
  let chemin: string | undefined;
  if (!lienDuSite(e.lien, domaineSite)) motifs.push("lien hors du site");
  else {
    chemin = cheminDuLien(e.lien);
    if (chemin === undefined) motifs.push("lien avec paramètres : à corriger d'abord");
    else if (!cheminDansLaListe(chemin)) motifs.push("page sans emplacement pour une infographie");
  }
  const source = declaration?.sourceImage;
  const personne = declaration?.personne ?? (declaration?.surSite === "infographie-sans-personne" ? "aucune" : undefined);
  if (!declaration) motifs.push("lot non déclaré pour le site");
  else {
    if (!source) motifs.push("source de l'image inconnue");
    else if (typeof source === "object" && !source.photographe.trim()) motifs.push("source Unsplash sans crédit du photographe");
    if (!personne) motifs.push("personne non déclarée");
    if (source === "photo-williams" && personne !== "williams") motifs.push("photo de Williams sans personne déclarée « williams »");
    if (personne === "williams" && source !== "photo-williams") motifs.push("personne « williams » : source « photo-williams » attendue");
    if (typeof source === "object" && personne === "williams") motifs.push("fond Unsplash et personne « williams » incompatibles");
  }
  const visuelId = e.cle ? idVisuelDeLaCle(e.cle) : undefined;
  if (motifs.length > 0) return { eligible: false, motifs, ...(visuelId ? { visuelId } : {}) };
  return { eligible: true, motifs: [], visuelId, chemin, personne, sourceImage: source, credit: creditSite(source, personne) };
}
