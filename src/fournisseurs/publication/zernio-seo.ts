/**
 * SEO/GEO à l'envoi Zernio : PUR (aucun réseau, aucune base). Ajoute seulement les paramètres UTM aux liens DU SITE
 * et, sans commentaire écrit, pose le premier commentaire du service. Jamais le texte, le titre ni le texte alternatif validés.
 * Interrupteur éteint par défaut (voir `zernio.ts`). Tout doute ou toute exception = la demande d'origine, inchangée.
 */
import { construireSeoGeo, type ReseauSeo } from "@/services/seo-geo-publication";
import { LIEN_EPINGLE_MAX } from "./epingle-limites";
import { lienDuSite } from "./liens-du-site";
import type { DemandeZernio } from "./zernio-corps";

export const CLE_SEO_GEO_ACTIF = "publication.seo_geo_actif";

const RESEAUX: readonly string[] = ["pinterest", "instagram", "facebook", "linkedin"];
const PLAFOND_COMMENTAIRE: Record<string, number> = { instagram: 2200, facebook: 2000, linkedin: 1250 };
const TITRE_MAX = 110;

/** Jour (AAAA-MM-JJ) de la date d'envoi, à Paris. Jamais l'horloge. */
function jourParis(date: string): string {
  const t = Date.parse(date);
  if (!Number.isFinite(t)) throw new Error("date invalide");
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
}

function titreDe(d: DemandeZernio): string {
  if (d.reseau === "pinterest") return (d.epingle?.titre ?? "").trim();
  const ligne = d.texte.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  return ligne.slice(0, TITRE_MAX);
}

export function appliquerSeoGeo(d: DemandeZernio, ctx: { domaineSite: string | undefined; lienCible?: string }): DemandeZernio {
  try {
    if (d.story === true) return d;
    if (!RESEAUX.includes(d.reseau)) return d;
    if (!ctx.domaineSite?.trim()) return d;
    const reseau = d.reseau as ReseauSeo;
    const jour = jourParis(d.date);
    const titre = titreDe(d);
    const avecUtm = (lien: string): string => construireSeoGeo({ reseau, titre, texte: d.texte, lienCible: lien, jour }).lienAvecUtm;

    if (reseau === "pinterest") {
      const lien = d.epingle?.lien;
      if (!d.epingle || !lien || !lienDuSite(lien, ctx.domaineSite)) return d;
      const nouveau = avecUtm(lien);
      if (nouveau.length > LIEN_EPINGLE_MAX || !lienDuSite(nouveau, ctx.domaineSite)) return d;
      return { ...d, epingle: { ...d.epingle, lien: nouveau } };
    }

    const plafond = PLAFOND_COMMENTAIRE[reseau];
    const commentaire = d.premierCommentaire?.trim();
    if (commentaire) {
      const nouveau = commentaire.replace(/https?:\/\/[^\s<>"]+/g, (brut) => {
        const fin = /[.,;:!?)\]]+$/.exec(brut)?.[0] ?? "";
        const url = fin ? brut.slice(0, -fin.length) : brut;
        return lienDuSite(url, ctx.domaineSite) ? avecUtm(url) + fin : brut;
      });
      if (nouveau === commentaire || nouveau.length > plafond) return d;
      return { ...d, premierCommentaire: nouveau };
    }
    const cible = ctx.lienCible?.trim();
    if (!cible || !lienDuSite(cible, ctx.domaineSite)) return d;
    const genere = construireSeoGeo({ reseau, titre, texte: d.texte, lienCible: cible, jour }).premierCommentaire;
    if (!genere.trim() || genere.length > plafond) return d;
    return { ...d, premierCommentaire: genere };
  } catch {
    return d;
  }
}
