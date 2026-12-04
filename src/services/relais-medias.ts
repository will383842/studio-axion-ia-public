/**
 * Relais public des médias (vidéo, image PNG/JPG, PDF) pour le diffuseur. Une adresse R2 signée n'est valable que pour GET (SigV4 inclut
 * la méthode) : un HEAD du diffuseur recevrait 403. Le relais répond lui-même à HEAD et à GET (avec Range) et lit le fichier dans R2
 * avec une adresse signée GET gardée en interne. Joignable SANS session, mais UNIQUEMENT avec un jeton valide (src/lib/jeton-media-buffer.ts,
 * inchangé : les anciens jetons restent valides). Flux direct : rien n'est écrit sur disque.
 * Adresse : /api/medias-publics/<jeton>/<nom> ; l'ancienne /api/media-buffer/<jeton>/video.mp4 reste un alias (src/services/relais-buffer.ts).
 */
import "server-only";
import { estCleDemo } from "@/domaine/miniatures";
import { creerJetonMediaBuffer, verifierJetonMediaBuffer } from "@/lib/jeton-media-buffer";
import { depots, ErreurStudio, fournisseur } from "./_commun";

/** Nom de fichier terminant l'adresse de la vidéo (elle finit par .mp4). */
export const NOM_VIDEO_RELAIS = "video.mp4";
/** Les seuls noms servis : type de contenu envoyé et type du fichier en base qui doit lui correspondre. */
const NOMS_PERMIS = {
  "video.mp4": { contentType: "video/mp4", mime: (m: string) => m.startsWith("video/") },
  "image.png": { contentType: "image/png", mime: (m: string) => m === "image/png" },
  "image.jpg": { contentType: "image/jpeg", mime: (m: string) => m === "image/jpeg" },
  "document.pdf": { contentType: "application/pdf", mime: (m: string) => m === "application/pdf" },
} as const;
export type NomRelaisMedia = keyof typeof NOMS_PERMIS;
/** Motif du proxy (src/proxy.ts) : les mêmes quatre noms. */
export const NOMS_RELAIS_MEDIAS: readonly NomRelaisMedia[] = Object.keys(NOMS_PERMIS) as NomRelaisMedia[];
function typeDuNom(nom: string): (typeof NOMS_PERMIS)[NomRelaisMedia] | null {
  return Object.prototype.hasOwnProperty.call(NOMS_PERMIS, nom) ? NOMS_PERMIS[nom as NomRelaisMedia] : null;
}
/** Même adresse par défaut que les e-mails de secours (STUDIO_ADRESSE, variable déjà existante). */
const ADRESSE_PAR_DEFAUT = "https://studio.axion-ia.com";
/**
 * Limites de débit par jeton (compteurs EN MÉMOIRE du processus : remis à zéro au redémarrage, non partagés entre instances) :
 * - HEAD et GET avec Range : au plus 600 requêtes par minute ;
 * - GET SANS Range (fichier entier) : au plus 30 par minute ;
 * - au plus 8 flux GET simultanés (un même jeton est partagé par tous les comptes d'un même envoi ; Buffer peut télécharger en parallèle ou par plusieurs Range ; compteur augmenté à l'ouverture, diminué à la fin, à l'abandon, à l'annulation ou en cas d'erreur).
 * Dépassement : 429.
 */
export const LIMITE_REQUETES_PAR_MINUTE = 600;
export const LIMITE_GET_ENTIERS_PAR_MINUTE = 30;
export const LIMITE_FLUX_SIMULTANES = 8;
const FENETRE_MS = 60_000;
const DELAI_ENTETES_R2_MS = 30_000;
const ENTETES_COMMUNS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } as const;

/** Adresse publique du Studio (https), sans barre finale. */
export function adressePubliqueStudio(env: Record<string, string | undefined> = process.env): string {
  return (env.STUDIO_ADRESSE?.trim() || ADRESSE_PAR_DEFAUT).replace(/\/+$/, "");
}

