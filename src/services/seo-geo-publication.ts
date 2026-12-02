/**
 * SEO/GEO d'une publication réseau : service PUR (aucun réseau, aucun dépôt, aucun import).
 * Règles de Will : français seulement ; jamais la ville interdite ni la promesse de gain interdite ;
 * positionnement « partout en France » ; Axion-IA = start-up avec collaborateurs.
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

const INTERDITS: RegExp[] = [/gren[o0]ble/gi, /aucun\s+gain\s+garanti/gi, /\bestonie\b/gi, /(?<![A-Za-z])O[Üü](?![A-Za-z])/g];

/** Retire tout terme interdit (jamais écrit dans une sortie). */
export function nettoyerInterdits(s: string): string {
  let r = s;
  for (const re of INTERDITS) r = r.replace(re, "");
  return r.replace(/\s{2,}/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
}

function coupe(s: string, max: number): string {
  if (s.length <= max) return s;
  const c = s.slice(0, max - 1);
  const i = c.lastIndexOf(" ");
  return (i > max * 0.5 ? c.slice(0, i) : c).replace(/[\s,;:.-]+$/, "") + "…";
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
    .split(/(?<=[.!?])\s+|\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 15);
}

function ajouterUtm(lien: string, utm: Record<string, string>): string {
  const [base, ancre] = lien.split("#", 2);
  const [chemin, requete = ""] = base.split("?", 2);
  const p = new URLSearchParams(requete);
  for (const [k, v] of Object.entries(utm)) p.set(k, v);
  return `${chemin}?${p.toString()}${ancre ? `#${ancre}` : ""}`;
}

function hashtags(titre: string): string[] {
  const mot = motsCles(titre, 1)[0];
  const base = ["IA", "PME"];
  if (mot) base.push(mot.charAt(0).toUpperCase() + mot.slice(1));
  else base.push("PartoutEnFrance");
  return [...new Set(base)].slice(0, 3).map((h) => `#${h}`);
}

export function construireSeoGeo(e: EntreeSeoGeo): SortieSeoGeo {
  const titre = nettoyerInterdits(e.titre);
  const texte = nettoyerInterdits(e.texte);
  const ville = nettoyerInterdits(e.ville ?? "") || undefined;
  const ph = phrases(texte);

  // Texte alternatif : décrit l'image, jamais « image de », ≤ 120 caractères.
  const lieu = ville ? ` à ${ville}` : " partout en France";
  const alt = `${titre} : conseil IA pour TPE et PME${lieu}`.replace(/^(image|photo|illustration)\s+(de|d')\s*/i, "");
  const texteAlternatif = coupe(alt, 120);

  // Nom de fichier : slug ASCII, mots-clés, ≤ 60 caractères.
  const ext = e.reseau === "pinterest" ? "jpg" : "webp";
  const mots = [...motsCles(titre, 5), "ia", "pme", ville ? slugifier(ville) : "france"];
  const racine = coupe([...new Set(mots)].join("-"), 60 - (ext.length + 1)).replace(/-+$/, "");
  const nomFichier = `${racine}.${ext}`;

  const campagne = coupe(`${slugifier(e.jour)}-${slugifier(titre)}`, 80).replace(/-+$/, "");
  const utm = { utm_source: e.reseau, utm_medium: "social" as const, utm_campaign: campagne };
  const lienAvecUtm = ajouterUtm(e.lienCible, utm);

  let premierCommentaire: string;
  switch (e.reseau) {
    case "pinterest":
      premierCommentaire = `Le guide complet : ${lienAvecUtm}`;
      break;
    case "instagram":
      premierCommentaire = `Le détail pour votre entreprise, partout en France : ${lienAvecUtm} ${hashtags(titre).join(" ")}`;
      break;
    case "linkedin":
      premierCommentaire = `Pour aller plus loin, avec des exemples concrets pour les TPE et PME : ${lienAvecUtm}`;
      break;
    default:
      premierCommentaire = `Et chez vous, par quoi commenceriez-vous avec l'IA ? Notre réponse détaillée : ${lienAvecUtm}`;
  }

  // Questions-réponses pour les IA : 2 paires courtes tirées du texte.
  const reponse1 = coupe(ph[0] ?? texte, 220) || titre;
  const reponse2 = coupe(ph[1] ?? ph[0] ?? texte, 220) || titre;
  const qr: QuestionReponse[] = [
    { question: coupe(`${titre.replace(/[?.!\s]+$/, "")} : de quoi s'agit-il ?`, 140), reponse: reponse1 },
    { question: `Cela convient-il à une TPE ou une PME${ville ? ` à ${ville}` : " partout en France"} ?`, reponse: reponse2 },
  ];

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": e.reseau === "pinterest" ? "ImageObject" : "SocialMediaPosting",
    name: titre,
    description: coupe(ph[0] ?? (texte || titre), 300),
    inLanguage: "fr",
    url: lienAvecUtm,
    datePublished: e.jour,
    ...(e.reseau === "pinterest" ? { contentUrl: lienAvecUtm, caption: texteAlternatif } : { headline: coupe(titre, 110) }),
    publisher: { "@type": "Organization", name: "Axion-IA", areaServed: { "@type": "Country", name: "France" } },
    ...(ville ? { contentLocation: { "@type": "Place", name: ville } } : {}),
  };

  return {
    texteAlternatif,
    nomFichier,
    utm,
    lienAvecUtm,
    premierCommentaire: nettoyerInterdits(premierCommentaire),
    questionsReponsesIA: qr.map((q) => ({ question: nettoyerInterdits(q.question), reponse: nettoyerInterdits(q.reponse) })),
    jsonLd,
  };
}
