/**
 * CONTRÔLE AUTOMATIQUE AVANT LE DÉPART d'une épingle (Pinterest d'abord, règles 1 et 2 aussi pour les autres réseaux).
 * PUR : des fonctions sur des données DÉJÀ LUES. La lecture de la page cible (HTTP, sitemaps) se fait à la périphérie
 * (`src/services/epingles/`) et arrive ici sous forme de `PageLue`. Aucun réseau, aucune horloge (la date est passée).
 *
 * BLOQUANT (l'épingle ne part pas) : règles 1 à 9, plus 15 et 16 (unicité du texte). AVERTISSEMENT (elle part, l'écart est signalé) : règles 10 à 14, 17 à 19,
 * et 15 et 16 sous leur seuil d'avertissement. Les règles 15 à 19 (unicité) vivent dans `unicite-textes.ts`.
 * Réglage : `bloquantes` éteint = tout devient avertissement ; `jsonLdBloquant` (éteint par défaut) = la règle 5 est
 * bloquante, sinon avertissement. Doute de lecture (réseau lent, page illisible) : jamais de blocage, un avertissement.
 */
import { lienDuSite } from "../../fournisseurs/publication/liens-du-site";
import { controlerUnicite } from "./unicite-textes";

export * from "./unicite-textes";

export const HOTE_SITE = "axion-ia.com";
export const TEXTE_MAIN_MIN = 3000;
export const TITRE_PAGE_MIN = 30;
export const TITRE_PAGE_MAX = 65;
export const META_MIN = 120;
export const META_MAX = 160;
export const H2_MIN = 3;
export const TITRE_EPINGLE_MIN_CONTROLE = 30;
export const TITRE_EPINGLE_MAX_CONTROLE = 100;
export const ZONE_MOT_CLE = 40;
export const ALT_MIN = 80;
export const ALT_MAX = 500;
export const MAX_PAR_PAGE_PAR_SEMAINE = 3;
export const MOIS_FRAICHEUR = 12;
export const OG_LARGEUR_MIN = 1200;

export type Gravite = "bloquant" | "avertissement";
export interface Constat { regle: number; gravite: Gravite; message: string; /** Identifiant lisible de la règle d'unicité (règles 15 à 19). */ code?: string }
export interface ResultatControleDepart {
  /** Vrai s'il n'y a aucun constat bloquant : l'épingle peut partir. */
  ok: boolean;
  bloquants: Constat[];
  avertissements: Constat[];
  /** Vrai si la page n'a pas pu être lue de façon sûre (doute réseau) : seuls les avertissements en parlent. */
  incertain: boolean;
}

/** Page cible déjà lue par la périphérie. `incertaine` : lecture impossible ou douteuse, jamais un blocage. */
export type PageLue =
  | { etat: "incertaine"; raison: string }
  | { etat: "lue"; statut: number; redirigee: boolean; html: string; xRobotsTag?: string };

/** Sitemaps déjà lus : adresses de pages (normalisées ou non), et pages qui portent une image dans le sitemap images. */
export interface SitemapsLus { pages: readonly string[]; pagesAvecImage: readonly string[] }

export interface EpingleAControler {
  /** Identifiant propre (exclu des comparaisons « autres épingles »). */
  id?: string;
  titre: string;
  texteAlternatif: string;
  lien: string;
  /** Titre inscrit sur le visuel, s'il diffère du titre de l'épingle. */
  titreVisuel?: string;
  infographie?: boolean;
  /**
   * Règle 12 bis : l'image de cette épingle a été envoyée au site (St-2 : ligne « envoyé ») et doit donc être sur la page.
   * `rang` : position de l'épingle parmi celles de sa page, de la plus récente (1) à la plus ancienne ; au-delà de 8, « hors plafond ».
   */
  imageSurSite?: { visuelId: string; rang?: number };
  /** Date d'envoi prévue (ISO). Sans date : la règle des 3 par semaine ne s'applique pas. */
  dateEnvoi?: string;
  /** Description (légende) de l'épingle : sert aux règles d'unicité 15 à 19. Absente = ces règles sont sautées. */
  description?: string;
}

/** Autre épingle à comparer : l'appelant ne passe que les créneaux validés ou programmés, et les envoyés de la même semaine ISO. */
export interface AutreEpingle {
  id?: string; titre: string; lien: string; dateEnvoi?: string;
  /** Description de l'autre épingle (règles d'unicité 15 et 17). */
  description?: string;
  /** Vrai : épingle chargée pour comparer les textes seulement (publiée le même mois) ; la règle 9 l'ignore. */
  textesSeulement?: boolean;
}