function adresseHttps(chemin: string): string {
  const url = `${adressePubliqueStudio()}${chemin}`;
  if (!/^https:\/\//.test(url)) throw new ErreurStudio("FICHIER_HORS_LIGNE", "L'adresse publique du Studio n'est pas en https : le diffuseur ne pourrait pas lire le fichier.");
  return url;
}

/** Ancienne adresse de la vidéo : https://<studio>/api/media-buffer/<jeton>/video.mp4 (alias conservé). */
export function adresseRelaisBuffer(fichierId: string): string {
  return adresseHttps(`/api/media-buffer/${creerJetonMediaBuffer(fichierId)}/${NOM_VIDEO_RELAIS}`);
}

/**
 * Adresse d'un média : https://<studio>/api/medias-publics/<jeton>/<nom> (nom parmi les quatre permis).
 * `dureeSec` (défaut : 30 jours, inchangé) et `maintenantMs` servent aux usages courts, comme l'envoi d'une image au site (15 min).
 */
export function adresseRelaisMedias(fichierId: string, nom: NomRelaisMedia, dureeSec?: number, maintenantMs?: number): string {
  if (!typeDuNom(nom)) throw new ErreurStudio("FICHIER_HORS_LIGNE", "Nom de média non permis.");
  return adresseHttps(`/api/medias-publics/${creerJetonMediaBuffer(fichierId, maintenantMs, process.env, dureeSec)}/${nom}`);
}

const appels = new Map<string, number[]>();
const appelsEntiers = new Map<string, number[]>();
const fluxOuverts = new Map<string, number>();

/** Dit si `limite` est atteinte dans la fenêtre glissante de `compteurs` ; n'enregistre l'appel que s'il est accepté (un client refusé qui réessaie ne prolonge pas son blocage). Jetons déjà vérifiés : pas de croissance par des jetons faux. */
function depasse(compteurs: Map<string, number[]>, jeton: string, maintenantMs: number, limite: number): boolean {
  const recents = (compteurs.get(jeton) ?? []).filter((t) => t > maintenantMs - FENETRE_MS);
  if (recents.length >= limite) {
    compteurs.set(jeton, recents);
    return true;
  }
  recents.push(maintenantMs);
  compteurs.set(jeton, recents);
  if (compteurs.size > 1000) for (const [k, v] of compteurs) if (!v.some((t) => t > maintenantMs - FENETRE_MS)) compteurs.delete(k);
  return false;
}

/** Ouvre un flux pour ce jeton ; rend la fonction qui le ferme (une seule fois), ou null si 8 flux sont déjà ouverts. */
function ouvrirFlux(jeton: string): (() => void) | null {
  const n = fluxOuverts.get(jeton) ?? 0;
  if (n >= LIMITE_FLUX_SIMULTANES) return null;
  fluxOuverts.set(jeton, n + 1);
  let ferme = false;
  return () => {
    if (ferme) return;
    ferme = true;
    const reste = (fluxOuverts.get(jeton) ?? 1) - 1;
    if (reste > 0) fluxOuverts.set(jeton, reste);
    else fluxOuverts.delete(jeton);
  };
}

/** Le même flux, qui appelle `fermer` à la fin, à l'erreur et à l'annulation du lecteur. */
function surveillerFlux(corps: ReadableStream<Uint8Array>, fermer: () => void): ReadableStream<Uint8Array> {
  const lecteur = corps.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controleur) {
      try {
        const { done, value } = await lecteur.read();
        if (done) {
          fermer();
          controleur.close();
        } else controleur.enqueue(value);
      } catch (e) {
        fermer();
        controleur.error(e);
      }
    },
    async cancel(raison) {
      fermer();
      await lecteur.cancel(raison).catch(() => undefined);
    },
  });
}

/** Remet les compteurs à zéro (tests seulement). */
export function reinitialiserLimitePourEssai(): void {
  appels.clear();
  appelsEntiers.clear();
  fluxOuverts.clear();
}

function tropDeRequetes(): Response {
  return new Response("Trop de requêtes.", { status: 429, headers: { ...ENTETES_COMMUNS, "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" } });
}

function introuvable(): Response {
  return new Response("Introuvable.", { status: 404, headers: { ...ENTETES_COMMUNS, "Content-Type": "text/plain; charset=utf-8" } });
}

function indisponible(): Response {
  return new Response("Fichier momentanément indisponible.", { status: 502, headers: { ...ENTETES_COMMUNS, "Content-Type": "text/plain; charset=utf-8" } });
}

/** Une seule plage « bytes=a-b » est relayée ; tout autre en-tête Range est ignoré (fichier entier). */
function plageValable(range: string | null): string | null {
  return range && /^bytes=(\d+-\d*|-\d+)$/.test(range) ? range : null;
}

