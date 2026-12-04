/**
 * CONTRÔLE AVANT DÉPART, côté serveur (périphérie). Assemble : réglages, lecture de la page et des sitemaps (injectées),
 * autres épingles, puis appelle le domaine PUR `controlerEpingleAvantDepart`. Ne lève jamais : tout échec = résultat incertain.
 *
 * Réglages (table des paramètres) :
 *  - `publication.controle_epingle_actif`  : ALLUMÉ par défaut. Seule la valeur `false` l'éteint (alors tout devient avertissement).
 *  - `publication.controle_epingle_jsonld_bloquant` : ÉTEINT par défaut (règle 5 en avertissement). Seule la valeur `true` l'allume.
 * Appelé à deux moments : à la validation de l'épingle au calendrier, et juste avant l'envoi Zernio.
 */
import { controlerEpingleAvantDepart, HOTE_SITE, lienDePageFr, lundiDeLaSemaine, moisDe, type AutreEpingle, type EpingleAControler, type PageLue, type ResultatControleDepart, type SitemapsLus } from "@/domaine/epingles/controle-avant-depart";
import { CLE_CONTROLE_EPINGLE_ACTIF } from "@/domaine/interrupteurs/registre";
import { lirePageCible, lireSitemaps } from "./lecture-page-cible";

export { CLE_CONTROLE_EPINGLE_ACTIF };
export const CLE_CONTROLE_JSONLD_BLOQUANT = "publication.controle_epingle_jsonld_bloquant";
/** Règle 12 bis (image de l'épingle sur la page) : éteint = avertissement ; à allumer 7 jours après le rattrapage (plan D6). */
export const CLE_CONTROLE_IMAGE_SUR_PAGE_BLOQUANT = "publication.controle_epingle_image_sur_page_bloquant";

export interface DepsControleEpingle {
  lirePage?: (url: string) => Promise<PageLue>;
  lireSitemaps?: (hote: string) => Promise<SitemapsLus | undefined>;
  lireReglage?: (cle: string) => Promise<unknown>;
  maintenant?: () => string;
}

export interface DemandeControleEpingle {
  reseau?: string;
  epingle: EpingleAControler;
  autres?: readonly AutreEpingle[];
  /** « envoi » : juste avant Zernio (sitemaps non lus, règle 7 assouplie). Défaut : validation au calendrier. */
  moment?: "validation" | "envoi";
}

const lireReglageEnBase = async (cle: string): Promise<unknown> => (await import("@/services/_commun")).lireParametre<unknown>(cle, undefined);

/** Lit un réglage sans jamais lever : illisible = `undefined` (donc le comportement par défaut). */
async function lire(deps: DepsControleEpingle, cle: string): Promise<unknown> {
  try {
    return await (deps.lireReglage ?? lireReglageEnBase)(cle);
  } catch {
    return undefined;
  }
}

export async function controlerEpingleEdge(demande: DemandeControleEpingle, deps: DepsControleEpingle = {}): Promise<ResultatControleDepart> {
  const maintenant = (deps.maintenant ?? (() => new Date().toISOString()))();
  try {
    const [actif, jsonLd, imageSurPage] = await Promise.all([lire(deps, CLE_CONTROLE_EPINGLE_ACTIF), lire(deps, CLE_CONTROLE_JSONLD_BLOQUANT), lire(deps, CLE_CONTROLE_IMAGE_SUR_PAGE_BLOQUANT)]);
    const reglages = { bloquantes: actif !== false, jsonLdBloquant: jsonLd === true, imageSurPageBloquant: imageSurPage === true };
    const hote = HOTE_SITE;
    let lienLisible = true;
    try { new URL(demande.epingle.lien); } catch { lienLisible = false; }
    // Lien illisible : le domaine tranche seul (règle 1), aucune lecture.
    const page: PageLue = lienLisible
      ? await (deps.lirePage ?? ((u: string) => lirePageCible(u)))(demande.epingle.lien.trim())
      : { etat: "incertaine", raison: "lien illisible" };
    const complet = demande.reseau === undefined || demande.reseau === "pinterest";
    const sitemaps = complet && lienLisible && demande.moment !== "envoi" ? await (deps.lireSitemaps ?? ((h: string) => lireSitemaps(h)))(hote) : undefined;
    return controlerEpingleAvantDepart({ ...demande, page, sitemaps, maintenant, reglages, hote });
  } catch {
    return { ok: true, bloquants: [], avertissements: [{ regle: 0, gravite: "avertissement", message: "Le contrôle avant départ n'a pas pu être mené : l'épingle n'est pas bloquée." }], incertain: true };
  }
}

