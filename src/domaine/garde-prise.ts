/**
 * X-18b : GARDE DES PRISES. Domaine PUR : ce qui est effacé, ce qui est gardé, quand la question est posée.
 * Un effacement ne se défait pas : tout ce qui n'est pas reconnu ici est GARDÉ.
 */

/** « absent » veut dire que le stockage l'a dit ; « pas de réponse » reste « inconnu ». */
export type Presence = "present" | "absent" | "inconnu";

export interface InventaireEffacement {
  aEffacer: { cle: string; octets: number; principal: Presence; secours: Presence }[];
  gardees: { raison: "partagee" | "par-parties" | "hors-convention"; nombre: number }[];
}

export type EtatGardePrise =
  | { statut: "gardee"; jusquAu: string } // « Non, garder » : question reposée à cette date
  | { statut: "demandee"; le: string; aBlanc?: InventaireEffacement } // carte montrée
  | { statut: "a-effacer"; ouiLe: string; cles: string[]; restes?: string[]; essais: number; entamees?: string[] } // oui reçu, clés FIGÉES
  | { statut: "effacee"; le: string; cles: string[]; revu?: true }
  | { statut: "echec"; ouiLe: string; cles: string[]; restes: string[]; message: string; entamees?: string[] };

const ID = "[A-Za-z0-9_-]+";
const CLE_PRISE = new RegExp(`^studio/(prod|dev)/rush/${ID}/${ID}\\.[a-z0-9]{1,8}$`);
/** `facecam/<vidéo>/` puis, le plus souvent, `<version>/`. */
const VIDEO = `^facecam/${ID}/(?:${ID}/)?`;
/** Un nouvel essai ou un second tour suffixe le nom (`-t1`, `-e2`). */
const ESSAI = "(?:-t\\d+)?(?:-e\\d+)?";
const garde = (quoi: string, motif: string) => ({ motif: new RegExp(motif), sort: "garde" as const, quoi });

/**
 * La table de TOUT ce que le studio écrit au stockage autour d'une prise. Seule la première ligne est effacée.
 * Un essai relève les noms écrits par le code : un nom neuf absent d'ici le fait rougir.
 */
export const INVENTAIRE_PRISE: readonly { motif: RegExp; sort: "efface" | "garde"; quoi: string }[] = [
  { motif: CLE_PRISE, sort: "efface", quoi: "prise brute (seau principal et seau de secours)" },
  garde(
    "vidéo finie, vignette, autres formats, vidéo sans texte",
    `${VIDEO}(?:montage(?:-[A-Za-z0-9]+)*\\.mov|vignette(?:-[A-Za-z0-9]+)*\\.jpg|animation(?:-[A-Za-z0-9]+)*\\.mp4|\\d+x\\d+(?:-master-sans-texte)?\\.(?:mov|mp4|jpg)|video-longue-${ID}-16x9\\.mp4|video-longue-plages/${ID}\\.mp4|${ID}-(?:plage\\d+|recolle)\\.mp4)$`,
  ),
  garde("image retouchée, piste montée, son monté (le visage et la voix y restent)", `${VIDEO}(?:image-10bits(?:-formats)?${ESSAI}\\.mp4|son${ESSAI}\\.(?:flac|wav)|effets/[^/]+\\.mp4|decor/[^.]+(?:\\.[a-z0-9]+)?)$`),
  garde("son léger", `${VIDEO}son-leger[^/]*\\.m4a$`),
  garde("transcription, points et piste du visage, images de contrôle", `${VIDEO}(?:(?:transcription(?:-recalee)?|points|piste|visage|masques|mots-montes)${ESSAI}\\.json\\.gz|controle/[^/]+\\.jpg|apercus/[^/]+\\.jpg)$`),
  garde("cartes et animations", `^facecam/(?:${ID}/(?:${ID}/)?)?cartes/[^/]+\\.json(?:\\.gz)?$`),
  garde("autres dépôts du studio (bibliothèque, accords, visages, voix, vidéos, entrées, épingles, scènes)", `^studio/(?:prod|dev)/(?:element|accord|visage|voix|video|entree|epingle|scenes)/${ID}/${ID}\\.[a-z0-9]{1,8}$`),
];

export function clePriseValide(cle: string): boolean {
  return CLE_PRISE.test(cle);
}

export const JOURS_GARDE_MIN = 7;
export const JOURS_GARDE_MAX = 365;
export const JOURS_AVIS = 7;
const JOUR_MS = 86_400_000;

/** `facecam.gardeJours.prises` : entier de 7 à 365 ; absent, illisible ou hors bornes : rien n'est proposé. */
export function lireJoursGarde(valeur: unknown): number | null {
  return typeof valeur === "number" && Number.isInteger(valeur) && valeur >= JOURS_GARDE_MIN && valeur <= JOURS_GARDE_MAX ? valeur : null;
}

/** `facecam.gardeJours.mode` : seul « reel » efface ; toute autre valeur, absence comprise, est l'essai à blanc. */
export function modeReel(valeur: unknown): boolean {
  return valeur === "reel";
}

const plusJours = (iso: string, jours: number) => new Date(Date.parse(iso) + jours * JOUR_MS).toISOString();

export function echeance(finieLe: string, jours: number): { avis: string; question: string } {
  const question = plusJours(finieLe, jours);
  return { avis: plusJours(question, -JOURS_AVIS), question };
}

/** « garde ma prise » / « efface ma prise », la phrase ENTIÈRE : « efface les hésitations de ma prise » n'en est pas une. */
export function demandePrise(texte: string): "garder" | "effacer" | null {
  const t = texte
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[\s.!]+$/, "")
    .trim();
  const prise = "(?:ma|la) prise(?: brute)?";
  if (new RegExp(`^(?:(?:garde|conserve)z? ${prise}|(?:n'efface|ne supprime)z? pas ${prise})$`).test(t)) return "garder";
  if (new RegExp(`^(?:efface|supprime)z? ${prise}$`).test(t)) return "effacer";
  return null;
}