export interface ReglagesControle {
  /** Interrupteur global : allumé par défaut. Éteint : rien ne bloque, tout est signalé. */
  bloquantes: boolean;
  /** La règle 5 (JSON-LD) bloque-t-elle ? Éteint par défaut : avertissement. */
  jsonLdBloquant: boolean;
  /** La règle 12 bis (image de l'épingle sur la page) bloque-t-elle ? Éteint par défaut : avertissement (D6 : bloquante 7 jours après le rattrapage). */
  imageSurPageBloquant: boolean;
}
export const REGLAGES_PAR_DEFAUT: ReglagesControle = { bloquantes: true, jsonLdBloquant: false, imageSurPageBloquant: false };
/** Plafond d'images affichées par page (plan D5, W4). */
export const PLAFOND_IMAGES_PAGE = 8;

export interface EntreeControleDepart {
  /** Réseau de l'envoi. Hors Pinterest, seules les règles 1 et 2 s'appliquent. */
  reseau?: string;
  epingle: EpingleAControler;
  page: PageLue;
  sitemaps?: SitemapsLus;
  autres?: readonly AutreEpingle[];
  /**
   * Moment du contrôle. « envoi » (juste avant Zernio) : sans texte alternatif fourni la règle 7 est sautée (avertissement), et la formule
   * générique n'est qu'un avertissement (les épingles déjà programmées ne sont pas refusées). Défaut : validation au calendrier.
   */
  moment?: "validation" | "envoi";
  /** Maintenant (ISO), passé par l'appelant. */
  maintenant: string;
  reglages?: Partial<ReglagesControle>;
  hote?: string;
}

// ───────────────────────── Outils de texte (purs) ─────────────────────────

export const sansAccents = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "");
const normaliser = (t: string): string => sansAccents(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", hellip: "…", rsquo: "’", lsquo: "‘" };
export function decoderEntites(t: string): string {
  return t.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (tout, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : tout;
    }
    return ENTITES[e] ?? tout;
  });
}

