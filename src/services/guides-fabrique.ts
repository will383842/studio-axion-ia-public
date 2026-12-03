/**
 * GUIDES PDF (lot G5) · les cinq gestes du fondateur pour fabriquer un guide : lire l'état, rédiger avec l'IA, valider après
 * relecture, fabriquer le PDF, rattacher au mot. INERTE : tant que `GUIDES_FABRIQUE_ECRAN` n'est pas exactement « true »,
 * chaque geste refuse (rien n'est lu, écrit ni envoyé). Aucun envoi vers un réseau social ; la liaison mot → guide est créée
 * INACTIVE (l'allumage reste un geste séparé).
 *
 * Le texte qui part au site est TOUJOURS relu dans l'enregistrement du Studio (version validée), jamais pris d'un client ;
 * l'empreinte est recalculée avec `guide-contenu.ts`. Une version n'est « fabriquée » que sur un 201 ou un 200 `{ok:true}` du site.
 * Le chemin du PDF est DÉRIVÉ ici (`guides-reseau/<code>/v<version>.pdf`) : le site ne le renvoie pas.
 * Dépendances injectables (essais sans base ni réseau). La session est exigée par les actions serveur avant d'arriver ici.
 * Argent (0a phase 2) : « Rédiger avec l'IA » passe par le chemin gardé des appels Claude (limite du mois, réservation,
 * dépense enregistrée : voir `guides-redaction.ts`) ; un refus de la garde s'affiche avec une phrase claire, rien n'est payé.
 */
