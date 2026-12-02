/**
 * SEO/GEO d'une publication réseau : service PUR (aucun réseau, aucun dépôt, aucun import).
 * Règles de Will : français seulement ; jamais la ville interdite ni la promesse de gain interdite ;
 * positionnement « partout en France » (seulement sans ville) ; Axion-IA = start-up avec collaborateurs.
 */

export type ReseauSeo = "pinterest" | "instagram" | "facebook" | "linkedin";

export interface EntreeSeoGeo {
  reseau: ReseauSeo;
  titre: string;
  texte: string;
  ville?: string;
  lienCible: string;
  /** Jour au format AAAA-MM-JJ. */
  jour: string;
  /** URL de l'image (Pinterest : devient le contentUrl du JSON-LD). */
  imageUrl?: string;
}

export interface QuestionReponse {
  question: string;
  reponse: string;
}

export interface SortieSeoGeo {
  texteAlternatif: string;
  nomFichier: string;
  utm: { utm_source: string; utm_medium: "social"; utm_campaign: string };
  lienAvecUtm: string;
  premierCommentaire: string;
  questionsReponsesIA: QuestionReponse[];
  jsonLd: Record<string, unknown>;
}

const PREP = "(?:(?<![\\p{L}])(?:à|de|du|pour|en|vers|sur|dans)\\s+|(?<![\\p{L}])d['’])?";
const INTERDITS: RegExp[] = [
  new RegExp(`${PREP}gren[o0]bl(?:e|ois|oise|oises)?(?![\\p{L}])`, "giu"),
  /aucun\s+gain\s+garanti/giu,
  new RegExp(`${PREP}(?<![\\p{L}])estonie(?![\\p{L}])`, "giu"),
  /(?<![\p{L}])estonien(?:ne)?s?(?![\p{L}])/giu,
  /(?<![\p{L}])O[Üü](?![\p{L}])/gu,
  /(?<![\p{L}])lui[-‐‑\s]m[êe]me(?![\p{L}])/giu,
  /(?<![\p{L}])son\s+[ée]quipe(?![\p{L}])/giu,
  /(?<![\p{L}])williams[\s\-‐‑]+seul(?![\p{L}])/giu,
];

/** Vrai si le texte contient un terme interdit (test direct, sans nettoyage). */
export function contientInterdit(s: string): boolean {
  const t = s.normalize("NFC");
  return INTERDITS.some((re) => new RegExp(re.source, re.flags.replace("g", "")).test(t));
}

/** Retire tout terme interdit (jamais écrit dans une sortie). Garde les sauts de ligne. */
export function nettoyerInterdits(s: string): string {
  let r = s.normalize("NFC");
  for (const re of INTERDITS) r = r.replace(re, "");
  return r
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/(?<![\p{L}])(?:et|ou)[ \t]*(?=[,.;:!?]|\n|$)/giu, "")
    .replace(/(^|[.!?\n])[ \t]*[,.;:]+[ \t]*/g, "$1 ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]*(?:et|ou)[ \t]+/i, "")
    .trim();
}

function coupe(s: string, max: number): string {
  if (s.length <= max) return s;
  const c = s.slice(0, max - 1);
  const i = c.lastIndexOf(" ");
  return (i > max * 0.5 ? c.slice(0, i) : c).replace(/[\s,;:.-]+$/, "") + "…";
}

/** Coupe dédiée aux slugs : sans ellipse, de préférence entre deux mots, reste [a-z0-9-]. */
function coupeSlug(s: string, max: number): string {
  if (s.length <= max) return s.replace(/-+$/, "");
  let c = s.slice(0, max);
  if (s[max] !== "-") {
    const i = c.lastIndexOf("-");
    if (i > max * 0.5) c = c.slice(0, i);
  }
  return c.replace(/-+$/, "");
}

