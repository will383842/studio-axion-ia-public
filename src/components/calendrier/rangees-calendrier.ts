/**
 * Câblage du calendrier : de la semaine et des cibles par format, tire les rangées de la grille, le bilan par format et les
 * pastilles de premier commentaire. Fonctions PURES : aucun accès base ni réseau, aucune horloge (les jours sont fournis).
 *
 * POINTS D'EXTENSION (rien n'est inventé ici) :
 *  - infographie animée : comptée (T8). La marque `animee` de la publication remonte sur l'entrée ; elle ne classe en « infographie animée » que sur les réseaux où le format est permis (LinkedIn, Instagram, Facebook, TikTok) ;
 *    chaque réseau a sa cible (animeesLinkedin…), comme les carrousels et les infographies ; elles partagent la rangée « Infographies » du réseau.
 *  - mot à commenter : `pastillesDesEntrees` ne reçoit pas encore le mot ni son guide (voir la fin de `domaine/calendrier/pastilles.ts`
 *    pour l'origine des données) ; tant que `mot` est absent, aucune pastille de mot n'est montrée.
 *  - article : aucune source ne marque encore une publication « article » ; la rangée existe et reste vide.
 */
import type { CiblesFormat, CleCibleFormat } from "@/domaine/cadence/cibles-format";
import { bilanSemaine, formatDe, joursAttendus, type BilanSemaine, type CibleFormat, type EntreeFormat, type FormatEditorial } from "@/domaine/calendrier/format-editorial";
import { pastillesCommentaire, type PastillesCommentaire } from "@/domaine/calendrier/pastilles";
import type { IdReseau } from "@/domaine/types";
import type { EntreeCarte } from "./CarteEntreeCalendrier";
import type { RangeeGrille } from "./GrilleSemaine";
import { formatAfficheDepuisEditorial, formatAfficheSimple, nombreVisuels, type FormatAffiche } from "./formats-visuels";

/** Cibles suivies ailleurs (section « Stories », réglages de cadence) : réglables ici mais jamais comptées ici. */
export const CIBLES_SUIVIES_AILLEURS: readonly (keyof CiblesFormat)[] = ["storiesInstagram", "storiesFacebook"];

/** Ce que la fonction lit d'une entrée : une carte, avec sa durée et son rapport d'image si le média les donne. */
export type EntreeLue = EntreeCarte & { texte?: string; premierCommentaire?: string; media?: { ratio?: string; dureeSec?: number; pages?: readonly string[] } };

/**
 * Ce que les compteurs lisent d'une carte, sans média ni adresses signées (léger à envoyer au navigateur) : voir `entreeCompteur`.
 * Même forme que `EntreeLue`, donc utilisable partout où une carte l'est.
 */
export type EntreeCompteur = Pick<EntreeCarte, "cle" | "jour" | "reseau" | "type" | "etat" | "story" | "animee" | "article" | "reel"> & { premierCommentaire?: string; media?: { ratio?: string; dureeSec?: number } };

/** Réduit une carte à ce que lisent les compteurs ; les champs absents restent absents. */
export function entreeCompteur(e: EntreeLue): EntreeCompteur {
  const media = e.media && (e.media.ratio !== undefined || e.media.dureeSec !== undefined) ? { ...(e.media.ratio !== undefined ? { ratio: e.media.ratio } : {}), ...(e.media.dureeSec !== undefined ? { dureeSec: e.media.dureeSec } : {}) } : undefined;
  return {
    cle: e.cle,
    jour: e.jour,
    reseau: e.reseau,
    type: e.type,
    etat: e.etat,
    ...(e.story ? { story: true } : {}),
    ...(e.animee ? { animee: true } : {}),
    ...(e.article ? { article: true } : {}),
    ...(e.reel ? { reel: true } : {}),
    ...(typeof e.premierCommentaire === "string" ? { premierCommentaire: e.premierCommentaire } : {}),
    ...(media ? { media } : {}),
  };
}