const sansBalises = (h: string): string => decoderEntites(h.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const sansScripts = (h: string): string => h.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");

/** Texte visible du `<main>` (sans scripts ni styles). Sans `<main>` : chaîne vide. */
export function texteDuMain(html: string): string {
  const m = /<main\b[^>]*>([\s\S]*?)<\/main\s*>/i.exec(sansScripts(html));
  return m ? sansBalises(m[1]) : "";
}
const htmlDuMain = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main\s*>/i.exec(sansScripts(html))?.[1] ?? "";

function attributs(balise: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of balise.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) out[m[1].toLowerCase()] = decoderEntites(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}
const balises = (html: string, nom: string): Record<string, string>[] => [...sansScripts(html).matchAll(new RegExp(`<${nom}\\b([^>]*)>`, "gi"))].map((m) => attributs(m[1]));
const contenus = (html: string, nom: string): string[] => [...sansScripts(html).matchAll(new RegExp(`<${nom}\\b[^>]*>([\\s\\S]*?)</${nom}\\s*>`, "gi"))].map((m) => sansBalises(m[1]));

const metaContenu = (html: string, cle: "name" | "property", valeur: string): string[] =>
  balises(html, "meta").filter((a) => (a[cle] ?? "").toLowerCase() === valeur).map((a) => (a.content ?? "").trim());

export function titreDeLaPage(html: string): string | undefined { return contenus(html.replace(/<svg\b[\s\S]*?<\/svg\s*>/gi, " "), "title")[0]; }
export const h1De = (html: string): string[] => contenus(html, "h1");
export const h2De = (html: string): string[] => contenus(html, "h2");

/** Adresse normalisée pour comparer : sans ancre, sans paramètres utm_*, sans « / » final, hôte en minuscules. Illisible = undefined. */
export function adresseNormalisee(lien: string, base?: string): string | undefined {
  try {
    const u = new URL(lien.trim(), base);
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (k.toLowerCase().startsWith("utm_")) u.searchParams.delete(k);
    const chemin = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
    return `${u.protocol}//${u.hostname.toLowerCase()}${chemin}${u.search}`;
  } catch {
    return undefined;
  }
}

// ───────────────────────── JSON-LD ─────────────────────────

export interface BlocsJsonLd { illisibles: number; objets: Record<string, unknown>[]; total: number }

export function blocsJsonLd(html: string): BlocsJsonLd {
  const out: BlocsJsonLd = { illisibles: 0, objets: [], total: 0 };
  for (const m of sansComm(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if ((attributs(m[1]).type ?? "").toLowerCase() !== "application/ld+json") continue;
    out.total++;
    try {
      const v: unknown = JSON.parse(m[2].trim());
      const aplatir = (x: unknown): void => {
        if (Array.isArray(x)) return x.forEach(aplatir);
        if (x && typeof x === "object") {
          out.objets.push(x as Record<string, unknown>);
          const g = (x as Record<string, unknown>)["@graph"];
          if (Array.isArray(g)) g.forEach(aplatir);
        }
      };
      aplatir(v);
    } catch {
      out.illisibles++;
    }
  }
  return out;
}
const sansComm = (h: string): string => h.replace(/<!--[\s\S]*?-->/g, " ");

const typesDe = (o: Record<string, unknown>): string[] => {
  const t = o["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
};

export type GenrePage = "blog" | "service" | "autre";
export function genreDePage(lien: string): GenrePage {
  try {
    const seg = new URL(lien).pathname.split("/").filter(Boolean);
    const apres = seg[0]?.toLowerCase() === "fr" ? seg[1]?.toLowerCase() : seg[0]?.toLowerCase();
    if (apres === "blog") return "blog";
    if (apres === "services" || apres === "service") return "service";
  } catch { /* illisible */ }
  return "autre";
}

// ───────────────────────── Règles ─────────────────────────

const MOTS_CLES_TITRE: readonly RegExp[] = [
  /(?<![\p{L}\p{N}])ia(?![\p{L}\p{N}])/u,
  /chatbot/,
  /automatis/,
  /intelligence artificielle/,
  /(?<![\p{L}\p{N}])agents?(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])(?:chat)?gpt/u,
  /(?<![\p{L}\p{N}])llms?(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])copilot/u,
  /(?<![\p{L}\p{N}])rag(?![\p{L}\p{N}])/u,
];
const MODELE_ALT_GENERIQUE = /^image verticale avec le titre .{0,300}? et l['’]adresse axion-ia\.com\.?$/i;
const PETITS = new Set(["de", "des", "du", "la", "le", "les", "un", "une", "et", "ou", "en", "au", "aux", "pour", "par", "sur", "avec", "dans", "que", "qui", "quoi", "est", "sont", "ce", "cette", "ces", "son", "sa", "ses", "vos", "votre", "notre", "nos", "comment", "pourquoi", "guide", "complet", "tout", "tous", "plus", "sans", "chez", "vers", "entre", "mais", "donc", "axion"]);

/** Mots distinctifs d'un titre : 4 lettres ou plus, ni mot vide, ni chiffre, ni « ia ». Sans doublon. */
export function motsDistinctifs(texte: string): string[] {
  const vus = new Set<string>();
  for (const m of normaliser(texte).split(" ")) if (m.length >= 4 && !PETITS.has(m) && !/\d/.test(m)) vus.add(m);
  return [...vus];
}

const anneesDe = (t: string): number[] => [...t.matchAll(/(?<!\d)(20\d{2})(?!\d)/g)].map((m) => Number(m[1]));

/** Marques écrites avec des majuscules internes : jamais prises pour un mot collé. */
export const MARQUES_AUTORISEES: ReadonlySet<string> = new Set(["chatgpt", "openai", "linkedin", "whatsapp", "deepseek", "youtube", "tiktok", "github", "instagram", "facebook", "pinterest", "midjourney", "perplexity", "notebooklm", "hubspot", "wordpress", "zapier", "airtable", "gemini", "mistral", "copilot", "claude", "n8n", "ios", "macos"]);

/**
 * Mot collé : une minuscule, un sigle de 2 majuscules ou plus, puis une minuscule (ou la fin du mot) — « FormationIA » collé
 * à un mot —, ou un mot de plus de 25 lettres. Une marque connue (ChatGPT, OpenAI, LinkedIn, WhatsApp, DeepSeek…) ne l'est jamais.
 */
export function motColle(titre: string): string | undefined {
  for (const mot of titre.split(/[\s\-–—/:;,.!?()«»"“”]+/u)) {
    if (MARQUES_AUTORISEES.has(sansAccents(mot).toLowerCase())) continue;
    if (/\p{Ll}\p{Lu}{2,}(?:\p{Ll}|$)/u.test(mot)) return mot;
    if ([...mot.matchAll(/\p{L}/gu)].length > 25) return mot;
  }
  return undefined;
}

/** Début de semaine ISO (lundi, jour de Paris) d'un instant, sous la forme AAAA-MM-JJ. */
export function lundiDeLaSemaine(iso: string): string | undefined {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return undefined;
  const jour = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
  const [a, m, j] = jour.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function reglesPageSeule(e: EntreeControleDepart, hote: string, sortie: Constat[]): void {
  const b = (regle: number, message: string) => sortie.push({ regle, gravite: "bloquant", message });
  const lien = e.epingle.lien.trim();
  // Règle 1 : lien — partie lisible sans réseau.
  let lienBon = false;
  try {
    const u = new URL(lien);
    const autres = [...u.searchParams.keys()].filter((k) => !k.toLowerCase().startsWith("utm_"));
    lienBon = lienDuSite(lien, hote) && /^\/fr\/./.test(u.pathname) && autres.length === 0;
  } catch { /* illisible */ }
  if (!lienBon) b(1, `Le lien doit être une page https://${hote}/fr/… sans autre paramètre que utm_*.`);
}

function reglesPage(e: EntreeControleDepart, hote: string, page: Extract<PageLue, { etat: "lue" }>, sortie: Constat[]): void {
  const b = (regle: number, message: string) => sortie.push({ regle, gravite: "bloquant", message });
  const html = page.html;
  const lienNorm = adresseNormalisee(e.epingle.lien) ?? e.epingle.lien;
  // Règle 1 : réponse 200 sans redirection.
  if (page.statut === 404 || page.statut === 410) b(1, `La page répond ${page.statut} au lieu de 200.`);
  else if (page.statut !== 200 && !page.redirigee) sortie.push({ regle: 1, gravite: "avertissement", message: `La page répond ${page.statut} : lecture incertaine, l'épingle n'est pas bloquée.` });
  else if (page.redirigee) b(1, "La page redirige vers une autre adresse : le lien doit mener directement à la page.");
  // Règle 2 : indexable, canonical unique égale à l'adresse.
  const robots = [...metaContenu(html, "name", "robots"), ...metaContenu(html, "name", "googlebot")].join(",");
  if (/noindex/i.test(robots) || /noindex/i.test(page.xRobotsTag ?? "")) b(2, "La page est en noindex : elle ne sera pas indexée.");
  const canoniques = balises(html, "link").filter((a) => (a.rel ?? "").toLowerCase().split(/\s+/).includes("canonical"));
  if (canoniques.length !== 1) b(2, canoniques.length === 0 ? "La page n'a pas de balise canonical." : `La page a ${canoniques.length} balises canonical au lieu d'une.`);
  else if (adresseNormalisee(canoniques[0].href ?? "", lienNorm) !== lienNorm) b(2, "La canonical de la page n'est pas l'adresse du lien.");
  if (e.reseau !== undefined && e.reseau !== "pinterest") return;
  // Règle 3 : texte du main.
  const texte = texteDuMain(html);
  if (texte.length < TEXTE_MAIN_MIN) b(3, `Le texte principal de la page fait ${texte.length} caractères, ${TEXTE_MAIN_MIN} au moins sont attendus.`);
  // Règle 4 : un seul H1, sans mot collé.
  const h1 = h1De(html);
  if (h1.length !== 1) b(4, h1.length === 0 ? "La page n'a pas de H1." : `La page a ${h1.length} H1 au lieu d'un.`);
  else {
    const colle = motColle(h1[0]);
    if (colle) b(4, `Le H1 contient un mot collé : « ${colle} ».`);
  }
  // Règle 5 : JSON-LD.
  const ld = blocsJsonLd(html);
  const pb5 = (message: string) => sortie.push({ regle: 5, gravite: "bloquant", message });
  if (ld.illisibles > 0) pb5(`${ld.illisibles} bloc(s) JSON-LD ne se lisent pas seuls.`);
  const types = new Set(ld.objets.flatMap(typesDe));
  const genre = genreDePage(e.epingle.lien);
  const attendus = ["Organization", "BreadcrumbList", ...(genre === "blog" ? ["BlogPosting"] : genre === "service" ? ["Service"] : [])];
  const manque = attendus.filter((t) => !types.has(t));
  if (manque.length > 0) pb5(`JSON-LD : type(s) manquant(s) : ${manque.join(", ")}.`);
  // Règle 6 : titre de l'épingle.
  const titre = e.epingle.titre.trim();
  reglesTitre(e, titre, h1[0], sortie);
  // Règle 7 : texte alternatif.
  reglesAlt(e, sortie);
  // Règle 8 : cohérence du sujet.
  const mots = motsDistinctifs([e.epingle.titre, e.epingle.titreVisuel ?? ""].join(" "));
  const motsPage = normaliser(texte).split(" ");
  const presents = mots.filter((m) => motsPage.some((p) => p === m || (m.length >= 5 && p.startsWith(m.slice(0, 5)))));
  const requis = Math.min(2, mots.length);
  if (requis > 0 && presents.length < requis) b(8, `Le sujet de l'épingle ne se retrouve pas dans la page : ${presents.length} mot(s)-clé(s) distinctif(s) présent(s) sur ${requis} attendus.`);
}

function reglesTitre(e: EntreeControleDepart, titre: string, h1: string | undefined, sortie: Constat[]): void {
  const b = (message: string) => sortie.push({ regle: 6, gravite: "bloquant", message });
  if (titre.length < TITRE_EPINGLE_MIN_CONTROLE || titre.length > TITRE_EPINGLE_MAX_CONTROLE) b(`Le titre de l'épingle fait ${titre.length} caractères : de ${TITRE_EPINGLE_MIN_CONTROLE} à ${TITRE_EPINGLE_MAX_CONTROLE} attendus.`);
  const debut = sansAccents(titre.slice(0, ZONE_MOT_CLE)).toLowerCase();
  if (!MOTS_CLES_TITRE.some((r) => r.test(debut))) b(`Aucun mot-clé (IA, intelligence artificielle, agent, GPT, LLM, Copilot, RAG, chatbot, automatisation) dans les ${ZONE_MOT_CLE} premiers caractères du titre.`);
  const anneesH1 = h1 ? anneesDe(h1) : [];
  const anneesTitre = anneesDe(titre);
  if (anneesH1.length > 0 && anneesTitre.length > 0 && Math.max(...anneesTitre) < Math.max(...anneesH1)) b(`L'année du titre (${Math.max(...anneesTitre)}) est plus ancienne que celle du H1 de la page (${Math.max(...anneesH1)}).`);
}

function reglesAlt(e: EntreeControleDepart, sortie: Constat[]): void {
  const b = (message: string) => sortie.push({ regle: 7, gravite: "bloquant", message });
  const alt = e.epingle.texteAlternatif.replace(/\s+/g, " ").trim();
  const envoi = e.moment === "envoi";
  if (envoi && alt === "") {
    sortie.push({ regle: 7, gravite: "avertissement", message: "Aucun texte alternatif fourni pour l'envoi : la règle du texte alternatif n'a pas été contrôlée." });
    return;
  }
  if (alt.length < ALT_MIN || alt.length > ALT_MAX) b(`Le texte alternatif fait ${alt.length} caractères : de ${ALT_MIN} à ${ALT_MAX} attendus.`);
  const inscrit = normaliser(e.epingle.titreVisuel ?? e.epingle.titre);
  const altNorm = normaliser(alt);
  if (inscrit && !altNorm.includes(inscrit)) b("Le texte alternatif ne cite pas le titre inscrit sur le visuel.");
  const reste = altNorm.replace(inscrit, " ").replace(/\b(image|verticale|avec|le|titre|et|l|adresse|axion|ia|com)\b/g, " ").replace(/\s+/g, " ").trim();
  if (MODELE_ALT_GENERIQUE.test(alt) || reste.length < 25) {
    const message = "Le texte alternatif ne décrit pas le visuel : il se limite à la formule « image verticale avec le titre… et l'adresse axion-ia.com ».";
    if (envoi) sortie.push({ regle: 7, gravite: "avertissement", message });
    else b(message);
  }
}

function reglesAutres(e: EntreeControleDepart, sortie: Constat[]): void {
  const b = (message: string) => sortie.push({ regle: 9, gravite: "bloquant", message });
  const autres = (e.autres ?? []).filter((a) => !(e.epingle.id && a.id === e.epingle.id) && !a.textesSeulement);
  const titre = normaliser(e.epingle.titre);
  if (titre && autres.some((a) => normaliser(a.titre) === titre)) b("Une autre épingle porte déjà exactement ce titre.");
  const cible = adresseNormalisee(e.epingle.lien);
  const semaine = e.epingle.dateEnvoi ? lundiDeLaSemaine(e.epingle.dateEnvoi) : undefined;
  if (cible && semaine) {
    const memeSemaine = autres.filter((a) => a.dateEnvoi && adresseNormalisee(a.lien) === cible && lundiDeLaSemaine(a.dateEnvoi) === semaine);
    if (memeSemaine.length + 1 > MAX_PAR_PAGE_PAR_SEMAINE) b(`Cette page cible aurait déjà ${memeSemaine.length + 1} épingles programmées ou envoyées la même semaine : ${MAX_PAR_PAGE_PAR_SEMAINE} au plus.`);
  }
}

/** Mois (AAAA-MM, jour de Paris) d'un instant ISO. */
export function moisDe(iso: string): string | undefined {
  const l = lundiDeLaSemaine(iso);
  if (!l || !Number.isFinite(Date.parse(iso))) return undefined;
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).format(new Date(Date.parse(iso)));
}

/**
 * Règles 15 à 19 : unicité de la description. Compare aux autres épingles de la même semaine ET du même mois
 * (sans date d'un côté ou de l'autre : comparée quand même). Page non lue ou description absente : règle sautée.
 */
function reglesUnicite(e: EntreeControleDepart, page: PageLue, sortie: Constat[]): void {
  const date = e.epingle.dateEnvoi;
  const semaine = date ? lundiDeLaSemaine(date) : undefined;
  const mois = date ? moisDe(date) : undefined;
  const autres = (e.autres ?? [])
    .filter((a) => !(e.epingle.id && a.id === e.epingle.id))
    .filter((a) => !a.dateEnvoi || !date || (!!semaine && lundiDeLaSemaine(a.dateEnvoi) === semaine) || (!!mois && moisDe(a.dateEnvoi) === mois) || (!semaine && !mois));
  const lue = page.etat === "lue" ? page.html : undefined;
  const constats = controlerUnicite({
    description: e.epingle.description,
    autres,
    metaPage: lue ? metaContenu(lue, "name", "description")[0]?.trim() : undefined,
    textePage: lue ? texteDuMain(lue) : undefined,
  });
  for (const c of constats) {
    // Juste avant l'envoi, un texte déjà validé n'est jamais refusé : avertissement (comme la formule générique de la règle 7).
    const gravite = e.moment === "envoi" ? "avertissement" : c.gravite;
    sortie.push({ regle: c.regle, gravite, message: c.message, code: c.code });
  }
}

/** Règle 12 bis : `<figure data-epingle="<visuelId>">` avec une image conforme, et un `ImageObject` `#infographie-<visuelId>` complet. */
function regle12bis(e: EntreeControleDepart, html: string, sortie: Constat[]): void {
  const demande = e.epingle.imageSurSite;
  if (!demande) return;
  const id = demande.visuelId;
  const ajouter = (gravite: Gravite, message: string) => sortie.push({ regle: 12, gravite, message: `Image de l'épingle sur la page : ${message}`, code: "12bis" });
  const grave: Gravite = (e.reglages?.imageSurPageBloquant ?? REGLAGES_PAR_DEFAUT.imageSurPageBloquant) ? "bloquant" : "avertissement";
  const echappe = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const figure = new RegExp(`<figure\\b[^>]*\\bdata-epingle\\s*=\\s*["']${echappe}["'][^>]*>([\\s\\S]*?)</figure\\s*>`, "i").exec(sansScripts(htmlDuMain(html)));
  const lacunes: string[] = [];
  if (!figure) lacunes.push("aucune <figure data-epingle> pour cette épingle");
  else {
    const img = balises(figure[1], "img")[0];
    const alt = (img?.alt ?? "").replace(/\s+/g, " ").trim();
    if (!img || !(img.src ?? "").includes("/image-bank/")) lacunes.push("pas d'<img> dont le src vienne de /image-bank/");
    else {
      if (!img.width || !img.height) lacunes.push("<img> sans width et height");
      if ((img.loading ?? "").toLowerCase() !== "lazy") lacunes.push('<img> sans loading="lazy"');
      if (alt.length < 80 || alt.length > 500) lacunes.push(`texte alternatif de ${alt.length} caractères (de 80 à 500 attendus)`);
    }
    if (!/<figcaption\b/i.test(figure[1])) lacunes.push("pas de <figcaption>");
  }
  const objets = blocsJsonLd(html).objets.filter((o) => typesDe(o).includes("ImageObject") && typeof o["@id"] === "string" && (o["@id"] as string).endsWith(`#infographie-${id}`));
  const champs = ["contentUrl", "width", "height", "caption", "license", "creditText", "author"];
  if (!objets.some((o) => champs.every((k) => o[k] !== undefined && o[k] !== ""))) lacunes.push(`pas d'ImageObject #infographie-${id} complet (${champs.join(", ")})`);
  if (lacunes.length === 0) return;
  // Plus ancienne que les 8 plus récentes de sa page : pas en faute (la page n'en affiche que 8), jamais bloquant.
  if ((demande.rang ?? 0) > PLAFOND_IMAGES_PAGE) ajouter("avertissement", `hors plafond (rang ${demande.rang}, ${PLAFOND_IMAGES_PAGE} images au plus affichées par page).`);
  else ajouter(grave, `${lacunes.join(" ; ")}.`);
}

function avertissementsPage(e: EntreeControleDepart, page: Extract<PageLue, { etat: "lue" }>, sortie: Constat[]): void {
  const a = (regle: number, message: string) => sortie.push({ regle, gravite: "avertissement", message });
  const html = page.html;
  // 10 : title, meta description, H2.
  const titre = titreDeLaPage(html)?.trim() ?? "";
  if (titre.length < TITRE_PAGE_MIN || titre.length > TITRE_PAGE_MAX) a(10, `Le title de la page fait ${titre.length} caractères : de ${TITRE_PAGE_MIN} à ${TITRE_PAGE_MAX} conseillés.`);
  const meta = metaContenu(html, "name", "description")[0]?.trim() ?? "";
  if (meta.length < META_MIN || meta.length > META_MAX) a(10, `La meta description fait ${meta.length} caractères : de ${META_MIN} à ${META_MAX} conseillés.`);
  else if (/(…|\.\.\.)$/.test(meta)) a(10, "La meta description finit par « … » : elle est coupée.");
  if (h2De(html).length < H2_MIN) a(10, `La page a moins de ${H2_MIN} sous-titres H2.`);
  // 12 : infographie.
  if (e.epingle.infographie) {
    const imgs = balises(htmlDuMain(html), "img");
    const bonne = imgs.find((i) => (i.alt ?? "").trim().length >= 10 && /[àâçéèêëîïôûùüœ]|\b(le|la|les|de|des|du|un|une|et|pour|avec|sur)\b/i.test(i.alt));
    if (!bonne) a(12, "Infographie : aucune image de la page n'a un texte alternatif en français.");
    const ld = blocsJsonLd(html).objets.filter((o) => typesDe(o).includes("ImageObject"));
    const complet = ld.some((o) => ["contentUrl", "width", "height", "caption", "license"].every((k) => o[k] !== undefined && o[k] !== ""));
    if (!complet) a(12, "Infographie : pas d'ImageObject complet (contentUrl, width, height, caption, license).");
  }
  regle12bis(e, html, sortie);
  // 13 : fraîcheur et date visible.
  const objets = blocsJsonLd(html).objets;
  const modif = [...objets.map((o) => o.dateModified), ...metaContenu(html, "property", "article:modified_time")].find((v): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)));
  const maintenant = Date.parse(e.maintenant);
  if (!modif) a(13, "Aucune date de modification (dateModified) trouvée sur la page.");
  else if (Number.isFinite(maintenant) && maintenant - Date.parse(modif) > MOIS_FRAICHEUR * 30.44 * 86400000) a(13, `La page n'a pas été modifiée depuis plus de ${MOIS_FRAICHEUR} mois.`);
  if (!/<time\b/i.test(htmlDuMain(html))) a(13, "Aucune date visible (balise time) dans le contenu de la page.");
  // 14 : og:image et og:type.
  const largeur = Number(metaContenu(html, "property", "og:image:width")[0]);
  if (!metaContenu(html, "property", "og:image")[0]) a(14, "La page n'a pas d'image og:image.");
  else if (!Number.isFinite(largeur) || largeur < OG_LARGEUR_MIN) a(14, `L'image og:image doit faire ${OG_LARGEUR_MIN} px de large au moins (largeur lue : ${Number.isFinite(largeur) ? largeur : "non déclarée"}).`);
  if (genreDePage(e.epingle.lien) === "blog") {
    if (metaContenu(html, "property", "og:type")[0] !== "article") a(14, "Page de blog : og:type devrait valoir « article ».");
    if (!metaContenu(html, "property", "article:published_time")[0]) a(14, "Page de blog : article:published_time est absent.");
  }
}

function avertissementsSitemaps(e: EntreeControleDepart, sortie: Constat[]): void {
  const a = (message: string) => sortie.push({ regle: 11, gravite: "avertissement", message });
  if (!e.sitemaps) {
    a("Les sitemaps n'ont pas pu être lus : présence de la page non vérifiée.");
    return;
  }
  const cible = adresseNormalisee(e.epingle.lien);
  const dans = (liste: readonly string[]) => liste.some((x) => adresseNormalisee(x) === cible);
  if (!dans(e.sitemaps.pages)) a("La page n'est dans aucun sitemap.");
  else if (!dans(e.sitemaps.pagesAvecImage)) a("La page est dans le sitemap mais pas dans le sitemap des images.");
}

/** Lien de page du site à contrôler hors Pinterest : https://<hôte>/fr/… avec un chemin. La racine, « /fr » seul ou avec paramètre ne sont pas contrôlés. */
export function lienDePageFr(lien: string, hote: string = HOTE_SITE): boolean {
  try {
    const u = new URL(lien.trim());
    return u.protocol === "https:" && u.hostname.toLowerCase() === hote && /^\/fr\/./.test(u.pathname);
  } catch {
    return false;
  }
}

/** Contrôle complet. Ne lève jamais : toute erreur interne devient un avertissement « contrôle non fait ». */
export function controlerEpingleAvantDepart(e: EntreeControleDepart): ResultatControleDepart {
  const reglages = { ...REGLAGES_PAR_DEFAUT, ...e.reglages };
  const hote = e.hote ?? HOTE_SITE;
  const constats: Constat[] = [];
  let incertain = false;
  // Hors Pinterest : seuls les liens https://axion-ia.com/fr/… sont contrôlés ; tout autre lien est accepté comme avant.
  if (e.reseau !== undefined && e.reseau !== "pinterest" && !lienDePageFr(e.epingle.lien, hote)) return { ok: true, bloquants: [], avertissements: [], incertain: false };
  try {
    reglesPageSeule(e, hote, constats);
    const toutReseau = e.reseau === undefined || e.reseau === "pinterest";
    if (e.page.etat === "lue") {
      reglesPage(e, hote, e.page, constats);
      if (toutReseau) {
        reglesAutres(e, constats);
        reglesUnicite(e, e.page, constats);
        avertissementsPage(e, e.page, constats);
        if (e.moment !== "envoi") avertissementsSitemaps(e, constats);
      }
    } else {
      incertain = true;
      constats.push({ regle: 1, gravite: "avertissement", message: `Page cible non vérifiée (${e.page.raison}) : l'épingle n'est pas bloquée.` });
      if (toutReseau) {
        // Règles qui ne demandent aucune lecture de la page.
        reglesTitre(e, e.epingle.titre.trim(), undefined, constats);
        reglesAlt(e, constats);
        reglesAutres(e, constats);
        reglesUnicite(e, e.page, constats);
      }
    }
  } catch {
    incertain = true;
    constats.push({ regle: 0, gravite: "avertissement", message: "Le contrôle n'a pas pu être mené jusqu'au bout : l'épingle n'est pas bloquée." });
  }
  // Gravité finale : l'interrupteur global éteint = tout en avertissement ; la règle 5 n'est bloquante que si on le demande.
  const finaux = constats.map((c): Constat => (c.gravite === "bloquant" && (!reglages.bloquantes || (c.regle === 5 && !reglages.jsonLdBloquant)) ? { ...c, gravite: "avertissement" } : c));
  const bloquants = finaux.filter((c) => c.gravite === "bloquant");
  return { ok: bloquants.length === 0, bloquants, avertissements: finaux.filter((c) => c.gravite === "avertissement"), incertain };
}

/** Phrase en français pour un refus : toutes les raisons bloquantes, numérotées. */
export const phraseRefusControle = (r: ResultatControleDepart): string =>
  r.ok ? "" : `Contrôle avant départ : ${r.bloquants.map((c) => `règle ${c.regle} — ${c.message}`).join(" ")}`;
