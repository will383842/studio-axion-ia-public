/**
 * Câblage du calendrier : de la semaine et des cibles par format, tire les rangées de la grille, le bilan par format et les
 * pastilles de premier commentaire. Fonctions PURES : aucun accès base ni réseau, aucune horloge (les jours sont fournis).
 *
 * POINTS D'EXTENSION (rien n'est inventé ici) :
 *  - infographie animée : comptée (T8). La marque `animee` de la publication remonte sur l'entrée ; elle ne classe en « infographie animée » que sur les réseaux où le format est permis (Pinterest, YouTube, YouTube Shorts : format habituel) ; sa cible (`infographiesAnimees`)
 *    est une ligne du bilan, tous réseaux, comme les carrousels et les infographies (pas de rangée propre : comme eux).
 *  - mot à commenter : `pastillesDesEntrees` ne reçoit pas encore le mot ni son guide (voir la fin de `domaine/calendrier/pastilles.ts`
 *    pour l'origine des données) ; tant que `mot` est absent, aucune pastille de mot n'est montrée.
 *  - article : aucune source ne marque encore une publication « article » ; la rangée existe et reste vide.
 */
import type { CiblesFormat } from "@/domaine/cadence/cibles-format";
import { bilanSemaine, formatDe, joursAttendus, LIBELLES_FORMAT, TOUS_RESEAUX, type BilanSemaine, type CibleFormat, type EntreeFormat, type FormatEditorial } from "@/domaine/calendrier/format-editorial";
import { pastillesCommentaire, type PastillesCommentaire } from "@/domaine/calendrier/pastilles";
import type { IdReseau } from "@/domaine/types";
import type { EntreeCarte } from "./CarteEntreeCalendrier";
import type { RangeeGrille } from "./GrilleSemaine";

/** Cibles suivies ailleurs (section « Stories », réglages de cadence) : réglables ici mais jamais comptées ici. */
export const CIBLES_SUIVIES_AILLEURS: readonly (keyof CiblesFormat)[] = ["storiesInstagram", "storiesFacebook"];

/** Ce que la fonction lit d'une entrée : une carte, avec sa durée et son rapport d'image si le média les donne. */
export type EntreeLue = EntreeCarte & { texte?: string; premierCommentaire?: string; media?: { ratio?: string; dureeSec?: number } };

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
 * Cibles de la semaine comptées au bilan : une par réglage, sauf les cibles à 0, et les stories.
 * Stories : un seul objectif, celui de la section « Stories » (réglages de cadence) ; ni bilan ni rangée ici, pour ne pas avoir deux chiffres.
 * Vidéos : une ligne par réseau (Reel Instagram, Reel Facebook, Vidéo LinkedIn, Vidéo TikTok, Vidéo longue YouTube, Short YouTube) ; l'ancienne cible « vidéos courtes tous réseaux » n'est plus comptée (double compte). Carrousels et infographies valent pour tous les réseaux où le format est permis (`TOUS_RESEAUX`).
 */