/**
 * États qui comptent comme une publication de la semaine (liste blanche) : programmée, publiée, à valider, brouillon, à corriger,
 * et leurs variantes chez le diffuseur ou en cours d'envoi. Ni idée, ni essai, ni carte « manquée », ni refusée, archivée ou proposée.
 * Un échec d'envoi s'affiche « à corriger » (`etatAffiche`) et COMPTE : la publication existe, elle est à reprendre. Le mot « echec » seul n'est jamais
 * un état affiché. Un état inconnu ne compte pas : rien n'est compté sans preuve.
 */
const ETATS_COMPTES: ReadonlySet<string> = new Set(["programme", "publie", "a_valider", "brouillon", "a_corriger", "programme_diffuseur", "brouillon_buffer", "en_cours", "a_verifier"]);
export const compte = (e: Pick<EntreeCarte, "etat">): boolean => ETATS_COMPTES.has(e.etat);

/** Une carte vue comme une `EntreeFormat`. Un reel (marque de la carte) est une vidéo 9:16 de durée connue. */
export function entreeFormat(e: EntreeLue): EntreeFormat {
  return {
    jour: e.jour,
    reseau: e.reseau,
    type: e.type === "image" || e.type === "video" || e.type === "carrousel" || e.type === "infographie" ? e.type : "image",
    story: e.story,
    animee: e.animee,
    article: e.article,
    // Un reel ne se décide que par la marque de la carte (`reel`), jamais par le rapport d'image ou la durée du média.
    ratio: e.reel ? "9:16" : null,
    dureeSec: e.reel ? (e.media?.dureeSec ?? 1) : null,
    etat: e.etat,
  };
}

/** Format éditorial d'une carte. */
export const formatDeEntree = (e: EntreeLue): FormatEditorial => formatDe(entreeFormat(e));

/**
 * Cibles de la semaine comptées au bilan : une par réglage et par réseau, sauf les cibles à 0, et les stories.
 * Stories : un seul objectif, celui de la section « Stories » (réglages de cadence) ; ni bilan ni rangée ici, pour ne pas avoir deux chiffres.
 * Vidéos, carrousels, infographies et infographies animées : une ligne par réseau. Les anciennes cibles « tous réseaux » ne sont plus comptées (double compte).
 */
export function ciblesDepuisReglages(c: CiblesFormat): CibleFormat[] {
  const toutes: CibleFormat[] = [
    { format: "epingle", reseau: "pinterest", parSemaine: c.epinglesPinterest },
    { format: "infographie", reseau: "pinterest", parSemaine: c.infographiesPinterest },
    { format: "reel", reseau: "instagram", parSemaine: c.reelsInstagram },
    { format: "reel", reseau: "facebook", parSemaine: c.reelsFacebook },
    { format: "video-longue", reseau: "youtube", parSemaine: c.videosLonguesYoutube },
    { format: "video-longue", reseau: "linkedin", parSemaine: c.videosLinkedin },
    { format: "video-courte", reseau: "tiktok", parSemaine: c.videosTiktok },
    { format: "video-courte", reseau: "youtube-shorts", parSemaine: c.shortsYoutube },
    { format: "carrousel", reseau: "linkedin", parSemaine: c.carrouselsLinkedin },
    { format: "carrousel", reseau: "instagram", parSemaine: c.carrouselsInstagram },
    { format: "carrousel", reseau: "facebook", parSemaine: c.carrouselsFacebook },
    { format: "carrousel", reseau: "tiktok", parSemaine: c.carrouselsTiktok },
    { format: "infographie", reseau: "linkedin", parSemaine: c.infographiesLinkedin },
    { format: "infographie", reseau: "instagram", parSemaine: c.infographiesInstagram },
    { format: "infographie", reseau: "facebook", parSemaine: c.infographiesFacebook },
    { format: "infographie-animee", reseau: "linkedin", parSemaine: c.animeesLinkedin },
    { format: "infographie-animee", reseau: "instagram", parSemaine: c.animeesInstagram },
    { format: "infographie-animee", reseau: "facebook", parSemaine: c.animeesFacebook },
    { format: "infographie-animee", reseau: "tiktok", parSemaine: c.animeesTiktok },
  ];
  return toutes.filter((x) => x.parSemaine > 0);
}

/**
 * Bilan de la semaine qui contient `semaine` (jour de Paris), avec `maintenant` pour savoir quels jours sont passés.
 * Seules les publications qui comptent y entrent : ni idée, ni essai, ni carte « manquée ».
 */
