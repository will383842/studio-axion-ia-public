/**
 * St-2 · FILE D'ENVOI DES ÉPINGLES AU SITE (`envoisEpinglesSite`, clé `visuelId:index`) ET SON TOUR (`tourEpinglesSite`).
 * Plan § 2.5 du dépôt du site. ÉTEINT PAR DÉFAUT : tant que le réglage `epingles.surSite` n'est pas à `true`, le tour ne lit aucune ligne et
 * n'appelle rien. Les branchements (validation, corbeille, changement) sont dans `services/epingles/branchements-site.ts` (St-3) : ce module offre `mettreEnFileEpingle` et
 * `mettreRetraitEnFile`, et le tour les envoie.
 *
 * Stockage : une ligne par clé dans les paramètres existants (`envois-epingles-site:<visuelId>:<index>`) : AUCUNE table, AUCUNE migration.
 * Une seule ligne par clé : la dernière action (publier ou retirer) l'emporte.
 *
 * Le tour (toutes les 5 minutes au plus, 10 envois au plus, un seul à la fois) :
 *  - le jeton de relais de l'image n'est JAMAIS gardé : un nouveau jeton de 15 min est fabriqué à CHAQUE essai ;
 *  - essais espacés : 1 min, 5 min, 30 min, 2 h, puis 6 h, jusqu'à 20 ; au-delà, « echec » + alerte ;
 *  - 201/200 : « envoye » ; 502, 503 (dont `import_en_cours`, avec `Retry-After`) et 5xx : nouvel essai ; 401, 409, 422 : « refuse », jamais de nouvel essai ;
 *  - un refus alerte la cloche du Studio (« page sans emplacement » : avec e-mail, c'est l'alerte technique) ; une alerte qui échoue ne casse rien.
 */
import "server-only";
import { construireCorpsEpingle, construireCorpsRetrait, type EntreeEnvoiEpingle } from "@/domaine/epingles/corps-site";
import { epinglesSiteDepuisEnv, type ClientEpingles, type IssueEnvoi } from "@/fournisseurs/site/epingles";
import { depots, lireParametre } from "./_commun";
import { adresseRelaisMedias } from "./relais-medias";

/** Réglage : les épingles partent-elles sur le site ? Éteint par défaut ; seule la valeur `true` allume. */
export const PARAM_EPINGLES_SUR_SITE = "epingles.surSite";
export const PREFIXE_ENVOIS_EPINGLES = "envois-epingles-site:";
export const INTERVALLE_TOUR_EPINGLES_MS = 5 * 60_000;
export const ENVOIS_PAR_TOUR = 10;
export const ESSAIS_MAX = 20;
/** Durée de vie du jeton de relais d'une image envoyée au site. */
export const DUREE_JETON_ENVOI_SEC = 15 * 60;
const ESPACEMENTS_MS = [1 * 60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000];
const ESPACEMENT_FINAL_MS = 6 * 3600_000;
const URL_DE_CONTROLE = "https://studio.axion-ia.com/api/medias-publics/controle/image.png";

export type EtatEnvoiEpingle = "a_envoyer" | "envoye" | "refuse" | "echec";

export interface EnvoiEpingleSite {
  visuelId: string;
  index: number;
  action: "publier" | "retirer";
  sha256?: string;
  chemin?: string;
  etat: EtatEnvoiEpingle;
  essais: number;
  prochainEssai?: string;
  dernierMotif?: string;
  /** Ce qu'il faut pour fabriquer le corps à chaque essai (publier seulement). Jamais de jeton ni d'adresse du relais. */
  entree?: EntreeEnvoiEpingle;
  /** Instant de la mise en file : une ligne remise en file pendant un envoi n'est pas écrasée par son résultat. */
  miseEnFileLe: string;
}

export const cleEnvoiEpingle = (visuelId: string, index: number): string => `${visuelId}:${index}`;
const idParametre = (visuelId: string, index: number): string => `${PREFIXE_ENVOIS_EPINGLES}${cleEnvoiEpingle(visuelId, index)}`;

/** Attente avant le prochain essai, après `essais` essais déjà faits (1 min, 5 min, 30 min, 2 h, puis 6 h). */
export function delaiEssaiMs(essais: number): number {
  return ESPACEMENTS_MS[essais - 1] ?? ESPACEMENT_FINAL_MS;
}

async function ecrire(l: EnvoiEpingleSite, maintenantMs: number): Promise<void> {
  const id = idParametre(l.visuelId, l.index);
  const existant = await depots().parametres.obtenir(id);
  const m = new Date(maintenantMs).toISOString();
  await depots().parametres.enregistrer({ id, valeur: l, creeLe: existant?.creeLe ?? m, modifieLe: m });
}

export async function lireEnvoiEpingle(visuelId: string, index: number): Promise<EnvoiEpingleSite | null> {
  const p = await depots().parametres.obtenir(idParametre(visuelId, index));
  return (p?.valeur as EnvoiEpingleSite | undefined) ?? null;
}

export async function listerEnvoisEpingles(): Promise<EnvoiEpingleSite[]> {
  return (await depots().parametres.lister((p) => p.id.startsWith(PREFIXE_ENVOIS_EPINGLES))).map((p) => p.valeur as EnvoiEpingleSite);
}

