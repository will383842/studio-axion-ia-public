/**
 * St-2 · CLIENT DU SITE POUR LES ÉPINGLES : `POST` et `DELETE` signés sur `/api/interne/epingles` (plan § 2.2).
 * Même signature HMAC que les vidéos (`signerAppel`) mais SON PROPRE SECRET (`EPINGLES_STUDIO_HMAC_SECRET`, révocable seul) et son
 * propre délai : 30 s (le site télécharge et prépare l'image DANS la requête). Le défaut de 10 s des autres appels ne change pas.
 *
 * Il ne décide rien : il porte la requête et classe la réponse en trois issues, que la file (`envois-epingles-site.ts`) applique :
 *  - « recu » : 201 ou 200 (y compris `deja-recu`) ; pour un retrait, 200 seulement (le site répond 200 « absente » si elle n'y est plus ; un 404 n'est PAS un succès) ;
 *  - « reessai » : 502 (image non récupérée), 503 (éteint, ou `import_en_cours` avec `Retry-After`), autres 5xx, 429, 401 `horodatage_hors_fenetre` (horloge), site injoignable, délai dépassé ;
 *  - « refuse » : 401 (secret), 404, 409 `retiree_pendant_import`, 422 et tout autre 4xx. Jamais de nouvel essai.
 * Le texte brut du site n'est jamais recopié dans un motif de réessai ; un refus 422 garde les champs en faute (phrases du site) pour la fiche.
 */
import type { CorpsEpingleEnvoi, CorpsRetraitEnvoi } from "@/domaine/epingles/corps-site";
import type { ImageActiveSite } from "@/domaine/epingles/ecart";
import { creerTransportHttp } from "./http";
import { signerAppel } from "./signature";
import type { ReponseSite, TransportSite } from "./types";

export const CHEMIN_EPINGLES = "/api/interne/epingles";
/** Délai d'un appel d'épingle, en millisecondes : propre à cet usage. */
export const DELAI_EPINGLES_MS = 30_000;
/** Attente maximale acceptée d'un `Retry-After`. */
export const RETRY_APRES_MAX_MS = 6 * 3600_000;

export type IssueEnvoi =
  | { issue: "recu"; etat: "publie" | "deja-recu" | "retire"; url?: string }
  | { issue: "reessai"; motif: string; apresMs?: number }
  | { issue: "refuse"; code: "signature" | "invalide" | "retiree-pendant-import" | "autre"; motif: string; sansEmplacement?: boolean };

export interface ClientEpingles {
  publier(corps: CorpsEpingleEnvoi): Promise<IssueEnvoi>;
  retirer(corps: CorpsRetraitEnvoi): Promise<IssueEnvoi>;
}

/** Liste des images actives du site (`GET /api/interne/epingles/etat`), lue par la comparaison quotidienne. */
export type ReponseEtat = { ok: true; images: ImageActiveSite[] } | { ok: false; motif: string };
export interface ClientEtatEpingles {
  etat(): Promise<ReponseEtat>;
}
export const CHEMIN_ETAT_EPINGLES = "/api/interne/epingles/etat";

export interface OptionsClientEpingles {
  /** Adresse du site (`https://axion-ia.com`). */
  url: string;
  secret: string;
  fetch: typeof fetch;
  /** Millisecondes Unix (injectable). */
  maintenant?: () => number;
  delaiMs?: number;
  /** Transport (tests) ; sinon HTTP avec le délai de 30 s. */
  transport?: TransportSite;
}

const estObjet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object";
const texteDe = (x: unknown): string[] => (Array.isArray(x) ? x.filter((e): e is string => typeof e === "string") : []);
/** `champs` d'un 422 `schema_invalide` : `[{ champ, message }]` → « champ : message ». */
const champsDe = (x: unknown): string[] =>
  Array.isArray(x)
    ? x.flatMap((e) => {
        if (!estObjet(e) || typeof e.message !== "string") return [];
        return [typeof e.champ === "string" && e.champ ? `${e.champ} : ${e.message}` : e.message];
      })
    : [];

