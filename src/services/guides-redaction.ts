/**
 * GUIDES PDF (lot G2) · rédaction d'un BROUILLON de guide par Claude. INERTE : tant que `GUIDES_REDACTION_ENABLED` n'est pas
 * exactement « true » (lu à l'exécution, valeur bornée), AUCUN appel, AUCUNE écriture.
 *
 * Chaîne : mot → appel Claude (modèle claude-sonnet-5-5, client Claude existant via `fournisseurs/claude/appel-redaction`, clé choisie par le socle des
 * sources Claude : aucune clé dans le code) → lecture du JSON → schéma et contrôle du texte (G1) → enregistrement dans un
 * paramètre VERSIONNÉ `guides.redaction.<mot>` au statut « À valider ». Jamais « validé » ici : seule la relecture
 * humaine (écran G5) validera. Le journal ne contient ni texte du guide, ni clé, ni donnée de personne (seulement le code de
 * l'événement, la version, l'empreinte raccourcie, l'identifiant de la règle en cas de refus).
 * ARGENT (0a phase 2) : l'appel réel (`appelerClaudeRedaction`) passe par le chemin gardé des appels Claude : limite Claude
 * du mois lue AVANT l'appel sous le verrou du mois, pré-vol et réservation de la brique Crédits, `appelerAvecRotation`, puis
 * `depenses.enregistrer` (coût réel) et réservation rendue. Limite atteinte ou crédit insuffisant : refus propre
 * (`plafond_atteint`, `credit_insuffisant`, `prix_a_confirmer`, `claude_indisponible`), AUCUN appel, rien d'écrit. Le verrou
 * « un geste à la fois par mot » est tenu par `guides-fabrique.ts` (seul appelant). Un seul appel par geste, jamais en boucle.
 */