export function bilanDesEntrees(entrees: readonly EntreeLue[], cibles: CiblesFormat, maintenant: string, semaine: string = maintenant): BilanSemaine {
  return bilanSemaine(entrees.filter(compte).map(entreeFormat), ciblesDepuisReglages(cibles), maintenant, semaine);
}

/** Modèle d'une rangée de la grille. Sans `formats` : « Publications », qui prend ce qu'aucune rangée visible du réseau ne prend. */
export interface ModeleRangee {
  /** Fin de l'identifiant stable `${réseau}-${suffixe}`. */
  suffixe: string;
  libelle: string;
  /** Formats éditoriaux que la rangée accepte. */
  formats?: readonly FormatEditorial[];
  /** Cibles réglées dont la somme est la cible de la rangée. */
  cles?: readonly CleCibleFormat[];
  /**
   * Cible réglée de chaque format quand la rangée en regroupe plusieurs (« Infographies » = infographie + infographie animée) :
   * le manque se calcule alors format par format, comme le bilan. Absent : un seul format, sa cible est la somme de `cles`.
   */
  clesParFormat?: Partial<Record<FormatEditorial, CleCibleFormat>>;
  /** Format affiché dans l'en-tête de la rangée (icône et libellé). */
  icone: FormatAffiche;
  /** Rangée toujours montrée, même sans cible ni contenu (celle qui porte le « + » du réseau). */
  principale?: boolean;
}

const PUBLICATIONS: ModeleRangee = { suffixe: "publications", libelle: "Publications", icone: "image", principale: true };

/**
 * Rangées de chaque réseau, dans l'ordre. Une rangée est montrée si elle est principale, si sa cible est au-dessus de 0, ou si la
 * semaine contient au moins une publication (quel que soit son état) de l'un de ses formats sur ce réseau.
 * Pinterest, YouTube et TikTok n'ont pas de rangée « Publications » : leur format propre porte le « + » et le reste va en « Autres publications ».
 */
export const RANGEES_PAR_RESEAU: Readonly<Record<string, readonly ModeleRangee[]>> = {
  linkedin: [
    PUBLICATIONS,
    { suffixe: "videos", libelle: "Vidéos", formats: ["video-longue"], cles: ["videosLinkedin"], icone: "video" },
    { suffixe: "carrousels", libelle: "Carrousels", formats: ["carrousel"], cles: ["carrouselsLinkedin"], icone: "carrousel" },
    { suffixe: "infographies", libelle: "Infographies", formats: ["infographie", "infographie-animee"], cles: ["infographiesLinkedin", "animeesLinkedin"], clesParFormat: { infographie: "infographiesLinkedin", "infographie-animee": "animeesLinkedin" }, icone: "infographie" },
    { suffixe: "articles", libelle: "Articles", formats: ["article"], icone: "article" },
  ],
  instagram: [
    PUBLICATIONS,
    { suffixe: "reels", libelle: "Reels", formats: ["reel"], cles: ["reelsInstagram"], icone: "reel" },
    { suffixe: "carrousels", libelle: "Carrousels", formats: ["carrousel"], cles: ["carrouselsInstagram"], icone: "carrousel" },
    { suffixe: "infographies", libelle: "Infographies", formats: ["infographie", "infographie-animee"], cles: ["infographiesInstagram", "animeesInstagram"], clesParFormat: { infographie: "infographiesInstagram", "infographie-animee": "animeesInstagram" }, icone: "infographie" },
  ],
  facebook: [
    PUBLICATIONS,
    { suffixe: "reels", libelle: "Reels", formats: ["reel"], cles: ["reelsFacebook"], icone: "reel" },
    { suffixe: "carrousels", libelle: "Carrousels", formats: ["carrousel"], cles: ["carrouselsFacebook"], icone: "carrousel" },
    { suffixe: "infographies", libelle: "Infographies", formats: ["infographie", "infographie-animee"], cles: ["infographiesFacebook", "animeesFacebook"], clesParFormat: { infographie: "infographiesFacebook", "infographie-animee": "animeesFacebook" }, icone: "infographie" },
    { suffixe: "articles", libelle: "Articles", formats: ["article"], icone: "article" },
  ],
  tiktok: [
    { suffixe: "videos", libelle: "Vidéos", formats: ["video-courte"], cles: ["videosTiktok"], icone: "video", principale: true },
    { suffixe: "carrousels", libelle: "Carrousels photo", formats: ["carrousel"], cles: ["carrouselsTiktok"], icone: "carrousel" },
    { suffixe: "infographies-animees", libelle: "Infographies animées", formats: ["infographie-animee"], cles: ["animeesTiktok"], icone: "infographie-animee" },
  ],
  youtube: [{ suffixe: "videos-longues", libelle: "Vidéos longues", formats: ["video-longue"], cles: ["videosLonguesYoutube"], icone: "video-longue", principale: true }],
  "youtube-shorts": [{ suffixe: "shorts", libelle: "Shorts", formats: ["video-courte"], cles: ["shortsYoutube"], icone: "short" }],
  pinterest: [
    { suffixe: "epingles", libelle: "Épingles", formats: ["epingle"], cles: ["epinglesPinterest"], icone: "epingle", principale: true },
    { suffixe: "infographies", libelle: "Infographies", formats: ["infographie"], cles: ["infographiesPinterest"], icone: "infographie" },
  ],
};

