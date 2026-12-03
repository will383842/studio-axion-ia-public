import type { IdReseau } from "@/domaine/types";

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
  "carrouselsLinkedin",
  "carrouselsInstagram",
  "carrouselsFacebook",
  "carrouselsTiktok",
  "infographiesLinkedin",
  "infographiesInstagram",
  "infographiesFacebook",
  "infographiesPinterest",
  "animeesLinkedin",
  "animeesInstagram",
  "animeesFacebook",
  "animeesTiktok",
  "videosLinkedin",
  "videosTiktok",
  "shortsYoutube",
  "videosCourtes",
] as const;

export type CleCibleFormat = (typeof CLES_CIBLES_FORMAT)[number];
export type CiblesFormat = Record<CleCibleFormat, number>;

export const CIBLE_MAX = 99;

/**
 * Valeurs de départ (décidées par Will « selon tes recommandations »). Les anciennes cibles « tous réseaux » (`videosCourtes`,
 * `carrousels`, `infographies`, `infographiesAnimees`) ne sont plus ni comptées ni affichées : chaque réseau a sa propre cible.
 * Elles ne servent qu'à lire d'anciennes données (voir `lireCibles`) : à 0 dans les cibles lues ; à l'enregistrement (`ecrireCibles`) elles reçoivent la somme des cibles par réseau de leur famille (retour à la version précédente).
 */