export type ResultatMiseEnFile = { ok: true } | { ok: false; motifs: string[] };

/** Met une épingle en file pour le site. Un texte refusé (prix, mot interdit, bornes) devient une ligne « refuse » avec son motif : jamais envoyée. */
export async function mettreEnFileEpingle(entree: EntreeEnvoiEpingle, maintenantMs: number = Date.now(), options: Pick<OptionsTourEpingles, "notifier"> & { forcer?: boolean } = {}): Promise<ResultatMiseEnFile> {
  const iso = new Date(maintenantMs).toISOString();
  const verdict = construireCorpsEpingle(entree, URL_DE_CONTROLE);
  const existant = await lireEnvoiEpingle(entree.visuelId, entree.index);
  if (!verdict.ok) {
    await ecrire({ visuelId: entree.visuelId, index: entree.index, action: "publier", sha256: entree.image.sha256, etat: "refuse", essais: 0, dernierMotif: verdict.motifs.join(" ; ").slice(0, 600), miseEnFileLe: iso }, maintenantMs);
    // St-3 : un texte refusé n'est pas envoyé, et l'alerte nomme la raison (champ et motif : prix, mot interdit, bornes).
    await alerter(options, { titre: "Épingle non envoyée au site : texte refusé", message: `L'épingle « ${entree.titre || entree.visuelId} » n'est pas partie sur le site. ${verdict.motifs.join(" ; ").slice(0, 500)}. Corrigez le texte dans la fiche : elle repartira à la prochaine validation.` });
    return { ok: false, motifs: verdict.motifs };
  }
  // Déjà envoyée telle quelle (même image, mêmes textes, même lien) : rien à refaire.
  if (!options.forcer && existant && existant.action === "publier" && existant.etat === "envoye" && JSON.stringify(existant.entree) === JSON.stringify(entree)) return { ok: true };
  await ecrire({ visuelId: entree.visuelId, index: entree.index, action: "publier", sha256: entree.image.sha256, chemin: verdict.corps.chemin, etat: "a_envoyer", essais: 0, prochainEssai: iso, entree, miseEnFileLe: iso }, maintenantMs);
  return { ok: true };
}