import "server-only";
import {
  PREFIXE_PARAM_FABRIQUE,
  cheminPdfDuGuide,
  codeGuideDuMot,
  controlerRelectureTout,
  corpsContenuGuide,
  guidesFabriqueActif,
} from "@/domaine/guides-pdf/guide-fabrique";
import { empreinteGuide, estGuideV2, lireContenuGuide, type ContenuGuide, type ContenuGuideTout } from "@/domaine/guides-pdf/guide-contenu";
import { controlerGuideComplet } from "@/domaine/guides-pdf/controles-guide";
import type { ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import { projeterGuideV2EnV1 } from "@/domaine/guides-pdf/controles-guide-v2";
import type { OrigineLancement } from "./budget-mensuel";
import { guidesRedactionActif, MODELE_REDACTION_GUIDE, MODELE_RELECTURE_V2, MAX_TOKENS_REDACTION_V2, PREFIXE_PARAM_REDACTION, STATUT_A_VALIDER, STATUT_VALIDE, choisirCleClaudeRedaction, identifiantMot, redigerBrouillonGuide, type ResultatRedaction, type VersionBrouillon } from "./guides-redaction";
import { relireGuide, type DepsRelectureGuide } from "@/domaine/guides-pdf/relecture-guide";
import { PREFIXE_PARAM_RELECTURE, MAX_ESSAIS_RELECTURE, RAISON_RELECTURE_IMPOSSIBLE, attenteEnCours, calculerPastille, lireAttenteRelecture, guidesRelectureAutoActive, lireEtatRelecture, VARIABLE_LIEN_PDF, type EtatRelectureAuto, type PastilleGuide } from "@/domaine/guides-pdf/pastille-guide";
import { appelerClaudeRedaction } from "@/fournisseurs/claude/appel-redaction";

import { envoyerContenuGuide, type ResultatEnvoiContenu } from "./guides-fabrique-site";
import { PARAM_CIBLES_MIROIR, creerElementCatalogue, delierMot, lireCiblesSite, type ResultatCreation, type ResultatEcriture } from "./cibles-site";
import { motVersSite, type LiaisonMot } from "@/domaine/guide-reseau/cibles-contrat";
import type { CorpsContenuGuide } from "@/domaine/guides-pdf/guide-fabrique";

type Env = Record<string, string | undefined>;

export interface DepsFabrique {
  env?: Env;
  lireParametre: (id: string) => Promise<unknown>;
  ecrireParametre: (id: string, valeur: unknown) => Promise<void>;
  journaliser: (type: string, message: string) => Promise<void>;
  maintenant: () => string;
  rediger: (mot: string) => Promise<ResultatRedaction>;
  envoyer: (corps: CorpsContenuGuide) => Promise<ResultatEnvoiContenu>;
  creerElement: (o: { titre: string; cheminPdf: string; code: string }) => Promise<ResultatCreation>;
  /** Liaisons du site, lues À NEUF (jamais la copie) ; `null` si le site n'a pas pu être lu. */
  lireLiaisons: () => Promise<LiaisonMot[] | null>;
  /** Écrit la ligne mot → guide avec `actif: false`. */
  lierInactif: (o: { mot: string; codeCible: string }) => Promise<ResultatEcriture>;
  /** Appels Claude de la relecture automatique (T11 PR3) ; absents : aucune relecture. */
  relecture?: DepsRelectureGuide;
  /** Identifiants des mots qui ont une rédaction (pour l'étape de la boucle). */
  listerIdsRedaction?: () => Promise<string[]>;
  /** Mots distincts de la vue des mots (rédaction automatique, S4) ; absent : aucun mot. */
  listerMots?: () => Promise<string[]>;
  /** Alerte « Guide du mot à revoir » (cloche, lien /mots) ; absent : aucune alerte. */
  alerter?: (o: { mot: string }) => Promise<void>;
  /** Alerte unique « rédaction automatique en attente » (refus de la garde d'argent) ; absent : aucune alerte. */
  alerterArgent?: (o: { mot: string; raison: string }) => Promise<void>;
}

async function depsReelles(origine: OrigineLancement = "studio"): Promise<DepsFabrique> {
  const commun = await import("./_commun");
  return {
    lireParametre: async (id) => (await commun.depots().parametres.obtenir(id))?.valeur ?? null,
    ecrireParametre: commun.ecrireParametre,
    journaliser: (type, message) => commun.journaliser(type, message),
    maintenant: commun.maintenant,
    rediger: (mot) => redigerBrouillonGuide(mot),
    envoyer: (corps) => envoyerContenuGuide({ corps }),
    creerElement: (o) => creerElementCatalogue({ type: "guide", ...o }),
    lireLiaisons: async () => {
      // La copie du site peut avoir jusqu'à 10 min : on la marque « à relire » pour lire le site lui-même.
      const copie = await commun.depots().parametres.obtenir(PARAM_CIBLES_MIROIR);
      if (copie && typeof copie.valeur === "object" && copie.valeur !== null) await commun.ecrireParametre(PARAM_CIBLES_MIROIR, { ...(copie.valeur as object), aRelire: true });
      const c = await lireCiblesSite();
      return c && !c.depuisCopie ? c.liaisons : null;
    },
    // « delierMot » écrit la ligne avec actif=false : c'est exactement une liaison inactive.
    lierInactif: (o) => delierMot({ mot: o.mot, reseau: "tous", codeCible: o.codeCible }),
    relecture: depsRelectureReelles(origine),
    // Mots récents d'abord (modifieLe décroissant) ; un mot mis en pause automatiquement est écarté. Un mot « pause »
    // (posé, pas encore activé) reste pris : c'est l'état d'un nouveau mot.
    listerMots: async () => {
      const { lireVueMots } = await import("./mots-service");
      const lignes = (await lireVueMots()).lignes.filter((l) => l.etat !== "pause_auto");
      return lignes.sort((a, b) => String(b.modifieLe ?? "").localeCompare(String(a.modifieLe ?? ""))).map((l) => l.mot);
    },
    alerterArgent: async ({ mot, raison }) => {
      const { creerNotification } = await import("./notifications");
      await creerNotification({ type: "echec", titre: "Rédaction automatique des guides en attente", message: `Le guide du mot « ${mot} » n'a pas pu être rédigé (${raison}) : la rédaction automatique est en pause.`, lien: "/mots" }, { cloche: true });
    },
    alerter: async ({ mot }) => {
      const { creerNotification } = await import("./notifications");
      await creerNotification({ type: "echec", titre: "Guide du mot à revoir", message: `Le guide du mot « ${mot} » demande une révision.`, lien: "/mots" }, { cloche: true });
    },
    listerIdsRedaction: async () => (await commun.depots().parametres.lister((x) => x.id.startsWith(PREFIXE_PARAM_REDACTION))).map((x) => x.id.slice(PREFIXE_PARAM_REDACTION.length)),
  };
}

/** Relecteur et réécriture = le MÊME appel gardé que la rédaction (plafond du mois, crédits et rotation des clés inchangés). */
export function depsRelectureReelles(origine: OrigineLancement): DepsRelectureGuide {
  const appel = async (consigne: string, contenu: string, maxTokens: number, modele: string = MODELE_REDACTION_GUIDE): Promise<string> => {
    const cle = await choisirCleClaudeRedaction();
    if (!cle) throw new Error("cle_absente");
    const r = await appelerClaudeRedaction(
      { modele, maxTokens, effort: "medium", systeme: [{ texte: consigne }], messages: [{ role: "user", contenu }], json: true },
      cle,
      origine,
    );
    return r.texte;
  };
  return {
    // Guide livre (v2) : relecteur Opus et réécriture à 24 000 jetons ; v1 strictement inchangé (modèle de rédaction, 2 000 et 8 000).
    relire: ({ consigne, guide, format }) => (format === "v2" ? appel(consigne, guide, 4000, MODELE_RELECTURE_V2) : appel(consigne, guide, 2000)),
    reecrire: ({ consigne, guide, defauts, format }) => appel(consigne, `Guide à corriger :\n${guide}\n\nDéfauts à corriger :\n${defauts.map((x) => `- ${x}`).join("\n")}`, format === "v2" ? MAX_TOKENS_REDACTION_V2 : 8000),
  };
}

export type RaisonRefus =
  | "ecran_eteint" | "mot_invalide" | "indisponible" | "aucun_brouillon" | "version_inconnue" | "pas_la_derniere" | "deja_valide"
  | "relecture_requise" | "texte_invalide" | "texte_refuse" | "pas_valide" | "texte_modifie" | "deja_fabrique" | "en_cours"
  | "pas_fabrique" | "titre_trop_court" | "deja_rattache" | "mot_deja_en_service" | "liaisons_illisibles" | "site" | "redaction" | "format_livre_requis" | "guide_change";

export type ResultatGeste<T = object> = ({ ok: true; phrase: string } & T) | { ok: false; raison: RaisonRefus; phrase: string; regle?: string };

const PHRASES: Record<Exclude<RaisonRefus, "site" | "redaction">, string> = {
  ecran_eteint: "Cette fonction n'est pas allumée pour le moment.",
  mot_invalide: "Ce mot n'est pas accepté : de 1 à 60 caractères, sans caractère spécial.",
  indisponible: "Le Studio n'a pas pu lire ou enregistrer le guide. Rien n'a été fait : réessayez.",
  aucun_brouillon: "Il n'y a pas encore de brouillon pour ce mot : cliquez d'abord sur « Rédiger avec l'IA ».",
  version_inconnue: "Cette version du guide n'existe pas.",
  pas_la_derniere: "Une version plus récente existe : relisez celle-là.",
  deja_valide: "Cette version est déjà validée.",
  relecture_requise: "Cochez « J'ai tout lu » après avoir relu le guide en entier : rien n'a été validé.",
  format_livre_requis: "Un livre ne se valide pas avec un texte envoyé par l'écran : valide le livre depuis son aperçu. Rien n'a été validé.",
  texte_invalide: "Le texte n'a pas la bonne forme (titre, sections, paragraphes) ou contient un caractère interdit : rien n'a été validé.",
  texte_refuse: "Le texte contient un mot ou une promesse que nous n'employons jamais : rien n'a été validé. Corrigez-le.",
  pas_valide: "Validez d'abord le guide après relecture.",
  texte_modifie: "Le texte enregistré ne correspond plus à son empreinte : validez-le de nouveau.",
  deja_fabrique: "Cette version est déjà fabriquée.",
  en_cours: "Un geste est déjà en cours pour ce mot : patientez.",
  pas_fabrique: "Fabriquez d'abord le PDF.",
  mot_deja_en_service: "Ce mot envoie déjà un guide en service : rien n'a été écrit. Désactivez d'abord ce guide si vous voulez le remplacer.",
  liaisons_illisibles: "Le Studio n'a pas pu lire les liaisons actuelles du site : rien n'a été écrit. Réessayez dans un moment.",
  titre_trop_court: "Le titre du guide est trop court pour le catalogue (3 caractères au moins).",
  deja_rattache: "Ce guide est déjà rattaché au mot.",
  guide_change: "Le guide a changé depuis que vous l'avez ouvert : rechargez-le, relisez-le, puis validez-le. Rien n'a été validé.",
};
const refus = (raison: Exclude<RaisonRefus, "site" | "redaction">, regle?: string): ResultatGeste<never> => ({ ok: false, raison, phrase: PHRASES[raison], ...(regle ? { regle } : {}) });

const PHRASES_REDACTION: Record<string, string> = {
  interrupteur_eteint: "La rédaction avec l'IA n'est pas allumée pour le moment. Rien n'a été fait.",
  mot_invalide: PHRASES.mot_invalide,
  cle_absente: "Aucune clé Claude n'est disponible : rien n'a été rédigé.",
  panne_claude: "Claude n'a pas répondu. Rien n'a été enregistré : réessayez.",
  reponse_illisible: "La réponse de Claude n'était pas utilisable. Rien n'a été enregistré : réessayez.",
  texte_refuse: "Le brouillon contenait un mot ou une promesse interdits : il a été écarté. Réessayez.",
  enregistrement_echec: "Le brouillon n'a pas pu être enregistré : réessayez.",
  dependances_indisponibles: "Le Studio n'est pas prêt pour cela : réessayez plus tard.",
  trop_de_versions: "Il y a déjà trop de versions pour ce mot.",
  plafond_atteint: "La limite Claude du mois est atteinte : rien n'a été rédigé ni payé. Relevez-la dans Réglages pour continuer.",
  credit_insuffisant: "Le crédit Claude ou le budget ne suffit pas : rien n'a été rédigé ni payé.",
  prix_a_confirmer: "Cette rédaction coûte plus que votre seuil de confirmation : rien n'a été rédigé ni payé.",
  claude_indisponible: "Claude n'est pas choisi ou aucun compte n'est prêt : rien n'a été rédigé ni payé.",
};

// Un geste à la fois par mot (en mémoire : un redémarrage repart libre). Évite deux appels payés ou deux rendus simultanés.
const enCours = new Set<string>();
const OCCUPE = Symbol("occupe");
async function exclusif<T>(id: string, f: () => Promise<T>): Promise<T | typeof OCCUPE> {
  if (enCours.has(id)) return OCCUPE;
  enCours.add(id);
  try {
    return await f();
  } finally {
    enCours.delete(id);
  }
}

interface EtatFabrique {
  version: number;
  sha256Texte: string;
  code: string;
  cheminPdf: string | null;
  pages: number | null;
  fabriqueLe: string;
  rattacheLe?: string;
}

const lireVersions = (v: unknown): VersionBrouillon[] => (Array.isArray((v as { versions?: unknown } | null)?.versions) ? (v as { versions: VersionBrouillon[] }).versions : []);
function lireEtat(v: unknown): EtatFabrique | null {
  const o = v as Partial<EtatFabrique> | null;
  return o && typeof o === "object" && typeof o.version === "number" && typeof o.sha256Texte === "string" && typeof o.code === "string" ? (o as EtatFabrique) : null;
}
const derniereValidee = (vs: VersionBrouillon[]) => vs.filter((v) => v.statut === STATUT_VALIDE).sort((a, b) => b.version - a.version)[0] ?? null;

async function journaliser(d: DepsFabrique, type: string, message: string): Promise<void> {
  try {
    await d.journaliser(type, message);
  } catch {
    /* le journal ne fait jamais échouer un geste */
  }
}

/** Charge les dépendances et l'identifiant du mot, après avoir vérifié l'interrupteur. */
async function preparer(mot: string, deps?: DepsFabrique): Promise<{ d: DepsFabrique; id: string } | ResultatGeste<never>> {
  if (!guidesFabriqueActif(deps?.env ?? process.env)) return refus("ecran_eteint");
  let d: DepsFabrique;
  try {
    d = deps ?? (await depsReelles());
  } catch {
    return refus("indisponible");
  }
  const id = identifiantMot(mot);
  return id ? { d, id } : refus("mot_invalide");
}
const estRefus = (x: unknown): x is ResultatGeste<never> => typeof x === "object" && x !== null && "ok" in x && (x as { ok: unknown }).ok === false && "raison" in x;

export interface VueGuideMot {
  derniere: { version: number; statut: string; contenu: ContenuGuide } | null;
  /** Le livre (schéma v2) de la dernière version, pour l'aperçu en lecture seule ; `empreinte` = celle du texte affiché. */
  livre?: { version: number; empreinte: string; contenu: ContenuGuideV2 } | null;
  nbVersions: number;
  fabrique: { version: number; cheminPdf: string | null; pages: number | null; rattache: boolean } | null;
}

/** Le livre exposé à l'aperçu : relu par le schéma (liens https, etc.) ; illisible = pas de livre. */
function livreExposable(der: VersionBrouillon | undefined): VueGuideMot["livre"] {
  if (!der || !estGuideV2(der.contenu)) return null;
  const l = lireContenuGuide(der.contenu);
  return l.ok && l.version === 2 ? { version: der.version, empreinte: empreinteGuide(l.contenu), contenu: l.contenu } : null;
}

/** Geste 1 : l'état du guide d'un mot (dernière version, PDF fabriqué, rattachement). Lecture seule. */
export async function lireGuideDuMot(mot: string, deps?: DepsFabrique): Promise<ResultatGeste<{ vue: VueGuideMot }>> {
  const p = await preparer(mot, deps);
  if (estRefus(p)) return p;
  try {
    const vs = lireVersions(await p.d.lireParametre(PREFIXE_PARAM_REDACTION + p.id)).sort((a, b) => a.version - b.version);
    const etat = lireEtat(await p.d.lireParametre(PREFIXE_PARAM_FABRIQUE + p.id));
    const der = vs[vs.length - 1];
    return {
      ok: true,
      phrase: "",
      vue: {
        derniere: der ? { version: der.version, statut: der.statut, contenu: estGuideV2(der.contenu) ? projeterGuideV2EnV1(der.contenu) : der.contenu } : null,
        livre: livreExposable(der),
        nbVersions: vs.length,
        fabrique: etat ? { version: etat.version, cheminPdf: etat.cheminPdf, pages: etat.pages, rattache: !!etat.rattacheLe } : null,
      },
    };
  } catch {
    return refus("indisponible");
  }
}

/** Geste 2 : « Rédiger avec l'IA » → brouillon « À valider ». Un appel par geste, un geste à la fois par mot. */
export async function redigerGuide(mot: string, deps?: DepsFabrique): Promise<ResultatGeste<{ version: number }>> {
  const p = await preparer(mot, deps);
  if (estRefus(p)) return p;
  const r = await exclusif(p.id, () => p.d.rediger(mot));
  if (r === OCCUPE) return refus("en_cours");
  if (!r.ok) return { ok: false, raison: "redaction", phrase: PHRASES_REDACTION[r.raison] ?? PHRASES.indisponible, ...(r.regle ? { regle: r.regle } : {}) };
  // T11 PR3 : interrupteur allumé, le brouillon est relu tout seul ; éteint, rien ne change (relecture par une personne).
  if (guidesRelectureAutoActive(p.d.env ?? process.env)) {
    const issue = await relireId(p);
    if (issue === "valide") return { ok: true, version: r.version, phrase: `Brouillon n° ${r.version} relu automatiquement : le guide est validé et envoyé au site pour fabriquer le PDF.` };
    if (issue === "alerte") return { ok: true, version: r.version, phrase: `Brouillon n° ${r.version} rédigé, mais la relecture automatique demande une révision : le guide n'est pas envoyé (voir « À revoir »).` };
  }
  return { ok: true, version: r.version, phrase: `Brouillon n° ${r.version} prêt. Relisez-le en entier avant de le valider.` };
}

/** Geste 3 : « Valider » le texte relu (éventuellement corrigé). Exige « j'ai tout lu » et la dernière version « À valider ». */
export async function validerGuide(o: { mot: string; version: number; contenu?: unknown; empreinte?: string; toutLu: boolean }, deps?: DepsFabrique): Promise<ResultatGeste<{ empreinte: string }>> {
  const p = await preparer(o.mot, deps);
  if (estRefus(p)) return p;
  if (o.toutLu !== true) return refus("relecture_requise");
  if (o.empreinte !== undefined) return validerLivreParEmpreinte(p, { version: o.version, empreinte: o.empreinte });
  // Un livre (v2) ne se valide JAMAIS avec un texte envoyé : seul validerLivreParEmpreinte (brouillon stocké + empreinte) le peut.
  const brut = o.contenu as { schema?: unknown } | null | undefined;
  if (typeof brut === "object" && brut !== null && "schema" in brut) return refus("format_livre_requis");
  const c = controlerRelectureTout(o.contenu);
  if (!c.ok) return refus(c.raison, c.regle);
  if (estGuideV2(c.contenu)) return refus("format_livre_requis");
  const r = await exclusif(p.id, async (): Promise<ResultatGeste<{ empreinte: string }>> => {
    try {
      const cle = PREFIXE_PARAM_REDACTION + p.id;
      const vs = lireVersions(await p.d.lireParametre(cle)).map((v) => ({ ...v }));
      if (!vs.length) return refus("aucun_brouillon");
      const cible = vs.find((v) => v.version === o.version);
      if (!cible) return refus("version_inconnue");
      if (cible.version !== Math.max(...vs.map((v) => v.version))) return refus("pas_la_derniere");
      if (cible.statut !== STATUT_A_VALIDER) return refus("deja_valide");
      // Brouillon stocké v2 : jamais validé par un texte envoyé (la projection v1 montrée à l'écran n'est pas le livre).
      if (estGuideV2(cible.contenu)) return refus("format_livre_requis");
      cible.contenu = c.contenu;
      cible.empreinte = c.empreinte;
      cible.statut = STATUT_VALIDE;
      (cible as VersionBrouillon & { valideLe?: string }).valideLe = p.d.maintenant();
      await p.d.ecrireParametre(cle, { versions: vs });
      await journaliser(p.d, "guide_valide", `version=${cible.version} empreinte=${c.empreinte.slice(0, 12)}`);
      return { ok: true, empreinte: c.empreinte, phrase: "Guide validé. Rien n'est encore fabriqué ni envoyé." };
    } catch {
      return refus("indisponible");
    }
  });
  return r === OCCUPE ? refus("en_cours") : r;
}

/**
 * Valide un livre v2 en lecture seule : le client n'envoie que l'empreinte du texte qu'il affiche. Le serveur valide le brouillon
 * STOCKÉ, et seulement si son empreinte (recalculée) est identique ; sinon « le guide a changé, rechargez ».
 */
async function validerLivreParEmpreinte(p: { d: DepsFabrique; id: string }, o: { version: number; empreinte: string }): Promise<ResultatGeste<{ empreinte: string }>> {
  const r = await exclusif(p.id, async (): Promise<ResultatGeste<{ empreinte: string }>> => {
    try {
      const cle = PREFIXE_PARAM_REDACTION + p.id;
      const vs = lireVersions(await p.d.lireParametre(cle)).map((v) => ({ ...v }));
      if (!vs.length) return refus("aucun_brouillon");
      const cible = vs.find((v) => v.version === o.version);
      if (!cible) return refus("version_inconnue");
      if (cible.version !== Math.max(...vs.map((v) => v.version))) return refus("pas_la_derniere");
      if (cible.statut !== STATUT_A_VALIDER) return refus("deja_valide");
      if (!estGuideV2(cible.contenu as ContenuGuideTout)) return refus("texte_invalide");
      const c = controlerRelectureTout(cible.contenu);
      if (!c.ok) return refus(c.raison, c.regle);
      if (!estGuideV2(c.contenu) || controlerGuideComplet(c.contenu).defauts.length > 0) return refus("texte_invalide");
      if (typeof o.empreinte !== "string" || c.empreinte !== o.empreinte) return refus("guide_change");
      cible.contenu = c.contenu;
      cible.empreinte = c.empreinte;
      cible.statut = STATUT_VALIDE;
      (cible as VersionBrouillon & { valideLe?: string }).valideLe = p.d.maintenant();
      await p.d.ecrireParametre(cle, { versions: vs });
      await journaliser(p.d, "guide_valide", `version=${cible.version} empreinte=${c.empreinte.slice(0, 12)}`);
      return { ok: true, empreinte: c.empreinte, phrase: "Guide validé. Rien n'est encore fabriqué ni envoyé." };
    } catch {
      return refus("indisponible");
    }
  });
  return r === OCCUPE ? refus("en_cours") : r;
}

/** Geste 4 : « Fabriquer le PDF » = envoi du texte validé à la route signée du site. « Fabriqué » sur un 201 ou un 200 `{ok:true}`. */
export async function fabriquerPdf(o: { mot: string }, deps?: DepsFabrique): Promise<ResultatGeste<{ cheminPdf: string | null; pages: number | null }>> {
  const p = await preparer(o.mot, deps);
  if (estRefus(p)) return p;
  return fabriquerId(p);
}

async function fabriquerId(p: { d: DepsFabrique; id: string }): Promise<ResultatGeste<{ cheminPdf: string | null; pages: number | null }>> {
  const r = await exclusif(p.id, async (): Promise<ResultatGeste<{ cheminPdf: string | null; pages: number | null }>> => {
    let valide: VersionBrouillon | null;
    let etat: EtatFabrique | null;
    try {
      valide = derniereValidee(lireVersions(await p.d.lireParametre(PREFIXE_PARAM_REDACTION + p.id)));
      etat = lireEtat(await p.d.lireParametre(PREFIXE_PARAM_FABRIQUE + p.id));
    } catch {
      return refus("indisponible");
    }
    if (!valide) return refus("pas_valide");
    // Le texte vient de l'enregistrement du Studio ; l'empreinte est recalculée, jamais crue sur parole.
    const c = controlerRelectureTout(valide.contenu);
    if (!c.ok || empreinteGuide(c.contenu) !== valide.empreinte) return refus("texte_modifie");
    if (etat && etat.version === valide.version && etat.sha256Texte === valide.empreinte) return refus("deja_fabrique");
    const code = codeGuideDuMot(p.id);
    const chemin = cheminPdfDuGuide(code, valide.version);
    if (chemin === null) return refus("indisponible");
    const r = await p.d.envoyer(corpsContenuGuide(code, valide.version, c.contenu));
    if (r.issue !== "fabrique") {
      await journaliser(p.d, "guide_fabrication_refusee", `issue=${r.issue} version=${valide.version}`);
      return { ok: false, raison: "site", phrase: r.phrase };
    }
    try {
      await p.d.ecrireParametre(PREFIXE_PARAM_FABRIQUE + p.id, { version: valide.version, sha256Texte: valide.empreinte, code, cheminPdf: chemin, pages: r.pages, fabriqueLe: p.d.maintenant() } satisfies EtatFabrique);
    } catch {
      return { ok: false, raison: "indisponible", phrase: "Le PDF a été fabriqué par le site, mais le Studio n'a pas pu le noter : refaites « Fabriquer le PDF » (il ne sera pas fabriqué deux fois)." };
    }
    await journaliser(p.d, "guide_fabrique", `version=${valide.version} empreinte=${valide.empreinte.slice(0, 12)}`);
    return { ok: true, cheminPdf: chemin, pages: r.pages, phrase: "PDF fabriqué. Vérifiez l'aperçu avant de le rattacher au mot." };
  });
  return r === OCCUPE ? refus("en_cours") : r;
}

/** Geste 5 : « Rattacher au mot » = ajout au catalogue du site + liaison mot → guide INACTIVE. N'allume rien. */
export async function rattacherGuide(o: { mot: string }, deps?: DepsFabrique): Promise<ResultatGeste<object>> {
  const p = await preparer(o.mot, deps);
  if (estRefus(p)) return p;
  const r = await exclusif(p.id, async (): Promise<ResultatGeste<object>> => {
    let etat: EtatFabrique | null;
    let valide: VersionBrouillon | null;
    try {
      etat = lireEtat(await p.d.lireParametre(PREFIXE_PARAM_FABRIQUE + p.id));
      valide = derniereValidee(lireVersions(await p.d.lireParametre(PREFIXE_PARAM_REDACTION + p.id)));
    } catch {
      return refus("indisponible");
    }
    if (!etat || !valide || etat.version !== valide.version || etat.sha256Texte !== valide.empreinte) return refus("pas_fabrique");
    if (etat.rattacheLe) return refus("deja_rattache");
    if (valide.contenu.titre.length < 3) return refus("titre_trop_court");
    const chemin = cheminPdfDuGuide(etat.code, etat.version);
    if (chemin === null) return refus("indisponible");
    // La liaison (mot, « tous ») du site est REMPLACÉE par l'écriture : on lit l'existante avant de rien écrire.
    const motSite = motVersSite(o.mot);
    if (motSite === null) return refus("mot_invalide");
    let liaisons: LiaisonMot[] | null;
    try {
      liaisons = await p.d.lireLiaisons();
    } catch {
      liaisons = null;
    }
    if (liaisons === null) return refus("liaisons_illisibles");
    if (liaisons.some((l) => l.mot === motSite && l.reseau === "tous" && l.actif)) return refus("mot_deja_en_service");
    // Même code qu'à la fabrication : rejouer ne crée jamais un second élément.
    const cree = await p.d.creerElement({ titre: valide.contenu.titre, cheminPdf: chemin, code: etat.code });
    if (!cree.ok) return { ok: false, raison: "site", phrase: cree.phrase };
    const lie = await p.d.lierInactif({ mot: o.mot.trim(), codeCible: etat.code });
    if (!lie.ok) return { ok: false, raison: "site", phrase: `Le guide est au catalogue, mais la liaison avec le mot n'a pas été faite. ${lie.phrase}` };
    try {
      await p.d.ecrireParametre(PREFIXE_PARAM_FABRIQUE + p.id, { ...etat, rattacheLe: p.d.maintenant() });
    } catch {
      return refus("indisponible");
    }
    await journaliser(p.d, "guide_rattache", `version=${etat.version} inactif`);
    return { ok: true, phrase: "Guide rattaché au mot, sans l'allumer : la fiche du catalogue est créée active (le site refuse de lier un mot à une fiche inactive), mais la liaison mot → guide est inactive. L'allumage reste un geste séparé." };
  });
  return r === OCCUPE ? refus("en_cours") : r;
}

// ---------------------------------------------------------------------------------------------------------------------
// T11 PR3 · relecture automatique : rédaction → relecture IA → (valide) fabrication du PDF | (alerte) guide bloqué + raisons.
// ---------------------------------------------------------------------------------------------------------------------

export type IssueRelecture = "interrupteur_eteint" | "indisponible" | "rien_a_relire" | "deja_relu" | "en_attente" | "en_cours" | "valide" | "alerte";

/**
 * Relit la DERNIÈRE version « À valider » d'un mot. Éteint (interrupteur) : aucun appel, rien d'écrit. Une version déjà jugée
 * (même numéro, même empreinte) n'est jamais relue. Un seul passage à la fois par mot (même verrou que les cinq gestes).
 * « valide » : la version passe « Validé » et part à la fabrication du PDF (étape existante). « alerte » : rien ne part,
 * les raisons sont gardées dans `guides.relecture.<mot>`. Ne lève jamais.
 */
export async function relireId(p: { d: DepsFabrique; id: string }): Promise<IssueRelecture> {
  try {
    const env = p.d.env ?? process.env;
    if (!guidesRelectureAutoActive(env) || !guidesFabriqueActif(env) || !guidesRedactionActif(env)) return "interrupteur_eteint";
    const rel = p.d.relecture;
    if (!rel) return "indisponible";
    const r = await exclusif(p.id, async (): Promise<IssueRelecture> => {
      const cle = PREFIXE_PARAM_REDACTION + p.id;
      const vs = lireVersions(await p.d.lireParametre(cle)).map((v) => ({ ...v }));
      const der = vs.sort((a, b) => a.version - b.version)[vs.length - 1];
      if (!der || der.statut !== STATUT_A_VALIDER) return "rien_a_relire";
      const brut = await p.d.lireParametre(PREFIXE_PARAM_RELECTURE + p.id);
      const deja = lireEtatRelecture(brut);
      if (deja && deja.version === der.version && deja.empreinte === der.empreinte) return "deja_relu";
      const attente = lireAttenteRelecture(brut);
      const memeVersion = attente && attente.version === der.version && attente.empreinte === der.empreinte ? attente : null;
      if (memeVersion && attenteEnCours(memeVersion.essais, memeVersion.dernierEssai, p.d.maintenant())) return "en_attente";
      const verdict = await relireGuide(der.contenu, rel);
      // Appel indisponible (refus d'argent, plafond, clé absente, panne) : AUCUN verdict ; on garde une entrée d'attente
      // (jamais lue comme un jugement) pour ne pas retenter avant le délai ; au-delà de 5 essais, alerte lisible.
      if (verdict.etat === "indisponible") {
        const essais = (memeVersion?.essais ?? 0) + 1;
        if (essais > MAX_ESSAIS_RELECTURE) {
          await p.d.ecrireParametre(PREFIXE_PARAM_RELECTURE + p.id, { version: der.version, empreinte: der.empreinte, etat: "alerte", raisons: [RAISON_RELECTURE_IMPOSSIBLE], relueLe: p.d.maintenant() } satisfies EtatRelectureAuto);
          await journaliser(p.d, "guide_relecture_alerte", `version=${der.version} essais=${essais}`);
          return "alerte";
        }
        await p.d.ecrireParametre(PREFIXE_PARAM_RELECTURE + p.id, { version: der.version, empreinte: der.empreinte, essais, dernierEssai: p.d.maintenant() });
        return "indisponible";
      }
      const note = (etat: EtatRelectureAuto["etat"], raisons: string[]): EtatRelectureAuto => ({ version: der.version, empreinte: der.empreinte, etat, raisons, relueLe: p.d.maintenant() });
      if (verdict.etat === "alerte") {
        await p.d.ecrireParametre(PREFIXE_PARAM_RELECTURE + p.id, note("alerte", verdict.raisons));
        await journaliser(p.d, "guide_relecture_alerte", `version=${der.version} raisons=${verdict.raisons.length}`);
        return "alerte";
      }
      // Même contrôle que la validation par une personne : le texte (éventuellement réécrit) doit passer.
      // Format livre : contrôles complets du livre (controlerGuideComplet), jamais le contrôle v1 qui refuserait tout guide v2.
      const c = controlerRelectureTout(verdict.contenu);
      if (!c.ok || !controlerGuideComplet(c.contenu).ok) {
        await p.d.ecrireParametre(PREFIXE_PARAM_RELECTURE + p.id, note("alerte", ["Le texte ne respecte pas une règle du Studio."]));
        await journaliser(p.d, "guide_relecture_alerte", `version=${der.version} regle=${c.ok ? "controles-guide" : (c.regle ?? c.raison)}`);
        return "alerte";
      }
      der.contenu = c.contenu;
      der.empreinte = c.empreinte;
      der.statut = STATUT_VALIDE;
      (der as VersionBrouillon & { valideLe?: string; valideAuto?: boolean }).valideLe = p.d.maintenant();
      (der as VersionBrouillon & { valideAuto?: boolean }).valideAuto = true;
      await p.d.ecrireParametre(cle, { versions: vs });
      await p.d.ecrireParametre(PREFIXE_PARAM_RELECTURE + p.id, note("valide", []));
      await journaliser(p.d, "guide_relecture_valide", `version=${der.version} empreinte=${c.empreinte.slice(0, 12)} reecritures=${verdict.reecritures}`);
      return "valide";
    });
    if (r === OCCUPE) return "en_cours";
    // Verrou rendu : étape suivante existante (fabrication par le site). Un échec ici n'annule pas la validation ; la boucle reprendra.
    if (r === "valide") await fabriquerId(p).catch(() => undefined);
    return r;
  } catch {
    return "indisponible";
  }
}

const MAX_GUIDES_PAR_PASSAGE = 3;

/**
 * Étape de la boucle de fond : relit au plus 3 guides par passage (brouillons « À valider » pas encore jugés) et reprend la
 * fabrication d'un guide validé automatiquement dont le PDF n'est pas parti. Idempotent, borné, ne lève jamais.
 */
export async function relireGuidesEnAttente(deps?: DepsFabrique): Promise<{ relus: number }> {
  try {
    const env = deps?.env ?? process.env;
    if (!guidesRelectureAutoActive(env) || !guidesFabriqueActif(env) || !guidesRedactionActif(env)) return { relus: 0 };
    const d = deps ?? (await depsReelles("usine")); // boucle de fond = Usine, jamais le geste d'une personne
    const ids = (await d.listerIdsRedaction?.()) ?? [];
    let relus = 0;
    for (const id of ids) {
      if (relus >= MAX_GUIDES_PAR_PASSAGE) break;
      const vs = lireVersions(await d.lireParametre(PREFIXE_PARAM_REDACTION + id)).sort((a, b) => a.version - b.version);
      const der = vs[vs.length - 1];
      if (!der) continue;
      if (der.statut === STATUT_VALIDE) {
        // Validé par la relecture automatique mais PDF jamais parti (arrêt entre les deux) : on reprend la fabrication.
        const rel = lireEtatRelecture(await d.lireParametre(PREFIXE_PARAM_RELECTURE + id));
        const fab = lireEtat(await d.lireParametre(PREFIXE_PARAM_FABRIQUE + id));
        if (rel?.etat === "valide" && rel.version === der.version && !(fab && fab.version === der.version)) {
          // Même attente que la relecture : pas de nouvel appel au site avant le délai, doublé à chaque échec.
          if (attenteEnCours(rel.repriseEssais ?? 1, rel.repriseDernierEssai, d.maintenant())) continue;
          await fabriquerId({ d, id }).catch(() => undefined);
          const fab2 = lireEtat(await d.lireParametre(PREFIXE_PARAM_FABRIQUE + id));
          if (!(fab2 && fab2.version === der.version)) {
            await d.ecrireParametre(PREFIXE_PARAM_RELECTURE + id, { ...rel, repriseEssais: (rel.repriseEssais ?? 0) + 1, repriseDernierEssai: d.maintenant() });
          }
        }
        continue;
      }
      const issue = await relireId({ d, id });
      if (issue === "valide" || issue === "alerte") relus += 1;
      // Un appel IA payé qui échoue touche tous les guides (argent, plafond, clé, panne) : on arrête le passage.
      if (issue === "indisponible") break;
    }
    return { relus };
  } catch {
    return { relus: 0 };
  }
}

/** Pastilles de l'écran des mots : une par mot (lecture seule ; jamais d'exception). */
export async function lirePastillesGuides(mots: readonly string[], deps?: DepsFabrique): Promise<Record<string, PastilleGuide>> {
  const sortie: Record<string, PastilleGuide> = {};
  let d: DepsFabrique | null = null;
  const env = deps?.env ?? process.env;
  try {
    d = deps ?? (await depsReelles());
  } catch {
    d = null;
  }
  for (const mot of mots) {
    const neutre: PastilleGuide = { etat: "preparation", libelle: "En préparation" };
    sortie[mot] = neutre;
    const id = identifiantMot(mot);
    if (!d || !id) continue;
    try {
      const vs = lireVersions(await d.lireParametre(PREFIXE_PARAM_REDACTION + id)).sort((a, b) => a.version - b.version);
      const der = vs[vs.length - 1];
      const fab = lireEtat(await d.lireParametre(PREFIXE_PARAM_FABRIQUE + id));
      const relecture = lireEtatRelecture(await d.lireParametre(PREFIXE_PARAM_RELECTURE + id));
      sortie[mot] = calculerPastille({ derniere: der ? { version: der.version, statut: der.statut } : null, fabrique: fab ? { version: fab.version, cheminPdf: fab.cheminPdf, pages: fab.pages } : null, relecture }, env[VARIABLE_LIEN_PDF]);
    } catch {
      sortie[mot] = neutre;
    }
  }
  return sortie;
}

// ---------------------------------------------------------------------------------------------------------------------
// S4 · rédaction automatique d'un guide pour chaque nouveau mot (un guide par passage, plafond par jour, 3 essais par mot).
// ---------------------------------------------------------------------------------------------------------------------

export const VARIABLE_INTERRUPTEUR_REDACTION_AUTO = "GUIDES_REDACTION_AUTO_ENABLED";
export const VARIABLE_PLAFOND_AUTO_JOUR = "GUIDES_AUTO_PLAFOND_JOUR";
export const PREFIXE_PARAM_AUTO = "guides.auto.";
export const PARAM_AUTO_COMPTEUR = "guides.auto.compteur";
export const PARAM_AUTO_VERROU = "guides.auto.enCours";
export const PARAM_AUTO_DERNIER_PASSAGE = "guides.auto.dernierPassage";
export const PARAM_AUTO_PAUSE = "guides.auto.pause";
export const PASSAGE_AUTO_MS = 10 * 60 * 1000;
export const PLAFOND_AUTO_DEFAUT = 3;
export const MAX_TENTATIVES_AUTO = 3;
export const VERROU_AUTO_MS = 15 * 60 * 1000;
export const ECART_TENTATIVES_AUTO_MS = 24 * 60 * 60 * 1000;
const MOT_EXCLU = "GUIDE";
const PAUSE_ARGENT_COURTE_MS = 6 * 60 * 60 * 1000;
const PAUSE_ARGENT_LONGUE_MS = 24 * 60 * 60 * 1000;

/** Fin de la pause après un refus de la garde d'argent : début du mois suivant (plafond), 6 h (panne Claude), sinon le lendemain. */
function finPauseArgent(raison: string, t: number): string {
  if (raison === "plafond_atteint") {
    const [a, m] = jourDeParis(new Date(t).toISOString()).split("-").map(Number);
    return new Date(Date.UTC(a, m, 1, 3)).toISOString(); // mois suivant, 3 h UTC (4 h ou 5 h à Paris)
  }
  return new Date(t + (raison === "claude_indisponible" ? PAUSE_ARGENT_COURTE_MS : PAUSE_ARGENT_LONGUE_MS)).toISOString();
}
const RAISONS_ARGENT_AUTO = new Set(["cle_absente", "plafond_atteint", "credit_insuffisant", "prix_a_confirmer", "claude_indisponible", "interrupteur_eteint"]);

/** Seul le texte exact « true » allume. */
export function guidesRedactionAutoActive(env: Env = process.env): boolean {
  const v = env[VARIABLE_INTERRUPTEUR_REDACTION_AUTO];
  return typeof v === "string" && v === "true";
}

/** Entier de 0 à 10 ; toute autre valeur (vide, texte, négatif, décimal, > 10) donne 3. */
export function plafondAutoParJour(env: Env = process.env): number {
  const v = env[VARIABLE_PLAFOND_AUTO_JOUR];
  return typeof v === "string" && /^(0|[1-9]|10)$/.test(v) ? Number(v) : PLAFOND_AUTO_DEFAUT;
}

const jourDeParis = (iso: string): string => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/**
 * Étape de la boucle : rédige UN guide pour un mot qui n'en a pas encore. Éteint (interrupteur, rédaction ou écran) : aucun
 * appel, rien d'écrit. Le suivi du mot est écrit AVANT l'appel ; un refus de la garde d'argent ne compte pas comme tentative
 * et arrête le passage. L'appel passe par `redigerGuide` (relecture automatique comprise). Ne lève jamais.
 */
export async function redigerGuidesManquants(deps?: DepsFabrique): Promise<{ appels: number }> {
  const rien = { appels: 0 };
  let d: DepsFabrique | null = null;
  let verrouPris = false;
  try {
    const env = deps?.env ?? process.env;
    if (!guidesRedactionAutoActive(env) || !guidesRedactionActif(env) || !guidesFabriqueActif(env)) return rien;
    const plafond = plafondAutoParJour(env);
    if (plafond === 0) return rien;
    d = deps ?? (await depsReelles("usine"));
    const maintenant = d.maintenant();
    const t = Date.parse(maintenant);
    // Verrou : un passage plus récent que 15 min est peut-être encore en cours.
    const verrou = objet(await d.lireParametre(PARAM_AUTO_VERROU));
    if (typeof verrou.id === "string" && verrou.id !== "" && typeof verrou.depuis === "string" && t - Date.parse(verrou.depuis) < VERROU_AUTO_MS) return rien;
    // Pause après un refus de la garde d'argent : on sort sans rien lire ni écrire tant qu'elle court.
    const pause = objet(await d.lireParametre(PARAM_AUTO_PAUSE));
    if (typeof pause.jusqua === "string" && pause.jusqua !== "" && t < Date.parse(pause.jusqua)) return rien;
    // Cadence propre au passage : au plus un toutes les 10 min (la boucle tourne toutes les 5 s).
    const dernierPassage = objet(await d.lireParametre(PARAM_AUTO_DERNIER_PASSAGE));
    if (typeof dernierPassage.le === "string" && t - Date.parse(dernierPassage.le) < PASSAGE_AUTO_MS) return rien;
    await d.ecrireParametre(PARAM_AUTO_DERNIER_PASSAGE, { le: maintenant });
    const jour = jourDeParis(maintenant);
    const compteur = objet(await d.lireParametre(PARAM_AUTO_COMPTEUR));
    const dejaAujourdhui = compteur.jour === jour && typeof compteur.n === "number" ? compteur.n : 0;
    if (dejaAujourdhui >= plafond) return rien;

    const mots = (await d.listerMots?.()) ?? [];
    if (!mots.length) return rien;
    let liaisons: Awaited<ReturnType<DepsFabrique["lireLiaisons"]>> | undefined; // lues au plus une fois, et seulement si un mot passe les filtres gratuits
    let choisi: { mot: string; id: string; tentatives: number; derniere?: string } | null = null;
    const vus = new Set<string>();
    for (const mot of mots) {
      const id = identifiantMot(mot);
      if (!id || vus.has(id)) continue;
      vus.add(id);
      if (mot.trim().toUpperCase() === MOT_EXCLU) continue;
      if (lireVersions(await d.lireParametre(PREFIXE_PARAM_REDACTION + id)).length > 0) continue;
      const suivi = objet(await d.lireParametre(PREFIXE_PARAM_AUTO + id));
      const tentatives = typeof suivi.tentatives === "number" ? suivi.tentatives : 0;
      const derniere = typeof suivi.derniere === "string" ? suivi.derniere : undefined;
      if (tentatives >= MAX_TENTATIVES_AUTO) continue;
      if (derniere && t - Date.parse(derniere) < ECART_TENTATIVES_AUTO_MS) continue;
      const motSite = motVersSite(mot);
      if (motSite !== null) {
        if (liaisons === undefined) liaisons = await d.lireLiaisons();
        if (liaisons === null) return rien; // site illisible : on ne devine pas
        if (liaisons.some((l) => l.mot === motSite && l.actif)) continue;
      }
      choisi = { mot, id, tentatives, derniere };
      break;
    }
    if (!choisi) return rien;

    await d.ecrireParametre(PARAM_AUTO_VERROU, { id: choisi.id, depuis: maintenant });
    verrouPris = true;
    // Écrits AVANT l'appel : un arrêt en route ne permet jamais un second appel payé pour la même tentative.
    await d.ecrireParametre(PREFIXE_PARAM_AUTO + choisi.id, { tentatives: choisi.tentatives + 1, derniere: maintenant });
    await d.ecrireParametre(PARAM_AUTO_COMPTEUR, { jour, n: dejaAujourdhui + 1 });
    let brut: Awaited<ReturnType<DepsFabrique["rediger"]>> | null = null;
    const r = await redigerGuide(choisi.mot, { ...d, rediger: async (m) => (brut = await d!.rediger(m)) });
    const remettre = async () => {
      await d!.ecrireParametre(PREFIXE_PARAM_AUTO + choisi!.id, { tentatives: choisi!.tentatives, ...(choisi!.derniere ? { derniere: choisi!.derniere } : {}) });
      await d!.ecrireParametre(PARAM_AUTO_COMPTEUR, { jour, n: dejaAujourdhui });
    };
    if (brut !== null && (brut as ResultatRedaction).ok === false && RAISONS_ARGENT_AUTO.has((brut as { raison: string }).raison)) {
      // Refus de la garde d'argent (ou clé absente) : rien n'a été payé, ce n'est pas une tentative. Pause longue, une seule alerte.
      await remettre();
      const raison = (brut as { raison: string }).raison;
      await d.ecrireParametre(PARAM_AUTO_PAUSE, { jusqua: finPauseArgent(raison, t), raison });
      if (pause.raison !== raison) {
        try {
          await d.alerterArgent?.({ mot: choisi.mot, raison });
        } catch {
          /* l'alerte ne fait jamais échouer le passage */
        }
      }
      return rien;
    }
    if (!r.ok && r.raison === "en_cours") {
      // Une personne rédige ce mot en ce moment : aucun appel payé, on remet tout comme avant.
      await remettre();
      return rien;
    }
    if (typeof pause.raison === "string" && pause.raison !== "") await d.ecrireParametre(PARAM_AUTO_PAUSE, { jusqua: "", raison: "" });
    await journaliser(d, "guide_redaction_auto", `mot=${choisi.id} ok=${r.ok}`);
    const relecture = lireEtatRelecture(await d.lireParametre(PREFIXE_PARAM_RELECTURE + choisi.id));
    if (relecture?.etat === "alerte" || (!r.ok && choisi.tentatives + 1 >= MAX_TENTATIVES_AUTO)) {
      try {
        await d.alerter?.({ mot: choisi.mot });
      } catch {
        /* l'alerte ne fait jamais échouer le passage */
      }
    }
    return { appels: 1 };
  } catch {
    return rien;
  } finally {
    if (verrouPris && d) await d.ecrireParametre(PARAM_AUTO_VERROU, { id: "", depuis: "" }).catch(() => undefined);
  }
}