export function slugifier(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const MOTS_VIDES = new Set(["le", "la", "les", "un", "une", "des", "du", "de", "et", "en", "au", "aux", "pour", "par", "sur", "dans", "que", "qui", "vos", "votre", "est", "sont", "avec", "ce", "ces", "se", "sa", "son", "ses", "ou"]);

function motsCles(s: string, n: number): string[] {
  const vus: string[] = [];
  for (const m of slugifier(s).split("-")) {
    if (m.length < 3 || MOTS_VIDES.has(m) || vus.includes(m)) continue;
    vus.push(m);
    if (vus.length >= n) break;
  }
  return vus;
}

function phrases(texte: string): string[] {
  return texte
    .replace(/#\S+/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .split(/(?<=[.!?])[ \t]+|\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 15);
}

function urlValide(lien: string, nom: string): URL {
  let u: URL;
  try {
    u = new URL(lien);
  } catch {
    throw new Error(`${nom} invalide`);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error(`${nom} invalide`);
  return u;
}

function jourValide(jour: string): void {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour);
  if (!m) throw new Error("jour invalide");
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error("jour invalide");
}

function lienPropre(lien: string): string {
  const u = urlValide(lien, "lienCible");
  for (const k of [...u.searchParams.keys()]) if (k.toLowerCase().startsWith("utm_")) u.searchParams.delete(k);
  return u.toString();
}

function ajouterUtm(lien: string, utm: Record<string, string>): string {
  const u = urlValide(lien, "lienCible");
  for (const [k, v] of Object.entries(utm)) u.searchParams.set(k, v);
  return u.toString();
}

/** Hashtags : accents conservés (NFC), lettres et chiffres seulement. */
function hashtags(titre: string): string[] {
  const mot = titre
    .normalize("NFC")
    .split(/[^\p{L}\p{N}]+/u)
    .map((m) => m.toLowerCase())
    .find((m) => m.length >= 3 && !MOTS_VIDES.has(slugifier(m)) && !/^\d+$/.test(m));
  const base = ["IA", "PME"];
  base.push(mot ? mot.charAt(0).toUpperCase() + mot.slice(1) : "PartoutEnFrance");
  return [...new Set(base)].map((h) => `#${h}`);
}

const PLAFONDS = {
  titre: { pinterest: 100, instagram: 110, facebook: 110, linkedin: 110 },
  description: { pinterest: 500, instagram: 2200, facebook: 2200, linkedin: 3000 },
  commentaire: { pinterest: 500, instagram: 2200, facebook: 2000, linkedin: 1250 },
} as const;

export function construireSeoGeo(e: EntreeSeoGeo): SortieSeoGeo {
  jourValide(e.jour);
  const propre = lienPropre(e.lienCible);
  const image = e.imageUrl ? urlValide(e.imageUrl, "imageUrl").toString() : undefined;
  const titre = nettoyerInterdits(e.titre);
  const texte = nettoyerInterdits(e.texte);
  const ville = nettoyerInterdits(e.ville ?? "") || undefined;
  const ph = phrases(texte);
  const plafondTitre = PLAFONDS.titre[e.reseau];
  const lieuFin = ville ? `à ${ville}` : "partout en France";

  // Texte alternatif : décrit l'image, jamais « image de », ≤ 120 caractères.
  const alt = `${titre} : conseil IA pour TPE et PME ${lieuFin}`.replace(/^(image|photo|illustration)\s+(de|d')\s*/i, "");
  const texteAlternatif = coupe(alt, 120);

  // Nom de fichier : slug ASCII, mots-clés, ≤ 60 caractères, sans ellipse.
  const ext = e.reseau === "pinterest" ? "jpg" : "webp";
  const mots = [...motsCles(titre, 5), "ia", "pme", (ville && slugifier(ville)) || "france"];
  const racine = coupeSlug([...new Set(mots)].join("-"), 60 - (ext.length + 1)) || "publication";
  const nomFichier = `${racine}.${ext}`;

  // Le titre nettoyé peut encore former un terme interdit une fois la ponctuation devenue tiret (« Williams, seul ») :
  // on teste le slug brut, tirets lus comme espaces ; si interdit, la campagne se réduit à la date.
  const slugTitre = slugifier(titre);
  const campagne = contientInterdit(slugTitre.replace(/-/g, " ")) ? e.jour : coupeSlug(`${e.jour}-${slugTitre}`, 80);
  const utm = { utm_source: e.reseau, utm_medium: "social" as const, utm_campaign: campagne };
  const lienAvecUtm = ajouterUtm(e.lienCible, utm);

  let prefixe: string;
  let suffixe = "";
  switch (e.reseau) {
    case "pinterest":
      prefixe = "Le guide complet :";
      break;
    case "instagram":
      prefixe = `Le détail pour votre entreprise, ${lieuFin} :`;
      suffixe = ` ${hashtags(titre).join(" ")}`;
      break;
    case "linkedin":
      prefixe = "Pour aller plus loin, avec des exemples concrets pour les TPE et PME :";
      break;
    default:
      prefixe = "Et chez vous, par quoi commenceriez-vous avec l'IA ? Notre réponse détaillée :";
  }
  let premierCommentaire = `${nettoyerInterdits(prefixe)} ${lienAvecUtm}${suffixe}`;
  if (premierCommentaire.length > PLAFONDS.commentaire[e.reseau]) premierCommentaire = lienAvecUtm;

  // Questions-réponses pour les IA : 2 paires distinctes.
  const reponse1 = coupe(ph[0] ?? texte, 220) || titre;
  let reponse2 = coupe(ph.find((p) => coupe(p, 220) !== reponse1) ?? "", 220);
  if (!reponse2) {
    reponse2 = `Oui : ces conseils s'adaptent à une TPE comme à une PME ${lieuFin}, et les collaborateurs gardent la main.`;
  }
  const qr: QuestionReponse[] = [
    { question: coupe(`${titre.replace(/[?.!\s]+$/, "")} : de quoi s'agit-il ?`, 140), reponse: reponse1 },
    { question: `Cela convient-il à une TPE ou une PME ${lieuFin} ?`, reponse: reponse2 },
  ];

  const description = coupe(texte.replace(/#\S+/g, " ").replace(/\s+/g, " ").trim() || titre, PLAFONDS.description[e.reseau]);

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": e.reseau === "pinterest" ? "ImageObject" : "SocialMediaPosting",
    name: coupe(titre, plafondTitre),
    description,
    inLanguage: "fr",
    url: propre,
    datePublished: e.jour,
    ...(e.reseau === "pinterest" ? { ...(image ? { contentUrl: image } : {}), caption: texteAlternatif } : { headline: coupe(titre, 110) }),
    publisher: { "@type": "Organization", name: "Axion-IA", ...(ville ? {} : { areaServed: { "@type": "Country", name: "France" } }) },
    ...(ville ? { contentLocation: { "@type": "Place", name: ville } } : {}),
  };

  return {
    texteAlternatif,
    nomFichier,
    utm,
    lienAvecUtm,
    premierCommentaire,
    questionsReponsesIA: qr.map((q) => ({ question: nettoyerInterdits(q.question), reponse: nettoyerInterdits(q.reponse) })),
    jsonLd,
  };
}
