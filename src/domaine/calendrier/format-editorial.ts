/**
 * Calendrier par type de contenu (domaine PUR) : le format éditorial d'une entrée, les réseaux où il est permis,
 * les jours attendus dans la semaine et le bilan « cible / programmé / manque ».
 * Aucune horloge système (le jour d'aujourd'hui est fourni), aucun réseau, aucun React. Le seul import est un type
 * (effacé à la compilation) : ce fichier reste dans le graphe client.
 * Jamais de repli silencieux : une entrée qu'on ne sait pas classer est « inconnu », et le bilan la compte à part.
 */
import type { IdReseau } from "@/domaine/types";

export type FormatEditorial = "post" | "epingle" | "carrousel" | "infographie" | "infographie-animee" | "story" | "reel" | "video-courte" | "video-longue" | "article" | "inconnu";

export const FORMATS_EDITORIAUX: readonly FormatEditorial[] = ["post", "epingle", "carrousel", "infographie", "infographie-animee", "story", "reel", "video-courte", "video-longue", "article", "inconnu"];

/** Libellés lisibles en français. */
export const LIBELLES_FORMAT: Readonly<Record<FormatEditorial, string>> = {
  post: "Publication image",
  epingle: "Épingle",
  carrousel: "Carrousel",
  infographie: "Infographie",
  "infographie-animee": "Infographie animée",
  story: "Story",
  reel: "Reel",
  "video-courte": "Vidéo courte",
  "video-longue": "Vidéo longue",
  article: "Article",
  inconnu: "Format inconnu",
};

/** Matrice format × réseaux où le format est permis. « inconnu » n'est permis nulle part. */
export const RESEAUX_PAR_FORMAT: Readonly<Record<FormatEditorial, readonly IdReseau[]>> = {
  post: ["linkedin", "instagram", "facebook"],
  epingle: ["pinterest"],
  carrousel: ["instagram", "linkedin", "facebook", "tiktok"],
  infographie: ["linkedin", "instagram", "facebook", "pinterest"],
  "infographie-animee": ["linkedin", "instagram", "facebook", "tiktok"],
  story: ["instagram", "facebook"],
  reel: ["instagram", "facebook", "tiktok", "youtube-shorts"],
  "video-courte": ["tiktok", "youtube-shorts", "instagram", "facebook", "linkedin"],
  "video-longue": ["youtube", "linkedin", "facebook"],
  article: ["linkedin", "facebook"],
  inconnu: [],
};

/**
 * Pseudo-réseau d'une cible qui vaut pour l'ensemble des réseaux où le format est permis (ex. « 3 carrousels par semaine »,
 * peu importe le réseau). Utilisé seulement dans une `CibleFormat`, jamais sur une entrée.
 */
export const TOUS_RESEAUX = "tous";

/** Vrai si le format est permis sur ce réseau (réseau inconnu : faux). « tous » : permis s'il l'est quelque part. */
export function formatAutorise(format: FormatEditorial, reseau: string): boolean {
  if (reseau === TOUS_RESEAUX) return (RESEAUX_PAR_FORMAT[format] ?? []).length > 0;
  return (RESEAUX_PAR_FORMAT[format] ?? []).includes(reseau as IdReseau);
}

/** Ce que la fonction lit d'une entrée du calendrier (sous-ensemble de la carte, sans dépendance à l'écran). */
export interface EntreeFormat {
  /** Jour de Paris, AAAA-MM-JJ. */
  jour: string;
  reseau: string;
  /** Type de contenu de la carte. */
  type: "video" | "image" | "carrousel" | "infographie";
  /** Marque « story ». */
  story?: boolean;
  /** Infographie animée (visuel de famille infographie rendu en mouvement). */
  animee?: boolean;
  /** Article (publication qui présente un article du site) : format « article ». */
  article?: boolean;
  /** « 9:16 », « 4:5 »… */
  ratio?: string | null;
  dureeSec?: number | null;
  /** État affiché de la carte ; « manquee » : carte d'état, aucune publication réelle. */
  etat?: string;
}

const dureeConnue = (d?: number | null): d is number => typeof d === "number" && Number.isFinite(d) && d > 0;

/**
 * Format éditorial d'une entrée. Ordre : story ; article ; animée (marque `animee`, quel que soit le type) = infographie animée, avant les tests image/vidéo et le reel, mais seulement sur un réseau où ce format est permis (sinon, sur Pinterest, YouTube, YouTube Shorts, elle suit les tests habituels : épingle, vidéo longue, vidéo courte) ; image sur Pinterest = épingle ; infographie ou carrousel ;
 * vidéo sur TikTok ou YouTube Shorts = vidéo courte ; vidéo 9:16 avec durée connue = reel ; autre vidéo = vidéo longue ;
 * image sur LinkedIn, Instagram, Facebook = post ; sinon « inconnu ».
 */
export function formatDe(e: EntreeFormat): FormatEditorial {
  if (e.story === true) return "story";
  if (e.article === true) return "article";
  if (e.animee === true && formatAutorise("infographie-animee", e.reseau)) return "infographie-animee";
  if (e.reseau === "pinterest" && e.type === "image") return "epingle";
  if (e.type === "infographie") return "infographie";
  if (e.type === "carrousel") return "carrousel";
  if (e.type === "video") {
    // TikTok et YouTube Shorts : toute vidéo y est une vidéo courte (avant le test du reel).
    if (e.reseau === "tiktok" || e.reseau === "youtube-shorts") return "video-courte";
    // LinkedIn : toute vidéo y est une « vidéo » (une seule rangée, comptée une seule fois) ; le reel n'y est pas permis.
    if (e.reseau === "linkedin") return "video-longue";
    return e.ratio === "9:16" && dureeConnue(e.dureeSec) ? "reel" : "video-longue";
  }
  // Image seule sur LinkedIn, Instagram, Facebook : un « post », format sans cible.
  if (e.type === "image" && (e.reseau === "linkedin" || e.reseau === "instagram" || e.reseau === "facebook")) return "post";
  return "inconnu";
}