/**
 * Rangées de la grille pour les réseaux donnés (dans l'ordre donné) : une par format suivi, plus « Publications » pour ce qui reste.
 * Chaque rangée porte sa cible, ce qui est programmé cette semaine, ce qui manque et ses jours attendus (la grille en tire les cases
 * « Manque »). `entrees` : les cartes de la semaine, hors filtres, pour que les compteurs ne bougent pas quand on filtre.
 * Une carte n'est que dans UNE rangée : les rangées propres (visibles, avec formats) d'abord, « Publications » prend le reste.
 */
export function rangeesDeCadence(cibles: CiblesFormat, entrees: readonly EntreeLue[], reseaux: readonly IdReseau[]): RangeeGrille[] {
  const reelles = entrees.filter(compte);
  const rangees: RangeeGrille[] = [];
  for (const reseau of reseaux) {
    const modeles = RANGEES_PAR_RESEAU[reseau] ?? [];
    const formatsDuReseau = new Set(entrees.filter((e) => e.reseau === reseau).map((e) => formatDeEntree(e)));
    const cibleDe = (m: ModeleRangee): number => (m.cles ?? []).reduce((somme, cle) => somme + cibles[cle], 0);
    // Visibilité d'abord, sur toute la semaine et tous les états ; « Publications » prend ensuite ce qu'aucune rangée visible ne prend.
    const visibles = modeles.filter((m) => m.principale === true || cibleDe(m) > 0 || (m.formats ?? []).some((f) => formatsDuReseau.has(f)));
    const propres = visibles.filter((m) => m.formats !== undefined);
    for (const m of visibles) {
      const accepte = (e: EntreeCarte): boolean => {
        if (e.reseau !== reseau) return false;
        const f = formatDeEntree(e as EntreeLue);
        return m.formats !== undefined ? m.formats.includes(f) : !propres.some((p) => p.formats?.includes(f));
      };
      const cible = cibleDe(m);
      const acceptees = reelles.filter(accepte);
      const programme = acceptees.length;
      const base: RangeeGrille = { id: `${reseau}-${m.suffixe}`, reseau, libelle: m.libelle, format: m.icone, accepte };
      if (cible <= 0) {
        rangees.push(base);
        continue;
      }
      // Rangée multi-format : le manque est la somme des manques de chaque format (un format en trop ne comble pas l'autre).
      const ciblesParFormat = m.clesParFormat ? (Object.fromEntries(Object.entries(m.clesParFormat).map(([f, cle]) => [f, cibles[cle as CleCibleFormat]])) as Partial<Record<FormatEditorial, number>>) : undefined;
      const manqueParFormat = ciblesParFormat
        ? (Object.fromEntries(Object.entries(ciblesParFormat).map(([f, c]) => [f, Math.max(0, (c ?? 0) - acceptees.filter((e) => formatDeEntree(e as EntreeLue) === f).length)])) as Partial<Record<FormatEditorial, number>>)
        : undefined;
      const manque = manqueParFormat ? Object.values(manqueParFormat).reduce((somme, n) => somme + (n ?? 0), 0) : Math.max(0, cible - programme);
      rangees.push({ ...base, cible, programme, manque, joursAttendus: joursAttendus(cible), ...(ciblesParFormat ? { ciblesParFormat } : {}), ...(manqueParFormat ? { manqueParFormat } : {}) });
    }
  }
  return rangees;
}