function codeDe(r: ReponseSite): string {
  return estObjet(r.corps) && typeof r.corps.erreur === "string" ? r.corps.erreur : "";
}

/** Phrases du site sur un 422 (champs en faute, erreurs, message), tronquées : jamais plus de 400 caractères. */
function motifs422(r: ReponseSite): string[] {
  const c = estObjet(r.corps) ? r.corps : {};
  const messages = [...champsDe(c.champs), ...texteDe(c.erreurs), ...(typeof c.erreur === "string" ? [c.erreur] : []), ...(typeof c.message === "string" ? [c.message] : [])];
  return [...new Set(messages.map((m) => m.replace(/\s+/g, " ").trim()).filter(Boolean))];
}

export function classerReponseEpingles(r: ReponseSite, action: "publier" | "retirer"): IssueEnvoi {
  const code = codeDe(r);
  if (action === "retirer" ? r.statut === 200 : r.statut === 200 || r.statut === 201) {
    const corps = estObjet(r.corps) ? r.corps : {};
    if (action === "retirer") return { issue: "recu", etat: "retire" };
    return { issue: "recu", etat: corps.etat === "deja-recu" ? "deja-recu" : "publie", ...(typeof corps.url === "string" ? { url: corps.url } : {}) };
  }
  const apresMs = r.retryApresSec ? Math.min(r.retryApresSec * 1000, RETRY_APRES_MAX_MS) : undefined;
  if (r.statut === 401 && code === "horodatage_hors_fenetre") return { issue: "reessai", motif: "Le site trouve l'horodatage de l'appel hors fenêtre (horloge décalée) : nouvel essai plus tard.", apresMs };
  if (r.statut === 429) return { issue: "reessai", motif: "Le site limite le rythme des envois : nouvel essai plus tard.", apresMs };
  if (r.statut === 401) return { issue: "refuse", code: "signature", motif: "Le site a refusé la signature : le secret partagé des épingles n'est pas le bon." };
  if (r.statut === 409) {
    if (code === "retiree_pendant_import") return { issue: "refuse", code: "retiree-pendant-import", motif: "L'image a été retirée du site pendant son import : elle n'y est pas revenue." };
    return { issue: "refuse", code: "autre", motif: "Le site a refusé cette image (conflit)." };
  }
  if (r.statut === 422) {
    const phrases = motifs422(r);
    const sansEmplacement = phrases.some((p) => /sans emplacement/i.test(p));
    return { issue: "refuse", code: "invalide", motif: `Le site refuse cette épingle${phrases.length ? ` : ${phrases.join(" ; ").slice(0, 400)}` : "."}`, ...(sansEmplacement ? { sansEmplacement: true } : {}) };
  }
  if (r.statut === 502) return { issue: "reessai", motif: "Le site n'a pas pu récupérer l'image : nouvel essai avec un nouveau jeton." };
  if (r.statut === 503) {
    return { issue: "reessai", motif: code === "import_en_cours" ? "Le site importe déjà cette image : nouvel essai plus tard." : "Le site ne reçoit pas les épingles pour l'instant (éteint ou occupé).", apresMs };
  }
  if (r.statut >= 500) return { issue: "reessai", motif: "Le site a eu un souci : nouvel essai plus tard." };
  return { issue: "refuse", code: "autre", motif: `Le site a répondu ${r.statut} : l'envoi n'est pas repris.` };
}

