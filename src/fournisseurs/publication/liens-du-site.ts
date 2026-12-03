/**
 * Lien d'une épingle : il doit mener au site (ADR-0015). Pure, sans réseau.
 * Règle : https seulement, sans identifiants ni port, et hôte EXACTEMENT égal au domaine du site (un sous-domaine est refusé).
 * Le domaine vient du réglage `site.domaine` (défaut : l'hôte de `BASE_PUBLIQUE`) ; vide ou illisible = tout lien est refusé.
 * Note : `lienDeChezNous` (messages de l'inbox) garde sa propre règle (sous-domaines permis) dans zernio-inbox-corps.ts, non touché ici.
 */
export function lienDuSite(lien: string, domaine: string | undefined | null): boolean {
  const dom = (domaine ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!dom) return false;
  let u: URL;
  try {
    u = new URL(lien.trim());
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.port !== "") return false;
  return u.hostname.toLowerCase().replace(/\.$/, "") === dom;
}

/**
 * PAGES DU SITE PRESQUE VIDES (titre + 2 phrases) : /fr/secteurs/<secteur>/<prestation> et /en/…, avec ou sans paramètres
 * (utm, ancre). Une épingle ne doit jamais y mener : on pointe vers la page du secteur (/fr/secteurs/<secteur>), riche.
 * Les autres pages (secteur seul, articles, implementation/…, formations/…) ne sont pas touchées. Pure, sans réseau ni `node:crypto` (importable côté client).
 */
const PRESTATIONS_VIDES = ["audit", "implementation", "un-a-un", "sites-web-augmentes", "interventions-formations"];
const CHEMIN_PAGE_VIDE = new RegExp(`^/(?:fr|en)/secteurs/[^/]+/(?:${PRESTATIONS_VIDES.join("|")})/?$`, "i");

export const MESSAGE_PAGE_VIDE = "Lien refusé : cette page du site est presque vide. Pointez vers la page du secteur (/fr/secteurs/<secteur>).";

export function lienPageVide(lien: string): boolean {
  let u: URL;
  try {
    u = new URL(lien.trim());
  } catch {
    return false;
  }
  let chemin = u.pathname;
  try {
    chemin = decodeURIComponent(chemin);
  } catch {
    /* chemin gardé tel quel */
  }
  return CHEMIN_PAGE_VIDE.test(chemin.replace(/\/{2,}/g, "/"));
}