/**
 * Pastilles « 1er commentaire » et « mot à commenter » par clé de carte. Une carte « sans objet » (story, TikTok, Pinterest, YouTube)
 * n'en reçoit pas, ni une carte dont le premier commentaire n'est pas connu (état non évalué : jamais « non », jamais de bruit).
 */
export function pastillesDesEntrees(entrees: readonly EntreeLue[]): Map<string, PastillesCommentaire> {
  const sortie = new Map<string, PastillesCommentaire>();
  for (const e of entrees) {
    const p = pastillesCommentaire({
      reseau: e.reseau,
      story: e.story === true || formatDeEntree(e) === "story",
      texteCommentaire: typeof e.premierCommentaire === "string" ? e.premierCommentaire.trim() !== "" : undefined,
      mot: e.mot,
    });
    // Pastille seulement si la donnée est évaluée : « à vérifier » partout serait du bruit sans information.
    if (p.commentaire.etat !== "sans-objet" && p.commentaire.etat !== "non-evalue") sortie.set(e.cle, p);
    else if (p.mot) sortie.set(e.cle, p);
  }
  return sortie;
}

/**
 * Publications comptées par case de rangée : clé « idRangée|jour ». Calculé sur TOUTE la semaine (sans filtres), avec le même
 * prédicat `compte` que l'en-tête de rangée, pour que le « Manque » d'une case ne dépende pas du filtre actif.
 */
export function compteursParCase(rangees: readonly RangeeGrille[], entrees: readonly EntreeLue[]): Map<string, number> {
  const sortie = new Map<string, number>();
  for (const e of entrees) {
    if (!compte(e)) continue;
    const r = rangees.find((x) => x.reseau === e.reseau && x.accepte(e));
    if (r) sortie.set(`${r.id}|${e.jour}`, (sortie.get(`${r.id}|${e.jour}`) ?? 0) + 1);
  }
  return sortie;
}

/**
 * Recopie la durée et le nombre de visuels du média sur la carte (`dureeSec`, `visuels`), pour que la pastille de format les montre.
 * Rien n'est inventé : sans durée ni au moins 2 pages, la carte reste telle quelle.
 */
export function entreeAvecFormat<T extends EntreeLue>(e: T): T {
  const duree = e.media?.dureeSec;
  const visuels = nombreVisuels(e);
  return (typeof duree === "number" && duree > 0) || visuels !== null ? { ...e, ...(typeof duree === "number" && duree > 0 ? { dureeSec: duree } : {}), ...(visuels !== null ? { visuels } : {}) } : e;
}

/** Format affiché d'une carte : celui du bilan (le réseau précise « Short », « Vidéo longue »), sinon le repli sur ses marques. */
export function formatAfficheDeEntree(e: EntreeLue): FormatAffiche {
  return formatAfficheDepuisEditorial(formatDeEntree(e), e.reseau, e.type) ?? formatAfficheSimple(e);
}

/** Format affiché par clé de carte, pour la grille. */
export function formatsDesEntrees(entrees: readonly EntreeLue[]): Map<string, FormatAffiche> {
  return new Map(entrees.map((e) => [e.cle, formatAfficheDeEntree(e)]));
}

/**
 * Pour l'Agenda du téléphone : format affiché et pastilles par clé de carte, en objets simples (sérialisables), calculés côté
 * serveur pour que le navigateur n'embarque pas les règles de format.
 */
export function annotationsAgenda(entrees: readonly EntreeLue[]): { formats: Record<string, FormatAffiche>; pastilles: Record<string, PastillesCommentaire> } {
  return { formats: Object.fromEntries(formatsDesEntrees(entrees)), pastilles: Object.fromEntries(pastillesDesEntrees(entrees)) };
}