export async function servirRelaisMedias(methode: "GET" | "HEAD", jeton: string, nom: string, range: string | null, signalClient?: AbortSignal, maintenantMs: number = Date.now()): Promise<Response> {
  const type = typeDuNom(nom);
  const fichierId = type ? verifierJetonMediaBuffer(jeton, maintenantMs) : null;
  if (!type || !fichierId) return introuvable();
  const plage = plageValable(range);
  if (depasse(appels, jeton, maintenantMs, LIMITE_REQUETES_PAR_MINUTE)) return tropDeRequetes();
  if (methode === "GET" && !plage && depasse(appelsEntiers, jeton, maintenantMs, LIMITE_GET_ENTIERS_PAR_MINUTE)) return tropDeRequetes();

  let fermerFlux: (() => void) | null = null;
  let flux: ReadableStream<Uint8Array> | null = null;
  try {
    const fichier = await depots().fichiers.obtenir(fichierId);
    // Même garde que l'envoi : un fichier de démonstration ne sort jamais ; seul un fichier prêt dont le type correspond au nom sort.
    if (!fichier || !fichier.cleStockage || estCleDemo(fichier.cleStockage) || fichier.statut !== "pret" || !type.mime(fichier.mime)) return introuvable();
    const stockage = await fournisseur("stockage");

    if (methode === "HEAD") {
      // La taille vient de R2 (HEAD signé en interne), pas de la base ; le contenu n'est jamais lu.
      const taille = stockage.tailleObjet ? await stockage.tailleObjet(fichier.cleStockage) : null;
      if (taille === null || !Number.isSafeInteger(taille) || taille <= 0) return indisponible();
      return new Response(null, { status: 200, headers: { ...ENTETES_COMMUNS, "Content-Type": type.contentType, "Content-Length": String(taille), "Accept-Ranges": "bytes" } });
    }

    fermerFlux = ouvrirFlux(jeton);
    if (!fermerFlux) return tropDeRequetes();
    // Client déjà parti : l'écouteur d'abandon ci-dessous ne se déclencherait jamais ; la place est rendue par le finally.
    if (signalClient?.aborted) return indisponible();
    const signee = stockage.urlLectureDuree ? await stockage.urlLectureDuree(fichier.cleStockage, 300) : "";
    if (!/^https:\/\//.test(signee)) return indisponible();
    const controle = new AbortController();
    const delai = setTimeout(() => controle.abort(), DELAI_ENTETES_R2_MS);
    const fermer = fermerFlux;
    signalClient?.addEventListener("abort", () => {
      controle.abort();
      fermer();
    }, { once: true });
    let r: Response;
    try {
      r = await fetch(signee, { headers: { "accept-encoding": "identity", ...(plage ? { range: plage } : {}) }, signal: controle.signal, cache: "no-store" });
    } finally {
      clearTimeout(delai);
    }
    if (r.status === 416) {
      await r.body?.cancel().catch(() => undefined);
      return new Response(null, { status: 416, headers: { ...ENTETES_COMMUNS, "Content-Range": r.headers.get("content-range") ?? `bytes */${fichier.taille}` } });
    }
    if ((r.status !== 200 && r.status !== 206) || !r.body) {
      await r.body?.cancel().catch(() => undefined);
      console.error(`[relais-medias] stockage : réponse ${r.status}`);
      return indisponible();
    }
    const contenu = r.headers.get("content-range");
    if (r.status === 206 && !contenu) {
      // Un 206 sans Content-Range ne dit pas quelle partie du fichier arrive : jamais présenté comme un 200.
      await r.body.cancel().catch(() => undefined);
      console.error("[relais-medias] stockage : 206 sans Content-Range");
      return indisponible();
    }
    const entetes: Record<string, string> = { ...ENTETES_COMMUNS, "Content-Type": type.contentType, "Accept-Ranges": "bytes" };
    const longueur = r.headers.get("content-length");
    if (longueur) entetes["Content-Length"] = longueur;
    if (r.status === 206 && contenu) entetes["Content-Range"] = contenu;
    flux = surveillerFlux(r.body, fermerFlux);
    return new Response(flux, { status: r.status, headers: entetes });
  } catch {
    console.error("[relais-medias] base ou stockage injoignable");
    return indisponible();
  } finally {
    // Flux jamais remis à la réponse (refus, erreur) : le compteur est rendu tout de suite.
    if (!flux) fermerFlux?.();
  }
}