/**
 * Jours attendus (1 = lundi … 7 = dimanche), répartis régulièrement. 0, négatif ou illisible : aucune cible, liste vide.
 * Plus de 7 : plafonné à 7 (un seul créneau par jour). `joursAutorises` restreint le choix (valeurs 1 à 7, doublons ignorés).
 */
export function joursAttendus(parSemaine: number, joursAutorises?: readonly number[]): number[] {
  if (!Number.isFinite(parSemaine)) return [];
  const n = Math.min(7, Math.floor(parSemaine));
  if (n <= 0) return [];
  const permis = joursAutorises === undefined ? [1, 2, 3, 4, 5, 6, 7] : [...new Set(joursAutorises.filter((j) => Number.isInteger(j) && j >= 1 && j <= 7))].sort((a, b) => a - b);
  if (permis.length === 0) return [];
  if (n >= permis.length) return permis;
  return Array.from({ length: n }, (_, k) => permis[Math.floor((k * permis.length) / n)]);
}

/** Une cible hebdomadaire : tant de publications d'un format sur un réseau. */
export interface CibleFormat {
  format: FormatEditorial;
  reseau: string;
  parSemaine: number;
  joursAutorises?: readonly number[];
}

export interface LigneBilanFormat {
  format: FormatEditorial;
  reseau: string;
  cible: number;
  /** Entrées réelles de la semaine ; une carte « manquee » n'en fait jamais partie. */
  programme: number;
  /** Ce qui reste à produire pour atteindre la cible (jamais négatif). */
  manque: number;
  /** Faux : ce format n'est pas permis sur ce réseau ; la ligne est rendue telle quelle, sans manque. */
  autorise: boolean;
  /** Jours (AAAA-MM-JJ) attendus et déjà passés, sans publication réelle (vides ou ne portant qu'une carte « manquee »). */
  joursManques: string[];
}

export interface BilanSemaine {
  lignes: LigneBilanFormat[];
  /** Entrées de la semaine dont le format n'est pas reconnu (ni suivi ni « post ») : comptées ici seulement, absentes de toutes les lignes. */
  inconnus: number;
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MS_JOUR = 86_400_000;
const enMs = (jour: string): number => new Date(`${jour}T12:00:00Z`).getTime();
const enJour = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

function jourValide(jour: string): boolean {
  return JOUR.test(jour) && !Number.isNaN(enMs(jour)) && enJour(enMs(jour)) === jour;
}

/**
 * Bilan de la semaine (lundi à dimanche) qui contient `semaine` (par défaut `maintenant`), jours de Paris, AAAA-MM-JJ.
 * Une ligne par cible. « programme » ne compte que les entrées réelles : une carte d'état « manquee » compte comme manque.
 * Un jour attendu est « passé » s'il est strictement avant `maintenant`.
 * Lève une RangeError si `maintenant` n'est pas un jour valide (pas de repli silencieux).
 */
export function bilanSemaine(entrees: readonly EntreeFormat[], cibles: readonly CibleFormat[], maintenant: string, semaine: string = maintenant): BilanSemaine {
  if (!jourValide(maintenant)) throw new RangeError(`Jour illisible : « ${maintenant} » (attendu AAAA-MM-JJ).`);
  if (!jourValide(semaine)) throw new RangeError(`Jour illisible : « ${semaine} » (attendu AAAA-MM-JJ).`);
  const rang = (new Date(enMs(semaine)).getUTCDay() + 6) % 7; // 0 = lundi
  const lundi = enMs(semaine) - rang * MS_JOUR;
  const jours = Array.from({ length: 7 }, (_, i) => enJour(lundi + i * MS_JOUR));
  const classees = entrees
    .filter((e) => jours.includes(e.jour))
    .map((e) => ({ e, f: formatDe(e), reelle: e.etat !== "manquee" }));
  const inconnus = classees.filter((c) => c.f === "inconnu").length;

  const lignes = cibles.map((c): LigneBilanFormat => {
    const cible = Number.isFinite(c.parSemaine) ? Math.max(0, Math.floor(c.parSemaine)) : 0;
    const autorise = formatAutorise(c.format, c.reseau);
    const reelles = classees.filter((x) => x.reelle && x.f === c.format && (c.reseau === TOUS_RESEAUX ? formatAutorise(x.f, x.e.reseau) : x.e.reseau === c.reseau));
    const programme = reelles.length;
    if (!autorise) return { format: c.format, reseau: c.reseau, cible, programme, manque: 0, autorise, joursManques: [] };
    const joursManques = joursAttendus(cible, c.joursAutorises)
      .map((j) => jours[j - 1])
      .filter((j) => j < maintenant && !reelles.some((x) => x.e.jour === j));
    return { format: c.format, reseau: c.reseau, cible, programme, manque: Math.max(0, cible - programme), autorise, joursManques };
  });
  return { lignes, inconnus };
}