export const CIBLES_FORMAT_DEFAUT: Readonly<CiblesFormat> = Object.freeze({
  epinglesPinterest: 28,
  storiesInstagram: 7,
  storiesFacebook: 7,
  reelsInstagram: 5,
  reelsFacebook: 3,
  videosLonguesYoutube: 1,
  carrousels: 0,
  infographies: 0,
  infographiesAnimees: 0,
  carrouselsLinkedin: 1,
  carrouselsInstagram: 1,
  carrouselsFacebook: 0,
  carrouselsTiktok: 1,
  infographiesLinkedin: 1,
  infographiesInstagram: 0,
  infographiesFacebook: 0,
  infographiesPinterest: 1,
  animeesLinkedin: 1,
  animeesInstagram: 0,
  animeesFacebook: 0,
  animeesTiktok: 0,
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
  carrousels: "Carrousels (ancienne cible, plus comptée)",
  infographies: "Infographies (ancienne cible, plus comptée)",
  infographiesAnimees: "Infographies animées (ancienne cible, plus comptée)",
  carrouselsLinkedin: "Carrousels LinkedIn",
  carrouselsInstagram: "Carrousels Instagram",
  carrouselsFacebook: "Carrousels Facebook",
  carrouselsTiktok: "Carrousels photo TikTok",
  infographiesLinkedin: "Infographies LinkedIn",
  infographiesInstagram: "Infographies Instagram",
  infographiesFacebook: "Infographies Facebook",
  infographiesPinterest: "Infographies Pinterest",
  animeesLinkedin: "Infographies animées LinkedIn",
  animeesInstagram: "Infographies animées Instagram",
  animeesFacebook: "Infographies animées Facebook",
  animeesTiktok: "Infographies animées TikTok",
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

/** Anciennes cibles « tous réseaux » → répartition en tourniquet entre les réseaux (l'ordre des clés est l'ordre de répartition). */
const FAMILLES_ANCIENNES: readonly { globale: CleCibleFormat; reseaux: readonly CleCibleFormat[] }[] = [
  { globale: "carrousels", reseaux: ["carrouselsInstagram", "carrouselsLinkedin", "carrouselsTiktok", "carrouselsFacebook"] },
  { globale: "infographies", reseaux: ["infographiesLinkedin", "infographiesPinterest", "infographiesInstagram", "infographiesFacebook"] },
  { globale: "infographiesAnimees", reseaux: ["animeesLinkedin", "animeesInstagram", "animeesTiktok", "animeesFacebook"] },
];

const CLES_ANCIENNES_A_ZERO: readonly CleCibleFormat[] = ["carrousels", "infographies", "infographiesAnimees"];

/**
 * Lit des cibles depuis une valeur brute quelconque (JSON, objet, texte) ; ne lève jamais.
 * Ancienne forme : si aucune cible par réseau d'une famille n'est présente et que la cible « tous réseaux » l'est, son nombre est
 * réparti en tourniquet entre les réseaux (ex. 3 carrousels : Instagram, LinkedIn, TikTok). Les trois anciennes cibles restent à 0 en sortie.
 */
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
  const lue = (cle: CleCibleFormat): number | null => (Object.prototype.hasOwnProperty.call(objet, cle) ? entierValide(objet[cle]) : null);
  const sortie = { ...CIBLES_FORMAT_DEFAUT } as CiblesFormat;
  for (const cle of CLES_CIBLES_FORMAT) {
    const v = lue(cle);
    if (v !== null) sortie[cle] = v;
  }
  for (const { globale, reseaux } of FAMILLES_ANCIENNES) {
    const n = lue(globale);
    if (n !== null && reseaux.every((cle) => lue(cle) === null)) {
      reseaux.forEach((cle, i) => {
        sortie[cle] = Math.floor(n / reseaux.length) + (i < n % reseaux.length ? 1 : 0);
      });
    }
  }
  for (const cle of CLES_ANCIENNES_A_ZERO) sortie[cle] = 0;
  return sortie;
}

/**
 * Forme à enregistrer : objet normalisé (valeurs bornées, clés inconnues écartées). Chaque ancienne cible « tous réseaux » reçoit la SOMME
 * des cibles par réseau de sa famille (bornée à 99), pour qu'un retour à la version précédente retrouve un total au lieu de 0.
 * `lireCibles` les ignore dès qu'une cible par réseau existe (toujours le cas ici) : rien n'est réparti deux fois. `videosCourtes` reste à 0.
 */
export function ecrireCibles(cibles: Partial<Record<CleCibleFormat, unknown>>): CiblesFormat {
  const sortie: CiblesFormat = { ...lireCibles(cibles), videosCourtes: 0 };
  for (const { globale, reseaux } of FAMILLES_ANCIENNES) sortie[globale] = borneCible(reseaux.reduce((somme, cle) => somme + sortie[cle], 0));
  return sortie;
}

/** Un champ de réglage : sa clé et son libellé dans le groupe de son réseau. */
export interface ChampCible {
  cle: CleCibleFormat;
  libelle: string;
}

/** Les cibles montrées, par réseau (ordre du calendrier). Les stories se règlent ailleurs ; les anciennes cibles « tous réseaux » ne sont pas montrées. */
export const GROUPES_CIBLES: readonly { reseau: IdReseau; champs: readonly ChampCible[] }[] = [
  {
    reseau: "linkedin",
    champs: [
      { cle: "videosLinkedin", libelle: "Vidéos" },
      { cle: "carrouselsLinkedin", libelle: "Carrousels" },
      { cle: "infographiesLinkedin", libelle: "Infographies" },
      { cle: "animeesLinkedin", libelle: "Infographies animées" },
    ],
  },
  {
    reseau: "instagram",
    champs: [
      { cle: "reelsInstagram", libelle: "Reels" },
      { cle: "carrouselsInstagram", libelle: "Carrousels" },
      { cle: "infographiesInstagram", libelle: "Infographies" },
      { cle: "animeesInstagram", libelle: "Infographies animées" },
    ],
  },
  {
    reseau: "facebook",
    champs: [
      { cle: "reelsFacebook", libelle: "Reels" },
      { cle: "carrouselsFacebook", libelle: "Carrousels" },
      { cle: "infographiesFacebook", libelle: "Infographies" },
      { cle: "animeesFacebook", libelle: "Infographies animées" },
    ],
  },
  {
    reseau: "tiktok",
    champs: [
      { cle: "videosTiktok", libelle: "Vidéos" },
      { cle: "carrouselsTiktok", libelle: "Carrousels photo" },
      { cle: "animeesTiktok", libelle: "Infographies animées" },
    ],
  },
  { reseau: "youtube", champs: [{ cle: "videosLonguesYoutube", libelle: "Vidéos longues" }] },
  { reseau: "youtube-shorts", champs: [{ cle: "shortsYoutube", libelle: "Shorts" }] },
  {
    reseau: "pinterest",
    champs: [
      { cle: "epinglesPinterest", libelle: "Épingles" },
      { cle: "infographiesPinterest", libelle: "Infographies" },
    ],
  },
];
