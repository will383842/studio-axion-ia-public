/**
 * RÈGLE : une épingle avec photo (banque d'images, portrait, personne) ne part JAMAIS sur le site. Seules les infographies faites maison,
 * sans photo ni personne, y vont (licence CC BY 4.0). Module PUR, partagé par l'éligibilité, l'émetteur et la déclaration des anciennes.
 * Une épingle n'a pas de champ « photo » : elle se reconnaît à sa SOURCE déclarée (photo de Williams, fond de banque d'images), à sa
 * PERSONNE déclarée, et à ses textes (titre, texte alternatif, texte publié). Au moindre doute : refus.
 */
export const MOTIF_PHOTO_SOURCE = "photo ou personne : seules les infographies faites maison, sans photo ni personne, vont sur le site";
export const MOTIF_PHOTO_TEXTE = "une photo ou une personne peut apparaître (titre, texte alternatif ou texte évoquant une photo, un portrait ou une personne) : jamais sur le site";

const sansAccents = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Personne REPRÉSENTÉE ou photo : le mot « photo » seul suffit. Pas « équipes » ni « personnel » seuls (mots de publication courants). */
const TEXTE = /williams|jullin|portrait|\bphotos?\b|\bphotograph\w*|\bunsplash\b|\bbanque d'images?\b|\ben photos?\b/;
/** Texte déjà publié (légende) : seulement les formulations qui désignent une personne représentée (« photo-réaliste » reste permis). */
const PUBLIE = /williams|jullin|portrait|\bphotos? (?:de|du|des|d)\b|\ben photos?\b/;
/** Texte alternatif : il DÉCRIT l'image, donc strict sur ce qui désigne une personne visible. */
const ALT_PERSONNE = /\b(?:personnes?|hommes?|femmes?|gens|visages?|equipes? reunies?|collaborateurs? souriants?)\b/;

export function motifsPhotoSource(source: unknown, personne: unknown): string[] {
  const photo = source === "photo-williams" || (typeof source === "object" && source !== null) || personne === "williams";
  return photo ? [MOTIF_PHOTO_SOURCE] : [];
}

/** Titres (visuel et épingle), texte alternatif et textes publiés : un seul indice de photo ou de personne = refus. */
export function motifsPhotoTexte(t: { titres?: unknown[]; alt?: unknown; autres?: unknown[] }): string[] {
  const net = (l: unknown[] | undefined) => sansAccents((l ?? []).filter((x): x is string => typeof x === "string").join("\n"));
  const titres = net(t.titres);
  const alt = net([t.alt]);
  const autres = net(t.autres);
  return TEXTE.test(`${titres}\n${alt}`) || PUBLIE.test(autres) || ALT_PERSONNE.test(alt) ? [MOTIF_PHOTO_TEXTE] : [];
}