import "server-only";
import { createHash } from "node:crypto";
import { contientCaractereInterdit, controlerTexteGuide, empreinteGuide, schemaContenuGuide, type ContenuGuide, type ContenuGuideTout } from "@/domaine/guides-pdf/guide-contenu";
import { BORNES_GUIDE_V2, schemaContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import { REFERENTIEL_CHIFFRES, hydraterChiffresBruts } from "@/domaine/guides-pdf/referentiel-chiffres";
import { appelerClaudeRedaction, type MotifRefusArgent } from "@/fournisseurs/claude/appel-redaction";
import type { OrigineLancement } from "./budget-mensuel";
import { extraireJson, type RequeteClaude } from "@/fournisseurs/claude/client";

export const VARIABLE_INTERRUPTEUR_GUIDES_REDACTION = "GUIDES_REDACTION_ENABLED";
export const VARIABLE_INTERRUPTEUR_FORMAT_LIVRE = "GUIDES_FORMAT_LIVRE_ENABLED";
export const MAX_TOKENS_REDACTION_V1 = 8000;
export const MAX_TOKENS_REDACTION_V2 = 24000;
export const MODELE_REDACTION_GUIDE = "claude-sonnet-5-5";
/** Relecteur d'un guide livre (v2). */
export const MODELE_RELECTURE_V2 = "claude-opus-5-5";
export const STATUT_A_VALIDER = "À valider";
export const STATUT_VALIDE = "Validé";
export const MAX_VERSIONS_CONSERVEES = 50;
export const MAX_VERSIONS_REFUS = 1000;
export const PREFIXE_PARAM_REDACTION = "guides.redaction.";
const LONGUEUR_MAX_MOT = 60;
const LONGUEUR_MAX_INTERRUPTEUR = 16;

/**
 * Origine « Studio » = le geste d'une personne connectée : la rédaction (`actions-guides.ts`, `exigerSession()` avant tout)
 * et la relecture qui s'enchaîne dans ce même geste (`redigerGuide`). La boucle de fond de l'Usine (`relireGuidesEnAttente`)
 * ne doit JAMAIS utiliser cette constante : elle passe « usine » à `depsRelectureReelles`.
 */
export const ORIGINE_GUIDES: OrigineLancement = "studio";

type Env = Record<string, string | undefined>;

/** Seul le texte exact « true » allume (valeur démesurée, majuscules, espaces : éteint). */
export function guidesRedactionActif(env: Env = process.env): boolean {
  const v = env[VARIABLE_INTERRUPTEUR_GUIDES_REDACTION];
  return typeof v === "string" && v.length <= LONGUEUR_MAX_INTERRUPTEUR && v === "true";
}

/** Format « livre » (v2) : seul le texte exact « true » l'allume ; sinon la rédaction reste strictement celle du format v1. */
export function guidesFormatLivreActif(env: Env = process.env): boolean {
  const v = env[VARIABLE_INTERRUPTEUR_FORMAT_LIVRE];
  return typeof v === "string" && v.length <= LONGUEUR_MAX_INTERRUPTEUR && v === "true";
}

export interface DepsRedaction {
  env?: Env;
  choisirCle: () => Promise<string | null>;
  appeler: (requete: RequeteClaude, cle: string, origine: OrigineLancement) => Promise<{ texte: string; marqueur?: string }>;
  lireParametre: (id: string) => Promise<unknown>;
  ecrireParametre: (id: string, valeur: unknown) => Promise<void>;
  journaliser: (type: string, message: string) => Promise<void>;
  maintenant: () => string;
}

export interface VersionBrouillon {
  version: number;
  statut: string;
  empreinte: string;
  modele: string;
  creeLe: string;
  contenu: ContenuGuideTout;
}

export type ResultatRedaction =
  | { ok: true; version: number; statut: typeof STATUT_A_VALIDER; empreinte: string }
  | { ok: false; raison: "interrupteur_eteint" | "mot_invalide" | "cle_absente" | "panne_claude" | "reponse_illisible" | "texte_refuse" | "enregistrement_echec" | "dependances_indisponibles" | "trop_de_versions" | RaisonRefusArgent; regle?: string };

/** Refus de la garde d'argent (aucun appel, rien d'écrit). */
export type RaisonRefusArgent = "plafond_atteint" | "credit_insuffisant" | "prix_a_confirmer" | "claude_indisponible";
const RAISON_DU_REFUS_ARGENT: Record<MotifRefusArgent, RaisonRefusArgent> = {
  "plafond-mois": "plafond_atteint",
  credit: "credit_insuffisant",
  "prix-a-confirmer": "prix_a_confirmer",
  "claude-indisponible": "claude_indisponible",
};

/** Reconnaît un refus de la garde par sa forme (pas d'`instanceof` : le module peut être doublé dans les essais). */
function refusArgent(e: unknown): RaisonRefusArgent | null {
  if (!e || typeof e !== "object" || (e as { refusArgent?: unknown }).refusArgent !== true) return null;
  return RAISON_DU_REFUS_ARGENT[(e as { motif: MotifRefusArgent }).motif] ?? "credit_insuffisant";
}

/** Choix de la clé Claude : comme generation-claude.ts (même source, mêmes clés visibles). Import différé (cycle). Aussi utilisé par la relecture automatique. */
export async function choisirCleClaudeRedaction(): Promise<string | null> {
  const { choisirSourceClaude } = await import("./source-claude");
  const { envClaude } = await import("./generation-claude");
  const choix = await choisirSourceClaude([], envClaude());
  return choix.etat === "pret" ? choix.cle : null;
}

/** Dépendances réelles, importées à l'usage (rien ne touche la base ni le réseau à l'import). */
async function depsReelles(): Promise<DepsRedaction> {
  const commun = await import("./_commun");
  return {
    choisirCle: choisirCleClaudeRedaction,
    appeler: appelerClaudeRedaction,
    lireParametre: async (id) => (await commun.depots().parametres.obtenir(id))?.valeur ?? null,
    ecrireParametre: commun.ecrireParametre,
    journaliser: (type, message) => commun.journaliser(type, message),
    maintenant: commun.maintenant,
  };
}

/** Le mot sert d'identifiant du paramètre : lettres/chiffres/tirets, 1 à 60 caractères, sans caractère de contrôle. */
export function identifiantMot(mot: unknown): string | null {
  if (typeof mot !== "string") return null;
  const brut = mot.trim();
  if (!brut || brut.length > LONGUEUR_MAX_MOT || contientCaractereInterdit(brut)) return null;
  const base = brut.normalize("NFKD").replace(/[\u0300-\u036F]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!base) return null;
  // Suffixe d'empreinte du mot d'origine (NFC, minuscules) : « Été » et « ete », « C++ » et « C » ne partagent jamais la même clé.
  const empreinte = createHash("sha256").update(brut.normalize("NFC").toLowerCase(), "utf8").digest("hex").slice(0, 8);
  return `${base}-${empreinte}`;
}

const CONSIGNE = [
  "Vous rédigez le brouillon d'un guide pratique à télécharger, en français, pour la marque Studio Axion IA.",
  "Règles impératives : vouvoiement (jamais de tutoiement) ; pour la suite, dire « suivre le compte » ; aucune promesse de résultat ni de gain, aucun pourcentage, aucun montant en euros, aucune formule « x fois » ou « doubler/tripler » ; ne jamais écrire « garanti », « certifié », « Qualiopi », ni citer de ville ; pas de donnée de personne.",
  "Structure : de 3 à 8 sections ; chaque section a un titre court, 1 à 4 paragraphes courts et, si utile, jusqu'à 6 puces.",
  'Répondez UNIQUEMENT par un objet JSON de la forme {"titre": "...", "sections": [{"titre": "...", "paragraphes": ["..."], "puces": ["..."]}]}, sans texte autour. Le champ "puces" est toujours présent (liste vide si aucune).',
].join("\n");

const B2 = BORNES_GUIDE_V2;

/** Longueurs maximales (caractères) imposées par `schemaContenuGuideV2`, annoncées au modèle (le test les compare au schéma). */
export const LIMITES_CARACTERES_V2: ReadonlyArray<readonly [string, number]> = [
  ["titre", B2.titre], ["sousTitre", B2.sousTitre], ["promesse", B2.promesse], ["pourQui", B2.pourQui], ["chaque puce de resume", B2.puceCar],
  ["diagnostic.consigne", 400], ["chaque question", 200], ["seuil", 100], ["texte de palier", 400],
  ["titre de chapitre", B2.titre], ["intro", 500], ["chaque paragraphe", B2.paragrapheCar], ["titre d'étape", 120], ["texte d'étape", 600],
  ["titre d'encadré", 120], ["texte d'encadré", B2.paragrapheCar], ["chaque aRetenir", B2.puceCar],
  ["metier", 80], ["situation, demarche, effetObserve", B2.paragrapheCar],
  ["titre de modèle", 120], ["usage", 300], ["texte de modèle", B2.modeleCar], ["chaque point de checklist", B2.checklistCar],
  ["erreur", 160], ["correction", 600], ["objectif", 120], ["chaque action", 200],
  ["question de faq", 200], ["reponse", B2.paragrapheCar], ["terme", 60], ["definition", 300], ["conclusion", B2.conclusion],
];

/** Consigne du format « livre » (schéma v2). Les chiffres viennent UNIQUEMENT du référentiel : le modèle ne donne que des `ref`. */
export const CONSIGNE_V2 = [
  "Vous rédigez un guide pratique au format « livre », en français, destiné aux dirigeants de PME, pour la marque Studio Axion IA.",
  "Règles impératives : vouvoiement (jamais de tutoiement) ; pour la suite, dire « suivre le compte » ; aucune promesse de résultat ni de gain ; aucun prix ni montant en euros ; aucune formule « x fois » ou « doubler/tripler » ; ne jamais écrire « garanti », « certifié », « Qualiopi » ; jamais de nom de ville (jamais « Grenoble ») ; aucune URL dans le texte ; aucun témoignage ni citation inventés ; pas de donnée de personne ; aucune mention indiquant que le texte a été produit ou « généré par IA » ; aucun texte d'exemple ou à compléter laissé dans le guide.",
  "Chiffres : AUCUN chiffre en caractères numériques et AUCUN signe « % » dans les paragraphes, titres, listes ou modèles (écrivez les nombres en lettres, par exemple « quatre semaines »). Pourcentages et chiffres seulement dans le champ « chiffres », sourcés : indiquez 0 à " + B2.chiffresMax + " objets {\"ref\": \"<identifiant>\"} choisis dans la liste ci-dessous (le Studio recopie la valeur, le libellé et la source) ; sans chiffre pertinent, laissez la liste vide.",
  "Identifiants de chiffres disponibles :\n" + (REFERENTIEL_CHIFFRES.length ? REFERENTIEL_CHIFFRES.map((e) => `- ${e.id} : ${e.libelle}`).join("\n") : "(aucun : laissez « chiffres » vide)"),
  "Retours à la ligne : uniquement dans le champ « texte » des modèles (prompt, courriel, trame), où vous pouvez en mettre pour structurer le modèle (écrits « \\n » dans le JSON, deux de suite au plus, pas de tabulation) ; partout ailleurs, aucun retour à la ligne.",
  "Phrases courtes (moins de vingt-cinq mots en moyenne, jamais plus de quarante-cinq), jamais la même phrase deux fois. Chaque terme du glossaire doit apparaître dans le corps du guide.",
  `Schéma JSON exact (aucune clé en plus) : {"schema": 2, "titre", "sousTitre", "edition" (année sur quatre chiffres, texte), "promesse", "pourQui", "resume": [${B2.resumeMin} à ${B2.resumeMax} puces], "chiffres": [{"ref"}], "diagnostic": {"consigne", "questions": [${B2.questionsMin} à ${B2.questionsMax}], "lecture": [exactement ${B2.paliers} {"seuil", "texte"} sans chevauchement]}, "chapitres": [${B2.chapitresMin} à ${B2.chapitresMax} objets {"titre", "intro", "paragraphes": [${B2.paragraphesMin} à ${B2.paragraphesMax}], "etapes": [0 à ${B2.etapesMax} {"titre", "texte"}], "encadres": [${B2.encadresMin} à ${B2.encadresMax} {"type": "exemple"|"attention"|"astuce"|"modele", "titre", "texte"}], "aRetenir": [${B2.aRetenirMin} à ${B2.aRetenirMax}]}, chaque chapitre d'au moins mille cinq cents caractères], "exemplesMetiers": [${B2.metiersMin} à ${B2.metiersMax} {"metier", "situation", "demarche", "effetObserve"} de métiers distincts], "modeles": [${B2.modelesMin} à ${B2.modelesMax} {"titre", "usage", "texte", "type": "prompt"|"courriel"|"trame"} dont au moins un prompt], "checklist": [${B2.checklistMin} à ${B2.checklistMax}], "erreurs": [${B2.erreursMin} à ${B2.erreursMax} {"erreur", "correction"}], "plan30": [exactement ${B2.semaines} {"objectif", "actions": [${B2.actionsMin} à ${B2.actionsMax}]}], "faq": [${B2.faqMin} à ${B2.faqMax} {"question", "reponse"}], "glossaire": [${B2.glossaireMin} à ${B2.glossaireMax} {"terme", "definition"}], "conclusion"}.`,
  `Longueur totale du texte : de ${B2.totalMin} à ${B2.totalMax} caractères.`,
  "Longueurs MAXIMALES strictes en caractères (au-delà, le guide entier est refusé ; coupez en deux éléments plutôt que d'allonger) : " + LIMITES_CARACTERES_V2.map(([n, m]) => `${n} ${m}`).join(" ; ") + ". Un chapitre de mille cinq cents caractères se compose donc d'au moins deux paragraphes, jamais d'un seul bloc.",
  'Toutes les clés du schéma sont obligatoires, même vides : « etapes » vaut [] sans étape, « chiffres » vaut [] sans chiffre ; « edition » est un texte entre guillemets (\"2026\") et ce seul champ peut contenir des chiffres.',
  "Répondez UNIQUEMENT par cet objet JSON, sans texte autour.",
].join("\n");

/**
 * Rédige un brouillon pour `mot` et l'enregistre « À valider ». Ne lève jamais : toute panne devient un résultat d'échec.
 * `deps` : injectable pour les essais (faux client Claude, mémoire).
 */
export async function redigerBrouillonGuide(mot: string, deps?: DepsRedaction): Promise<ResultatRedaction> {
  // 1. L'interrupteur se lit AVANT tout chargement : éteint, rien n'est importé ni touché.
  if (!guidesRedactionActif(deps?.env ?? process.env)) return { ok: false, raison: "interrupteur_eteint" };
  // 2. Les dépendances se chargent dans un try : une panne d'import ou de base devient un résultat d'échec.
  let d: DepsRedaction;
  try {
    d = deps ?? (await depsReelles());
  } catch {
    return { ok: false, raison: "dependances_indisponibles" };
  }
  const id = identifiantMot(mot);
  if (!id) return { ok: false, raison: "mot_invalide" };
  // Le mot envoyé à Claude est le mot VALIDÉ (même filtre que le schéma), jamais une version non filtrée.
  const cle = await d.choisirCle().catch(() => null);
  if (!cle) return { ok: false, raison: "cle_absente" };

  const livre = guidesFormatLivreActif(deps?.env ?? process.env);
  const cleParam = PREFIXE_PARAM_REDACTION + id;
  let versions: VersionBrouillon[];
  try {
    const existant = await d.lireParametre(cleParam);
    versions = Array.isArray((existant as { versions?: unknown } | null)?.versions) ? [...(existant as { versions: VersionBrouillon[] }).versions] : [];
  } catch {
    return { ok: false, raison: "enregistrement_echec" };
  }
  if (versions.length >= MAX_VERSIONS_REFUS) return { ok: false, raison: "trop_de_versions" };

  let brut: string;
  let marqueur: string | undefined;
  try {
    const reponse = await d.appeler(
      {
        modele: MODELE_REDACTION_GUIDE,
        maxTokens: livre ? MAX_TOKENS_REDACTION_V2 : MAX_TOKENS_REDACTION_V1,
        effort: "medium",
        systeme: [{ texte: livre ? CONSIGNE_V2 : CONSIGNE }],
        messages: [{ role: "user", contenu: `Mot du guide : ${mot.trim()}\nRédigez le brouillon du guide.` }],
        json: true,
      },
      cle,
      ORIGINE_GUIDES,
    );
    brut = reponse.texte;
    marqueur = reponse.marqueur;
  } catch (e) {
    // Refus de la garde d'argent : rien n'est parti chez Claude, rien n'est écrit (ce n'est pas une panne).
    const refus = refusArgent(e);
    if (refus) {
      await journaliserSansDonnee(d, "guide_redaction_refus_argent", `raison=${refus}`);
      return { ok: false, raison: refus };
    }
    await journaliserSansDonnee(d, "guide_redaction_panne", `code=${e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "inconnu"}`);
    return { ok: false, raison: "panne_claude" };
  }

  // Deux étapes distinctes, pour que le journal dise laquelle échoue (sans jamais écrire un mot du guide).
  let lu: unknown;
  try {
    lu = JSON.parse(extraireJson(brut));
  } catch {
    await journaliserSansDonnee(d, "guide_redaction_illisible", messageIllisible("json", brut, marqueur));
    return { ok: false, raison: "reponse_illisible" };
  }
  const analyse = livre ? schemaContenuGuideV2.safeParse(hydraterChiffresBruts(normaliserBrutV2(lu))) : schemaContenuGuide.safeParse(lu);
  if (!analyse.success) {
    await journaliserSansDonnee(d, "guide_redaction_illisible", messageIllisible("schema", brut, marqueur, analyse.error.issues));
    return { ok: false, raison: "reponse_illisible" };
  }
  const contenu: ContenuGuideTout = analyse.data;

  const controle = controlerTexteGuide(contenu);
  if (!controle.ok) {
    await journaliserSansDonnee(d, "guide_redaction_refusee", `regle=${controle.regle}`);
    return { ok: false, raison: "texte_refuse", regle: controle.regle };
  }

  try {
    const version = versions.reduce((m, v) => Math.max(m, v.version), 0) + 1;
    const empreinte = empreinteGuide(contenu);
    versions.push({ version, statut: STATUT_A_VALIDER, empreinte, modele: MODELE_REDACTION_GUIDE, creeLe: d.maintenant(), contenu });
    await d.ecrireParametre(cleParam, { versions: garderDernieres(versions) });
    await journaliserSansDonnee(d, "guide_redaction_ok", `version=${version} empreinte=${empreinte.slice(0, 12)}`);
    return { ok: true, version, statut: STATUT_A_VALIDER, empreinte };
  } catch {
    return { ok: false, raison: "enregistrement_echec" };
  }
}

/** Garde les 50 dernières versions, plus la dernière version validée si elle est plus ancienne. Ordre croissant conservé. */
function garderDernieres(versions: VersionBrouillon[]): VersionBrouillon[] {
  if (versions.length <= MAX_VERSIONS_CONSERVEES) return versions;
  const recentes = versions.slice(-MAX_VERSIONS_CONSERVEES);
  const derniereValidee = [...versions].reverse().find((v) => v.statut === STATUT_VALIDE);
  if (!derniereValidee || recentes.includes(derniereValidee)) return recentes;
  return [derniereValidee, ...recentes.slice(1)];
}

/** Nombre maximal de problèmes du schéma écrits au journal. */
const PROBLEMES_JOURNAL_MAX = 6;

/**
 * Message du journal `guide_redaction_illisible`, SANS donnée : l'étape en échec (`json` : lecture ; `schema` : conformité),
 * les premiers problèmes du schéma au format `chemin:code` (chemins et codes zod seulement, jamais une valeur ni un message
 * contenant du texte), la longueur du brut en caractères, la forme de la fin du brut (`fin=ouverte` : l'objet ne se referme
 * pas, signe d'une coupure ; `fin=fermee` sinon) et le marqueur d'arrêt s'il existe.
 */
export function messageIllisible(etape: "json" | "schema", brut: string, marqueur?: string, problemes: readonly { path: readonly PropertyKey[]; code: string }[] = []): string {
  const parties = [`etape=${etape}`];
  if (etape === "schema") {
    const liste = problemes.slice(0, PROBLEMES_JOURNAL_MAX).map((p) => `${p.path.length ? p.path.map(String).join(".") : "racine"}:${p.code}`);
    parties.push(`problemes=${problemes.length}`, `liste=${liste.join(",") || "aucun"}`);
  }
  const fin = brut.trimEnd().replace(/```$/, "").trimEnd();
  parties.push(`longueur=${brut.length}`, `fin=${fin.endsWith("}") ? "fermee" : "ouverte"}`);
  if (marqueur) parties.push(`marqueur=${marqueur}`);
  return parties.join(" ");
}

/**
 * Coercion SANS PERTE du brut v2 avant le schéma : `edition` rendue comme nombre entier à quatre chiffres (2026) devient le
 * texte « 2026 » (la consigne la demande en texte, le schéma refuse un nombre). Rien d'autre n'est modifié.
 */
export function normaliserBrutV2(brut: unknown): unknown {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return brut;
  const o = brut as { edition?: unknown };
  if (typeof o.edition === "number" && Number.isInteger(o.edition) && o.edition >= 1000 && o.edition <= 9999) return { ...o, edition: String(o.edition) };
  return brut;
}

async function journaliserSansDonnee(d: DepsRedaction, type: string, message: string): Promise<void> {
  try {
    await d.journaliser(type, message);
  } catch {
    /* le journal ne fait jamais échouer la rédaction */
  }
}