/**
 * Contrôle d'un créneau d'épingle du calendrier (validation et fiche). Charge le visuel et les autres épingles à venir.
 * Rend `undefined` si le créneau n'est pas une épingle Pinterest (rien à contrôler ici).
 */
export async function controlerCreneauEpingle(creneauId: string, deps: DepsControleEpingle = {}): Promise<ResultatControleDepart | undefined> {
  try {
    const { depots } = await import("@/services/_commun");
    const d = depots();
    const creneau = await d.creneauxEditoriaux.obtenir(creneauId);
    const visuel = creneau?.visuelId ? await d.visuels.obtenir(creneau.visuelId) : null;
    if (!creneau || !visuel || visuel.famille !== "epingle" || !visuel.epingle) return undefined;
    const vus = await d.visuels.lister((v) => v.famille === "epingle" && !v.corbeilleLe && v.id !== visuel.id);
    // Règle 9 : seuls les créneaux validés ou programmés comptent (pas les propositions), plus les envoyés (la même semaine ISO se juge dans le domaine).
    // Validés et programmés : sans condition de date. Publiés : seulement ceux de la même semaine ISO que le créneau contrôlé
    // (un titre déjà publié il y a des mois ne doit pas bloquer une remise en avant).
    const dateCreneau = creneau.heuresParReseau.pinterest;
    const semaineCreneau = dateCreneau ? lundiDeLaSemaine(dateCreneau) : undefined;
    const memeSemaine = (c: { heuresParReseau: { pinterest?: string } }): boolean => {
      const h = c.heuresParReseau.pinterest;
      const s = h ? lundiDeLaSemaine(h) : undefined;
      return !!semaineCreneau && !!s && s === semaineCreneau;
    };
    // Règles d'unicité des textes (15 à 19) : les publiés du même MOIS comptent aussi, pour comparer les descriptions seulement.
    const moisCreneau = dateCreneau ? moisDe(dateCreneau) : undefined;
    const memeMois = (c: { heuresParReseau: { pinterest?: string } }): boolean => {
      const h = c.heuresParReseau.pinterest;
      return !!moisCreneau && !!h && moisDe(h) === moisCreneau;
    };
    const creneaux = await d.creneauxEditoriaux.lister((c) => !!c.visuelId && c.id !== creneau.id && (c.statut === "valide" || c.statut === "programme" || (c.statut === "publie" && (memeSemaine(c) || memeMois(c)))) && !c.refuseLe && !c.retireLe);
    const dateDe = new Map<string, string>();
    const descriptionDe = new Map<string, string>();
    // Un visuel n'est « textes seulement » (publié une autre semaine) que si AUCUN de ses créneaux n'est validé, programmé
    // ou publié la même semaine ISO : un créneau « plein » le retire de l'ensemble, quel que soit l'ordre de lecture.
    const pleins = new Set<string>();
    const textesSeulement = new Set<string>();
    for (const c of creneaux) {
      const h = c.heuresParReseau.pinterest;
      if (!c.visuelId) continue;
      const plein = c.statut === "valide" || c.statut === "programme" || memeSemaine(c);
      // Un créneau validé/programmé sans heure Pinterest compte quand même comme plein (il retire « textes seulement »).
      if (!h) { if (plein) { pleins.add(c.visuelId); textesSeulement.delete(c.visuelId); } continue; }
      const t = c.textes?.pinterest?.texte;
      const description = typeof t === "string" && t.trim() ? t : undefined;
      // Le créneau plein l'emporte sur un créneau « textes seulement » du même visuel pour la date et la description.
      if (plein || !pleins.has(c.visuelId) || !dateDe.has(c.visuelId)) {
        dateDe.set(c.visuelId, h);
        if (description) descriptionDe.set(c.visuelId, description);
      } else if (description && !descriptionDe.has(c.visuelId)) descriptionDe.set(c.visuelId, description);
      if (plein) { pleins.add(c.visuelId); textesSeulement.delete(c.visuelId); }
      else if (!pleins.has(c.visuelId)) textesSeulement.add(c.visuelId);
    }
    const autres: AutreEpingle[] = vus.flatMap((v) => (v.epingle && dateDe.has(v.id)
      ? [{ id: v.id, titre: v.epingle.titre, lien: v.epingle.lien, dateEnvoi: dateDe.get(v.id), ...(descriptionDe.has(v.id) ? { description: descriptionDe.get(v.id) } : {}), ...(textesSeulement.has(v.id) ? { textesSeulement: true } : {}) }]
      : []));
    const descriptionCreneau = creneau.textes?.pinterest?.texte;
    const titreVisuel = (visuel.epingle as { titreVisuel?: unknown }).titreVisuel;
    const imageSurSite = await imageEnvoyeeAuSite(visuel.id);
    return await controlerEpingleEdge(
      {
        reseau: "pinterest",
        epingle: { id: visuel.id, titre: visuel.epingle.titre, texteAlternatif: visuel.epingle.texteAlternatif, lien: visuel.epingle.lien, dateEnvoi: creneau.heuresParReseau.pinterest, ...(typeof descriptionCreneau === "string" && descriptionCreneau.trim() ? { description: descriptionCreneau } : {}), ...(typeof titreVisuel === "string" && titreVisuel.trim() ? { titreVisuel } : {}), ...(imageSurSite ? { imageSurSite } : {}) },
        autres,
      },
      deps,
    );
  } catch {
    return undefined;
  }
}

