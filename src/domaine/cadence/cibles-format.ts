/**
 * Cibles de publication par SEMAINE, par type de contenu et par réseau (réglables). Fonctions PURES, sans exception :
 * une valeur absente ou illisible retombe sur la valeur de départ. Ce sont des objectifs, jamais des blocages.
 */

export const CLES_CIBLES_FORMAT = [
  "epinglesPinterest",
  "storiesInstagram",
  "storiesFacebook",
  "reelsInstagram",
  "reelsFacebook",
  "videosLonguesYoutube",
  "carrousels",
  "infographies",
  "infographiesAnimees",
  "videosLinkedin",
  "videosTiktok",
  "shortsYoutube",
  "videosCourtes",
] as const;

export type CleCibleFormat = (typeof CLES_CIBLES_FORMAT)[number];
export type CiblesFormat = Record<CleCibleFormat, number>;

export const CIBLE_MAX = 99;

/** Valeurs de départ (décidées par Will « selon tes recommandations »). « videosCourtes » (ancienne cible « tous réseaux ») reste lue pour les anciennes données mais n'est plus ni comptée ni affichée : LinkedIn, TikTok et Shorts ont chacun leur cible. */
export const CIBLES_FORMAT_DEFAUT: Readonly<CiblesFormat> = Object.freeze({
  epinglesPinterest: 28,
  storiesInstagram: 7,
  storiesFacebook: 7,
  reelsInstagram: 5,
  reelsFacebook: 3,
  videosLonguesYoutube: 1,
  carrousels: 3,
  infographies: 2,
  infographiesAnimees: 1,
  videosLinkedin: 2,
  videosTiktok: 5,
  shortsYoutube: 0,
  videosCourtes: 0,
});

export const ETIQUETTES_CIBLES_FORMAT: Readonly<Record<CleCibleFormat, string>> = Object.freeze({
  epinglesPinterest: "Épingles Pinterest",
  storiesInstagram: "Stories Instagram",
  storiesFacebook: "Stories Facebook",
  reelsInstagram: "Réels Instagram",
  reelsFacebook: "Réels Facebook",
  videosLonguesYoutube: "Vidéos longues YouTube",
  carrousels: "Carrousels",
  infographies: "Infographies",
  infographiesAnimees: "Infographies animées",
  videosLinkedin: "Vidéos LinkedIn",
  videosTiktok: "Vidéos TikTok",
  shortsYoutube: "Shorts YouTube",
  videosCourtes: "Vidéos courtes (ancienne cible, plus comptée)",
});

/** Ramène un nombre quelconque à un entier de 0 à 99 (illisible : 0). */
export function borneCible(n: number): number {
  return Number.isFinite(n) ? Math.min(CIBLE_MAX, Math.max(0, Math.trunc(n))) : 0;
}

/** Entier de 0 à 99, ou `null` si illisible. Accepte un nombre ou une chaîne d'entier (« 5 »). */
function entierValide(v: unknown): number | null {
  let n: number;
  if (typeof v === "number") n = v;
  else if (typeof v === "string" && /^\s*\d{1,3}\s*$/.test(v)) n = Number(v);
  else return null;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > CIBLE_MAX) return null;
  return n;
}

/** Lit des cibles depuis une valeur brute quelconque (JSON, objet, texte) ; ne lève jamais. */
export function lireCibles(brut: unknown): CiblesFormat {
  let source: unknown = brut;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      source = null;
    }
  }
  const objet = source !== null && typeof source === "object" && !Array.isArray(source) ? (source as Record<string, unknown>) : {};
  const sortie = { ...CIBLES_FORMAT_DEFAUT } as CiblesFormat;
  for (const cle of CLES_CIBLES_FORMAT) {
    const v = Object.prototype.hasOwnProperty.call(objet, cle) ? entierValide(objet[cle]) : null;
    if (v !== null) sortie[cle] = v;
  }
  return sortie;
}

/** Forme à enregistrer : objet normalisé (valeurs bornées, clés inconnues écartées). */
export function ecrireCibles(cibles: Partial<Record<CleCibleFormat, unknown>>): CiblesFormat {
  return lireCibles(cibles);
}
