/**
 * Clé unique d'une épingle (article ou import) : lien normalisé + empreinte de l'image. Les anciennes clés
 * (titre|url|tableau|image, ou clé fournie) restent reconnues.
 */
import { createHash } from "node:crypto";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * Lien normalisé pour la clé : hôte en minuscules, sans fragment, sans les paramètres `utm_*`, sans barre finale du
 * chemin. URL illisible → `url.trim()`. Ne lève jamais.
 */
export function normaliserLienEpingle(url: string): string {
  try {
    const u = new URL(url.trim());
    u.hash = "";
    for (const nom of [...u.searchParams.keys()]) if (nom.startsWith("utm_")) u.searchParams.delete(nom);
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.slice(0, -1);
    return u.toString();
  } catch {
    return url.trim();
  }
}

/** Clé unique « image neuve = épingle neuve » : `ep2-` + 16 premiers caractères hexadécimaux du sha256 du lien normalisé et de l'empreinte de l'image. */
export function cleEpingle(o: { lien: string; imageSha256: string }): string {
  return `ep2-${sha256(`${normaliserLienEpingle(o.lien)}|${o.imageSha256.toLowerCase()}`).slice(0, 16)}`;
}

/** Toutes les clés d'une épingle déjà rangée : la clé en base (si présente) et la clé unique recalculée. Ne lève jamais. */
export function clesConnuesDuVisuel(v: { epingle?: { cle?: string; lien?: string; image?: { sha256?: string } } }): string[] {
  const cles: string[] = [];
  const e = v?.epingle;
  if (!e) return cles;
  if (typeof e.cle === "string" && e.cle !== "") cles.push(e.cle);
  if (typeof e.lien === "string" && e.image && typeof e.image.sha256 === "string" && e.image.sha256 !== "") {
    const unique = cleEpingle({ lien: e.lien, imageSha256: e.image.sha256 });
    if (!cles.includes(unique)) cles.push(unique);
  }
  return cles;
}