export function ciblesDepuisReglages(c: CiblesFormat): CibleFormat[] {
  const toutes: CibleFormat[] = [
    { format: "epingle", reseau: "pinterest", parSemaine: c.epinglesPinterest },
    { format: "reel", reseau: "instagram", parSemaine: c.reelsInstagram },
    { format: "reel", reseau: "facebook", parSemaine: c.reelsFacebook },
    { format: "video-longue", reseau: "youtube", parSemaine: c.videosLonguesYoutube },
    { format: "carrousel", reseau: TOUS_RESEAUX, parSemaine: c.carrousels },
    { format: "infographie", reseau: TOUS_RESEAUX, parSemaine: c.infographies },
    { format: "infographie-animee", reseau: TOUS_RESEAUX, parSemaine: c.infographiesAnimees },
    { format: "video-longue", reseau: "linkedin", parSemaine: c.videosLinkedin },
    { format: "video-courte", reseau: "tiktok", parSemaine: c.videosTiktok },
    { format: "video-courte", reseau: "youtube-shorts", parSemaine: c.shortsYoutube },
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

interface ModeleRangee {
  id: string;
  reseau: IdReseau;
  libelle: string;
  /** Format que la rangée accepte ; absent : tout ce que les autres rangées du réseau n'ont pas pris. */
  format?: FormatEditorial;
  cible?: number;
}

/**
 * Rangées d'un réseau, dans l'ordre : « Publications » d'abord (celle qui porte le « + » du réseau), puis ses formats.
 * Pinterest, YouTube et TikTok n'ont pas de rangée « Publications » : leur format propre porte le « + » et le reste va en « Autres publications ».
 */
function modeleRangees(reseau: IdReseau, c: CiblesFormat): ModeleRangee[] {
  const formats: ModeleRangee[] = [];
  if (reseau === "pinterest") formats.push({ id: "pinterest-epingles", reseau, libelle: LIBELLES_FORMAT.epingle + "s", format: "epingle", cible: c.epinglesPinterest });
  if (reseau === "instagram") {
    formats.push({ id: "instagram-reels", reseau, libelle: "Reels", format: "reel", cible: c.reelsInstagram });
  }
  if (reseau === "facebook") {
    formats.push({ id: "facebook-reels", reseau, libelle: "Reels", format: "reel", cible: c.reelsFacebook });
  }
  if (reseau === "linkedin") formats.push({ id: "linkedin-videos", reseau, libelle: "Vidéos", format: "video-longue", cible: c.videosLinkedin });
  // TikTok : tout est vidéo, la rangée principale est « Vidéos » (avec sa cible), sans rangée « Publications ».
  if (reseau === "tiktok") formats.push({ id: "tiktok-videos", reseau, libelle: "Vidéos", format: "video-courte", cible: c.videosTiktok });
  if (reseau === "youtube-shorts" && c.shortsYoutube > 0) formats.push({ id: "youtube-shorts-shorts", reseau, libelle: "Shorts", format: "video-courte", cible: c.shortsYoutube });
  if (reseau === "youtube") formats.push({ id: "youtube-videos-longues", reseau, libelle: "Vidéos longues", format: "video-longue", cible: c.videosLonguesYoutube });
  if (reseau === "linkedin" || reseau === "facebook") formats.push({ id: `${reseau}-articles`, reseau, libelle: "Articles", format: "article" });
  const sansPublications = reseau === "pinterest" || reseau === "youtube" || reseau === "tiktok";
  return sansPublications ? formats : [{ id: `${reseau}-publications`, reseau, libelle: "Publications" }, ...formats];
}

/**
 * Rangées de la grille pour les réseaux donnés (dans l'ordre donné) : une par format suivi, plus « Publications » pour ce qui reste.
 * Chaque rangée porte sa cible, ce qui est programmé cette semaine, ce qui manque et ses jours attendus (la grille en tire les cases
 * « Manque »). `entrees` : les cartes de la semaine, hors filtres, pour que les compteurs ne bougent pas quand on filtre.
 */
export function rangeesDeCadence(cibles: CiblesFormat, entrees: readonly EntreeLue[], reseaux: readonly IdReseau[]): RangeeGrille[] {
  const reelles = entrees.filter(compte);
  const rangees: RangeeGrille[] = [];
  for (const reseau of reseaux) {
    const modeles = modeleRangees(reseau, cibles);
    const propres = modeles.filter((m) => m.format !== undefined);
    for (const m of modeles) {
      const accepte = (e: EntreeCarte): boolean => {
        if (e.reseau !== reseau) return false;
        const f = formatDeEntree(e as EntreeLue);
        return m.format !== undefined ? f === m.format : !propres.some((p) => p.format === f);
      };
      const programme = reelles.filter(accepte).length;
      const base: RangeeGrille = { id: m.id, reseau, libelle: m.libelle, accepte };
      rangees.push(
        m.cible !== undefined && m.cible > 0
          ? { ...base, cible: m.cible, programme, manque: Math.max(0, m.cible - programme), joursAttendus: joursAttendus(m.cible) }
          : base,
      );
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
 * Pour l'Agenda du téléphone : libellé du format et pastilles par clé de carte, en objets simples (sérialisables), calculés côté
 * serveur pour que le navigateur n'embarque pas les règles de format. Le format « inconnu » n'a pas de libellé (rien d'inventé).
 */
export function annotationsAgenda(entrees: readonly EntreeLue[]): { formats: Record<string, string>; pastilles: Record<string, PastillesCommentaire> } {
  const formats: Record<string, string> = {};
  for (const e of entrees) {
    const f = formatDeEntree(e);
    if (f !== "inconnu") formats[e.cle] = LIBELLES_FORMAT[f];
  }
  return { formats, pastilles: Object.fromEntries(pastillesDesEntrees(entrees)) };
}