/** Met le retrait d'une image en file (épingle supprimée). Le site répond 200 ou 404 : idempotent. */
export async function mettreRetraitEnFile(visuelId: string, index: number, maintenantMs: number = Date.now()): Promise<ResultatMiseEnFile> {
  const verdict = construireCorpsRetrait(visuelId, index);
  if (!verdict.ok) return verdict;
  const iso = new Date(maintenantMs).toISOString();
  const existant = await lireEnvoiEpingle(visuelId, index);
  if (existant && existant.action === "retirer" && existant.etat === "envoye") return { ok: true };
  await ecrire({ visuelId, index, action: "retirer", etat: "a_envoyer", essais: 0, prochainEssai: iso, miseEnFileLe: iso, ...(existant?.chemin ? { chemin: existant.chemin } : {}) }, maintenantMs);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Le tour                                                             */
/* ------------------------------------------------------------------ */

export interface AlerteEpingle {
  titre: string;
  message?: string;
  lien?: string;
  /** Vrai : le message part aussi par e-mail (alerte technique). */
  email?: boolean;
}

export interface OptionsTourEpingles {
  client?: ClientEpingles | null;
  env?: Record<string, string | undefined>;
  maintenant?: () => number;
  notifier?: (a: AlerteEpingle) => Promise<unknown>;
  /** Adresse du relais pour ce fichier, avec un jeton de 15 min NEUF (défaut : le relais du Studio). */
  adresseImage?: (fichierId: string, mime: "image/png" | "image/jpeg", maintenantMs: number) => string;
}

export type ResultatTourEpingles = { saute: "eteint" | "non-relie" | "tour-en-cours" | "debit" } | { saute?: undefined; traites: number };

const etatTour = { enCours: false, dernier: undefined as number | undefined };

/** Tests : oublie le dernier tour et le drapeau « en cours ». */
export function reinitialiserTourEpinglesSite(): void {
  etatTour.enCours = false;
  etatTour.dernier = undefined;
}

const adresseParDefaut: NonNullable<OptionsTourEpingles["adresseImage"]> = (fichierId, mime, maintenantMs) =>
  adresseRelaisMedias(fichierId, mime === "image/png" ? "image.png" : "image.jpg", DUREE_JETON_ENVOI_SEC, maintenantMs);

async function notifierParDefaut(a: AlerteEpingle): Promise<unknown> {
  const { creerNotification } = await import("./notifications");
  return creerNotification({ type: "echec", titre: a.titre, message: a.message, lien: a.lien ?? "/calendrier" }, a.email ? { email: true } : {});
}

export async function tourEpinglesSite(options: OptionsTourEpingles = {}): Promise<ResultatTourEpingles> {
  // 1. La porte, lue AVANT tout : éteinte (ou illisible) = rien n'est lu, rien n'est appelé.
  let allume = false;
  try {
    allume = (await lireParametre<unknown>(PARAM_EPINGLES_SUR_SITE, false)) === true;
  } catch {
    allume = false;
  }
  if (!allume) return { saute: "eteint" };
  const client = options.client !== undefined ? options.client : epinglesSiteDepuisEnv(options.env ?? process.env);
  if (!client) return { saute: "non-relie" };
  const maintenant = options.maintenant ?? (() => Date.now());
  if (etatTour.enCours) return { saute: "tour-en-cours" };
  const debut = maintenant();
  if (etatTour.dernier !== undefined && debut - etatTour.dernier < INTERVALLE_TOUR_EPINGLES_MS) return { saute: "debit" };
  etatTour.enCours = true;
  etatTour.dernier = debut;
  try {
    const dues = (await listerEnvoisEpingles())
      .filter((l) => l.etat === "a_envoyer" && (l.prochainEssai === undefined || Date.parse(l.prochainEssai) <= debut))
      .sort((a, b) => Date.parse(a.prochainEssai ?? a.miseEnFileLe) - Date.parse(b.prochainEssai ?? b.miseEnFileLe) || (a.visuelId + a.index).localeCompare(b.visuelId + b.index))
      .slice(0, ENVOIS_PAR_TOUR);
    for (const ligne of dues) await traiter(ligne, client, options, maintenant);
    return { traites: dues.length };
  } finally {
    etatTour.enCours = false;
  }
}

export async function alerter(options: Pick<OptionsTourEpingles, "notifier">, a: AlerteEpingle): Promise<void> {
  try {
    await (options.notifier ?? notifierParDefaut)(a);
  } catch {
    console.error("[epingles-site] alerte non envoyée");
  }
}

async function traiter(ligne: EnvoiEpingleSite, client: ClientEpingles, options: OptionsTourEpingles, maintenant: () => number): Promise<void> {
  const t = maintenant();
  let issue: IssueEnvoi;
  try {
    if (ligne.action === "retirer") {
      const r = construireCorpsRetrait(ligne.visuelId, ligne.index);
      issue = r.ok ? await client.retirer(r.corps) : { issue: "refuse", code: "invalide", motif: r.motifs.join(" ; ") };
    } else if (!ligne.entree) {
      issue = { issue: "refuse", code: "invalide", motif: "ligne sans contenu à envoyer" };
    } else {
      // Un jeton NEUF de 15 min à chaque essai : jamais celui d'un essai précédent.
      const url = (options.adresseImage ?? adresseParDefaut)(ligne.entree.image.fichierId, ligne.entree.image.mime, t);
      const c = construireCorpsEpingle(ligne.entree, url);
      issue = c.ok ? await client.publier(c.corps) : { issue: "refuse", code: "invalide", motif: c.motifs.join(" ; ").slice(0, 600) };
    }
  } catch {
    issue = { issue: "reessai", motif: "Envoi interrompu avant la réponse du site : nouvel essai plus tard." };
  }

  // Remise en file pendant l'envoi (nouvelle image, retrait) : la nouvelle ligne gagne, ce résultat est perdu.
  const actuelle = await lireEnvoiEpingle(ligne.visuelId, ligne.index);
  if (!actuelle || actuelle.miseEnFileLe !== ligne.miseEnFileLe) return;

  const essais = ligne.essais + 1;
  const base: EnvoiEpingleSite = { ...ligne, essais };
  const nom = ligne.action === "retirer" ? "Le retrait de l'épingle" : "L'épingle";
  const libelle = `${nom} « ${ligne.entree?.titre ?? ligne.visuelId} »`;
  if (issue.issue === "recu") {
    await ecrire({ ...base, etat: "envoye", prochainEssai: undefined, dernierMotif: undefined }, t);
  } else if (issue.issue === "reessai") {
    if (essais >= ESSAIS_MAX) {
      await ecrire({ ...base, etat: "echec", prochainEssai: undefined, dernierMotif: issue.motif }, t);
      await alerter(options, { titre: "Épingle non envoyée au site", message: `${libelle} n'a pas pu être envoyée au site après ${ESSAIS_MAX} essais. ${issue.motif} Elle reste sur Pinterest ; le site garde sa version précédente.` });
    } else {
      const attente = Math.max(delaiEssaiMs(essais), issue.apresMs ?? 0);
      await ecrire({ ...base, etat: "a_envoyer", prochainEssai: new Date(t + attente).toISOString(), dernierMotif: issue.motif }, t);
    }
  } else {
    await ecrire({ ...base, etat: "refuse", prochainEssai: undefined, dernierMotif: issue.motif }, t);
    if (issue.sansEmplacement) {
      await alerter(options, { titre: "Épingle : page du site sans emplacement", message: `${libelle} vise ${ligne.chemin ?? "une page"} qui n'a pas encore d'emplacement pour une infographie sur le site. Elle n'est pas affichée ; ajoutez la page à la liste du site, puis renvoyez-la.`, email: true });
    } else if (issue.code !== "retiree-pendant-import") {
      await alerter(options, { titre: "Épingle refusée par le site", message: `${libelle} n'a pas été acceptée sur le site. ${issue.motif}` });
    }
  }
}
