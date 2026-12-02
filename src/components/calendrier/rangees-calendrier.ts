/**
 * Câblage du calendrier : de la semaine et des cibles par format, tire les rangées de la grille, le bilan par format et les
 * pastilles de premier commentaire. Fonctions PURES : aucun accès base ni réseau, aucune horloge (les jours sont fournis).
 *
 * POINTS D'EXTENSION (rien n'est inventé ici) :
 *  - infographie animée : en attente de #2005. Sa cible (`infographiesAnimees`) est lue et réglable mais n'entre ni dans le
 *    bilan ni dans les rangées (`CIBLES_EN_ATTENTE`). Quand #2005 posera `animee` sur les entrées, ajouter la cible à
 *    `ciblesDepuisReglages` et une rangée dans `modeleRangees`.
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

/** Cibles réglables qui attendent une autre brique : lues, jamais comptées. */
export const CIBLES_EN_ATTENTE: readonly (keyof CiblesFormat)[] = ["infographiesAnimees"];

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

/** Les publications qui comptent : ni idée, ni essai, ni carte d'état « manquée ». */
const compte = (e: Pick<EntreeCarte, "etat">): boolean => e.etat !== "idee" && e.etat !== "essai" && e.etat !== "manquee";

/** Une carte vue comme une `EntreeFormat`. Un reel (marque de la carte) est une vidéo 9:16 de durée connue. */
export function entreeFormat(e: EntreeLue): EntreeFormat {
  return {
    jour: e.jour,
    reseau: e.reseau,
    type: e.type === "image" || e.type === "video" || e.type === "carrousel" || e.type === "infographie" ? e.type : "image",
    story: e.story,
    animee: e.animee,
    article: e.article,
    ratio: e.reel ? "9:16" : (e.media?.ratio ?? null),
    dureeSec: e.reel ? (e.media?.dureeSec ?? 1) : (e.media?.dureeSec ?? null),
    etat: e.etat,
  };
}

/** Format éditorial d'une carte. */
export const formatDeEntree = (e: EntreeLue): FormatEditorial => formatDe(entreeFormat(e));

/**
 * Cibles de la semaine comptées au bilan : une par réglage, sauf les cibles à 0 et celles en attente (`CIBLES_EN_ATTENTE`).
 * Carrousels, infographies et vidéos courtes valent pour tous les réseaux où le format est permis (`TOUS_RESEAUX`).
 */
export function ciblesDepuisReglages(c: CiblesFormat): CibleFormat[] {
  const toutes: CibleFormat[] = [
    { format: "epingle", reseau: "pinterest", parSemaine: c.epinglesPinterest },
    { format: "story", reseau: "instagram", parSemaine: c.storiesInstagram },
    { format: "story", reseau: "facebook", parSemaine: c.storiesFacebook },
    { format: "reel", reseau: "instagram", parSemaine: c.reelsInstagram },
    { format: "reel", reseau: "facebook", parSemaine: c.reelsFacebook },
    { format: "video-longue", reseau: "youtube", parSemaine: c.videosLonguesYoutube },
    { format: "carrousel", reseau: TOUS_RESEAUX, parSemaine: c.carrousels },
    { format: "infographie", reseau: TOUS_RESEAUX, parSemaine: c.infographies },
    { format: "video-courte", reseau: TOUS_RESEAUX, parSemaine: c.videosCourtes },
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
 * Pinterest et YouTube n'ont pas de rangée « Publications » : leur format propre porte le « + » et le reste va en « Autres publications ».
 */
function modeleRangees(reseau: IdReseau, c: CiblesFormat): ModeleRangee[] {
  const formats: ModeleRangee[] = [];
  if (reseau === "pinterest") formats.push({ id: "pinterest-epingles", reseau, libelle: LIBELLES_FORMAT.epingle + "s", format: "epingle", cible: c.epinglesPinterest });
  if (reseau === "instagram") {
    formats.push({ id: "instagram-stories", reseau, libelle: "Stories", format: "story", cible: c.storiesInstagram });
    formats.push({ id: "instagram-reels", reseau, libelle: "Reels", format: "reel", cible: c.reelsInstagram });
  }
  if (reseau === "facebook") {
    formats.push({ id: "facebook-stories", reseau, libelle: "Stories", format: "story", cible: c.storiesFacebook });
    formats.push({ id: "facebook-reels", reseau, libelle: "Reels", format: "reel", cible: c.reelsFacebook });
  }
  if (reseau === "youtube") formats.push({ id: "youtube-videos-longues", reseau, libelle: "Vidéos longues", format: "video-longue", cible: c.videosLonguesYoutube });
  if (reseau === "linkedin" || reseau === "facebook") formats.push({ id: `${reseau}-articles`, reseau, libelle: "Articles", format: "article" });
  const sansPublications = reseau === "pinterest" || reseau === "youtube";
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
 * n'en reçoit pas : pas de bruit. Le premier commentaire n'est pas connu de toutes les cartes : absent, la pastille dit « à vérifier »
 * (état non évalué), jamais « non ».
 */
export function pastillesDesEntrees(entrees: readonly EntreeLue[]): Map<string, PastillesCommentaire> {
  const sortie = new Map<string, PastillesCommentaire>();
  for (const e of entrees) {
    const p = pastillesCommentaire({
      reseau: e.reseau,
      story: e.story === true || formatDeEntree(e) === "story",
      texteCommentaire: typeof e.premierCommentaire === "string" ? e.premierCommentaire.trim() !== "" : undefined,
    });
    if (p.commentaire.etat !== "sans-objet" || p.mot) sortie.set(e.cle, p);
  }
  return sortie;
}
