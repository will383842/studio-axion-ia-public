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
    // La requête est TOUJOURS réécrite, avec ou sans utm_* : sinon un lien sans utm garderait « %20 » alors qu'un lien
    // avec utm passerait par searchParams.delete, qui réécrit l'espace en « + », et les deux donneraient deux clés.
    // Une requête vide efface aussi le « ? » final.
    const params = new URLSearchParams(u.search);
    for (const nom of [...params.keys()]) if (nom.startsWith("utm_")) params.delete(nom);
    u.search = params.toString();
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

/**
 * Toutes les clés d'une épingle déjà rangée : la clé en base (si présente) et la clé unique recalculée. Ne lève jamais.
 * Épingle vidéo (V1d) : l'empreinte est celle de `video.sha256` quand la vidéo est là, sinon celle de `image.sha256`.
 */
export function clesConnuesDuVisuel(v: {
  epingle?: { cle?: string; lien?: string; image?: { sha256?: string }; video?: { sha256?: string } };
}): string[] {
  const cles: string[] = [];
  const e = v?.epingle;
  if (!e) return cles;
  if (typeof e.cle === "string" && e.cle !== "") cles.push(e.cle);
  const shaVideo = typeof e.video?.sha256 === "string" && e.video.sha256 !== "" ? e.video.sha256 : undefined;
  const shaImage = typeof e.image?.sha256 === "string" && e.image.sha256 !== "" ? e.image.sha256 : undefined;
  const empreinte = shaVideo ?? shaImage;
  if (typeof e.lien === "string" && empreinte !== undefined) {
    const unique = cleEpingle({ lien: e.lien, imageSha256: empreinte });
    if (!cles.includes(unique)) cles.push(unique);
  }
  return cles;
}