/**
 * Règle 12 bis : l'image de cette épingle est-elle déjà chez le site (ligne « publier » envoyée) ? Alors elle doit être sur la page.
 * `rang` : sa position (1 = la plus récente) parmi les images envoyées pour le même chemin, pour le plafond de 8 par page.
 */
async function imageEnvoyeeAuSite(visuelId: string): Promise<{ visuelId: string; rang: number } | undefined> {
  try {
    const { listerEnvoisEpingles } = await import("@/services/envois-epingles-site");
    const envoyees = (await listerEnvoisEpingles()).filter((l) => l.action === "publier" && l.etat === "envoye");
    const moi = envoyees.find((l) => l.visuelId === visuelId);
    if (!moi) return undefined;
    const memePage = envoyees.filter((l) => l.chemin === moi.chemin);
    const plusRecentes = memePage.filter((l) => l.visuelId !== visuelId && (l.entree?.creeLe ?? "") > (moi.entree?.creeLe ?? "")).length;
    return { visuelId, rang: plusRecentes + 1 };
  } catch {
    return undefined;
  }
}

/** Premier lien de page du site (https://hôte/fr/…) trouvé dans un texte, sans ponctuation finale. */
function premierLienDuSite(texte: string, hote: string): string | undefined {
  for (const brut of texte.match(/https?:\/\/[^\s<>"»’”…]+/g) ?? []) {
    const url = brut.replace(/[.,;:!?)\]»’”…]+$/, "");
    if (lienDePageFr(url, hote)) return url;
  }
  return undefined;
}

/** Ce que le contrôle lit d'une demande d'envoi (forme minimale de `DemandeZernio`). */
export interface DemandeAControler {
  reseau: string;
  texte: string;
  premierCommentaire?: string;
  epingle?: { titre: string; lien: string };
  images?: { texteAlternatif: string }[];
  date: string;
  story?: boolean;
}

/**
 * Juste avant l'envoi Zernio. Pinterest : toutes les règles. Autres réseaux : règles 1 et 2 seulement, et seulement
 * s'il y a un lien du site à contrôler. Rien à contrôler = `undefined`.
 */
export async function controlerDemandeAvantEnvoi(d: DemandeAControler, deps: DepsControleEpingle = {}): Promise<ResultatControleDepart | undefined> {
  if (d.story === true) return undefined;
  if (d.reseau === "pinterest") {
    if (!d.epingle) return undefined;
    return controlerEpingleEdge({ reseau: "pinterest", epingle: { titre: d.epingle.titre, texteAlternatif: d.images?.[0]?.texteAlternatif ?? "", lien: d.epingle.lien, dateEnvoi: d.date, description: d.texte }, moment: "envoi" }, deps);
  }
  const lien = premierLienDuSite(`${d.premierCommentaire ?? ""}\n${d.texte}`, HOTE_SITE);
  if (!lien) return undefined;
  return controlerEpingleEdge({ reseau: d.reseau, epingle: { titre: "", texteAlternatif: "", lien }, moment: "envoi" }, deps);
}