export function creerClientEpingles(o: OptionsClientEpingles): ClientEpingles & ClientEtatEpingles {
  const transport = o.transport ?? creerTransportHttp({ url: o.url, fetch: o.fetch, delaiMs: o.delaiMs ?? DELAI_EPINGLES_MS });
  const maintenant = o.maintenant ?? (() => Date.now());
  async function appeler(methode: "POST" | "DELETE", corps: unknown, action: "publier" | "retirer"): Promise<IssueEnvoi> {
    const texte = JSON.stringify(corps);
    const entetes = signerAppel({ secret: o.secret, methode, chemin: CHEMIN_EPINGLES, corps: texte, horodatageSec: Math.floor(maintenant() / 1000) });
    try {
      return classerReponseEpingles(await transport({ methode, chemin: CHEMIN_EPINGLES, corps: texte, entetes }), action);
    } catch {
      return { issue: "reessai", motif: "Le site ne répond pas : nouvel essai plus tard." };
    }
  }
  async function etat(): Promise<ReponseEtat> {
    const entetes = signerAppel({ secret: o.secret, methode: "GET", chemin: CHEMIN_ETAT_EPINGLES, corps: "", horodatageSec: Math.floor(maintenant() / 1000) });
    try {
      const r = await transport({ methode: "GET", chemin: CHEMIN_ETAT_EPINGLES, corps: "", entetes });
      const c = estObjet(r.corps) ? r.corps : {};
      if (r.statut !== 200 || !Array.isArray(c.images)) return { ok: false, motif: `Le site a répondu ${r.statut} : la liste de ses images n'est pas lisible.` };
      const images = c.images.flatMap((x): ImageActiveSite[] =>
        estObjet(x) && typeof x.visuelId === "string" && Number.isInteger(x.index) && typeof x.sha256 === "string" && typeof x.chemin === "string"
          ? [{ visuelId: x.visuelId, index: x.index as number, sha256: x.sha256, chemin: x.chemin, ...(typeof x.fichierPresent === "boolean" ? { fichierPresent: x.fichierPresent } : {}) }]
          : [],
      );
      if (images.length !== c.images.length) return { ok: false, motif: "La liste des images du site a une ligne illisible : comparaison annulée." };
      return { ok: true, images };
    } catch {
      return { ok: false, motif: "Le site ne répond pas : comparaison reportée." };
    }
  }
  return {
    publier: (corps) => appeler("POST", corps, "publier"),
    retirer: (corps) => appeler("DELETE", corps, "retirer"),
    etat,
  };
}

/** Longueur minimale d'une clé (propre ou du site) : la même que celle exigée par le site, des deux côtés. */
const CLE_SITE_LONGUEUR_MIN = 32;

/**
 * Client réel SEULEMENT si l'adresse (https ou http) ET un secret valide existent ; sinon `null` : rien n'est inscrit, aucun appel.
 *  - adresse : `SITE_EPINGLES_URL`, sinon `SITE_VIDEOS_URL` (même site) ;
 *  - secret : le secret PROPRE des épingles (`EPINGLES_STUDIO_HMAC_SECRET`) s'il fait 32 caractères au moins après nettoyage (le site l'écarte sinon), SINON la clé déjà posée du site
 *    (`SITE_GUIDES_RESEAU_SECRET`, 32 caractères au moins, la même que pour lire les articles). Aucune nouvelle clé à saisir.
 * Le secret des vidéos (`SITE_VIDEOS_SECRET`) n'est jamais repris. Avoir un client n'allume rien : l'envoi reste derrière le réglage
 * `epingles.surSite` (faux par défaut), lu avant toute chose par le tour.
 */
export function epinglesSiteDepuisEnv(env: Record<string, string | undefined> = process.env): (ClientEpingles & ClientEtatEpingles) | null {
  const url = env.SITE_EPINGLES_URL?.trim() || env.SITE_VIDEOS_URL?.trim();
  const propre = env.EPINGLES_STUDIO_HMAC_SECRET?.trim();
  const cleSite = env.SITE_GUIDES_RESEAU_SECRET?.trim();
  const valide = (cle: string | undefined) => (cle && cle.length >= CLE_SITE_LONGUEUR_MIN ? cle : undefined);
  const secret = valide(propre) ?? valide(cleSite);
  if (!url || !secret || !/^https?:\/\//i.test(url)) return null;
  return creerClientEpingles({ url, secret, fetch: (...a) => fetch(...a) });
}
