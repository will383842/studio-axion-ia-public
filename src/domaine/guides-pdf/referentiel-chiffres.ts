/**
 * GUIDES PDF (livre, S1) · référentiel des chiffres vérifiés. Module PUR, rien de privé. Seul endroit où un chiffre
 * (et un « % ») peut entrer dans un guide v2 : la rédaction ne choisit que des `ref`, le texte vient d'ici, mot pour mot.
 * LIVRÉ VIDE par S1 ; rempli par S1b (chaque entrée lue à sa source, publiée il y a 36 mois au plus).
 */
import type { ChiffreGuide } from "./guide-contenu-v2";

export interface EntreeReferentiel {
  id: string;
  valeur: string;
  libelle: string;
  source: string;
  url: string;
  /** AAAA-MM-JJ */
  datePublication: string;
  /** AAAA-MM-JJ : dernier jour où l'URL a été lue. */
  verifieLe: string;
  themes: string[];
}

export const DOMAINES_AUTORISES = ["insee.fr", "bpifrance-lelab.fr", "francenum.gouv.fr", "ec.europa.eu", "cnil.fr", "economie.gouv.fr", "oecd.org"] as const;

export const REFERENTIEL_CHIFFRES: readonly EntreeReferentiel[] = [
  {
    id: "insee-ia-entreprises-2025",
    valeur: "18 %",
    libelle: "Part des entreprises de 10 salariés ou plus implantées en France qui déclarent utiliser au moins une technologie d'intelligence artificielle en 2025",
    source: "Insee, Insee Première n° 2120 (TIC dans les entreprises en 2025)",
    url: "https://www.insee.fr/fr/statistiques/9025878",
    datePublication: "2026-07-21",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption"],
  },
  {
    id: "insee-ia-10-49-salaries-2025",
    valeur: "15 %",
    libelle: "Part des entreprises de 10 à 49 salariés implantées en France qui utilisent l'intelligence artificielle en 2025",
    source: "Insee, Insee Première n° 2120 (TIC dans les entreprises en 2025)",
    url: "https://www.insee.fr/fr/statistiques/9025878",
    datePublication: "2026-07-21",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "taille"],
  },
  {
    id: "insee-ia-50-249-salaries-2025",
    valeur: "31 %",
    libelle: "Part des entreprises de 50 à 249 salariés implantées en France qui utilisent l'intelligence artificielle en 2025",
    source: "Insee, Insee Première n° 2120 (TIC dans les entreprises en 2025)",
    url: "https://www.insee.fr/fr/statistiques/9025878",
    datePublication: "2026-07-21",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "taille"],
  },
  {
    id: "insee-ia-250-salaries-2025",
    valeur: "58 %",
    libelle: "Part des entreprises de 250 salariés ou plus implantées en France qui utilisent l'intelligence artificielle en 2025",
    source: "Insee, Insee Première n° 2120 (TIC dans les entreprises en 2025)",
    url: "https://www.insee.fr/fr/statistiques/9025878",
    datePublication: "2026-07-21",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "taille"],
  },
  {
    id: "insee-frein-ia-utilite-2025",
    valeur: "71 %",
    libelle: "Part des entreprises n'utilisant pas l'IA qui citent le manque d'utilité comme raison, en 2025 (raison la plus citée)",
    source: "Insee, Insee Première n° 2120 (TIC dans les entreprises en 2025)",
    url: "https://www.insee.fr/fr/statistiques/9025878",
    datePublication: "2026-07-21",
    verifieLe: "2026-12-03",
    themes: ["ia", "freins"],
  },
  {
    id: "insee-frein-ia-expertise-2025",
    valeur: "54 %",
    libelle: "Part des entreprises n'utilisant pas l'IA qui évoquent le manque d'expertise, en 2025",
    source: "Insee, Insee Première n° 2120 (TIC dans les entreprises en 2025)",
    url: "https://www.insee.fr/fr/statistiques/9025878",
    datePublication: "2026-07-21",
    verifieLe: "2026-12-03",
    themes: ["ia", "freins", "competences"],
  },
  {
    id: "insee-frein-ia-compatibilite-2025",
    valeur: "38 %",
    libelle: "Part des entreprises n'utilisant pas l'IA qui évoquent l'incompatibilité avec leurs équipements, logiciels ou systèmes, en 2025",
    source: "Insee, Insee Première n° 2120 (TIC dans les entreprises en 2025)",
    url: "https://www.insee.fr/fr/statistiques/9025878",
    datePublication: "2026-07-21",
    verifieLe: "2026-12-03",
    themes: ["ia", "freins"],
  },
  {
    id: "insee-ia-entreprises-2024",
    valeur: "10 %",
    libelle: "Part des entreprises de 10 salariés ou plus implantées en France qui déclarent utiliser au moins une technologie d'IA en 2024",
    source: "Insee, Insee Première n° 2061 (TIC dans les entreprises en 2024)",
    url: "https://www.insee.fr/fr/statistiques/8604126",
    datePublication: "2025-07-01",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption"],
  },
  {
    id: "eurostat-ia-ue-2025",
    valeur: "20,0 %",
    libelle: "Part des entreprises de 10 salariés ou plus de l'Union européenne qui utilisaient l'intelligence artificielle en 2025",
    source: "Eurostat, actualité du 11 décembre 2025 sur l'usage de l'IA",
    url: "https://ec.europa.eu/eurostat/web/products-eurostat-news/w/ddn-20251211-2",
    datePublication: "2025-12-11",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "europe"],
  },
  {
    id: "eurostat-ia-danemark-2025",
    valeur: "42,0 %",
    libelle: "Part des entreprises de 10 salariés ou plus au Danemark qui utilisaient l'IA en 2025, taux le plus élevé de l'Union européenne",
    source: "Eurostat, actualité du 11 décembre 2025 sur l'usage de l'IA",
    url: "https://ec.europa.eu/eurostat/web/products-eurostat-news/w/ddn-20251211-2",
    datePublication: "2025-12-11",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "europe"],
  },
  {
    id: "francenum-ia-tpe-pme-2025",
    valeur: "26 %",
    libelle: "Part des TPE et PME qui déclarent avoir recours à des solutions d'intelligence artificielle en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "tpe-pme"],
  },
  {
    id: "francenum-ia-generative-2025",
    valeur: "22 %",
    libelle: "Part des TPE et PME qui utilisent l'intelligence artificielle générative en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["ia", "ia-generative", "tpe-pme"],
  },
  {
    id: "francenum-chatbots-2025",
    valeur: "14 %",
    libelle: "Part des TPE et PME qui utilisent des chatbots et assistants d'IA en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["ia", "tpe-pme"],
  },
  {
    id: "francenum-ia-1-4-salaries-2025",
    valeur: "23 %",
    libelle: "Part des entreprises de 1 à 4 salariés qui ont recours à l'intelligence artificielle en 2025",
    source: "France Num (DGE), L'IA s'invite dans les TPE et PME",
    url: "https://www.francenum.gouv.fr/magazine-du-numerique/lia-sinvite-dans-les-tpe-et-pme-un-essor-recent-mais-rapide",
    datePublication: "2026-06-04",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "taille", "tpe-pme"],
  },
  {
    id: "francenum-ia-50-249-salaries-2025",
    valeur: "42 %",
    libelle: "Part des entreprises de 50 à 249 salariés qui ont recours à l'intelligence artificielle en 2025 (baromètre France Num)",
    source: "France Num (DGE), L'IA s'invite dans les TPE et PME",
    url: "https://www.francenum.gouv.fr/magazine-du-numerique/lia-sinvite-dans-les-tpe-et-pme-un-essor-recent-mais-rapide",
    datePublication: "2026-06-04",
    verifieLe: "2026-12-03",
    themes: ["ia", "adoption", "taille", "tpe-pme"],
  },
  {
    id: "francenum-benefice-numerique-2025",
    valeur: "78 %",
    libelle: "Part des dirigeants de TPE et PME qui estiment que le numérique représente un bénéfice réel pour leur entreprise",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["numerique", "dirigeants", "tpe-pme"],
  },
  {
    id: "francenum-site-internet-2025",
    valeur: "65 %",
    libelle: "Part des TPE et PME qui possèdent un site internet présentant l'activité de l'entreprise, en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["visibilite", "numerique", "tpe-pme"],
  },
  {
    id: "francenum-reseau-social-2025",
    valeur: "66 %",
    libelle: "Part des TPE et PME qui possèdent au moins un compte sur un réseau social, en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["visibilite", "reseaux-sociaux", "tpe-pme"],
  },
  {
    id: "francenum-logiciel-facturation-2025",
    valeur: "69 %",
    libelle: "Part des TPE et PME équipées d'un logiciel de facturation en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["facturation", "gestion", "tpe-pme"],
  },
  {
    id: "francenum-factures-structurees-2025",
    valeur: "20 %",
    libelle: "Part des entreprises interrogées qui émettent leurs factures dans un format structuré permettant leur traitement automatique",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["facturation", "gestion", "tpe-pme"],
  },
  {
    id: "francenum-crainte-donnees-2025",
    valeur: "52 %",
    libelle: "Part des TPE et PME qui craignent la perte ou le piratage de leurs données",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["cybersecurite", "donnees", "tpe-pme"],
  },
  {
    id: "francenum-incident-cyber-2025",
    valeur: "36 %",
    libelle: "Part des entreprises interrogées qui déclarent avoir déjà été confrontées à un incident de cybersécurité",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["cybersecurite", "tpe-pme"],
  },
  {
    id: "francenum-competences-internes-2025",
    valeur: "55 %",
    libelle: "Part des TPE et PME qui disposent de compétences numériques en interne, en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["competences", "numerique", "tpe-pme"],
  },
  {
    id: "francenum-frein-temps-formation-2025",
    valeur: "55 %",
    libelle: "Part des entreprises qui citent le manque de temps comme principal frein à la formation numérique",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["competences", "formation", "freins", "tpe-pme"],
  },
  {
    id: "francenum-difficulte-prestataire-2025",
    valeur: "37 %",
    libelle: "Part des TPE et PME qui disent avoir du mal à trouver un prestataire numérique adapté, en 2025",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["prestataires", "freins", "tpe-pme"],
  },
  {
    id: "francenum-echantillon-2025",
    valeur: "11 021 entreprises",
    libelle: "Nombre d'entreprises répondantes au baromètre France Num 2025, dont 3 043 PME et 7 978 TPE",
    source: "France Num (DGE), Baromètre France Num 2025",
    url: "https://www.francenum.gouv.fr/guides-et-conseils/strategie-numerique/comprendre-le-numerique/barometre-france-num-2025-le",
    datePublication: "2025-09-15",
    verifieLe: "2026-12-03",
    themes: ["methodologie", "tpe-pme"],
  },
];

export const CHIFFRES_MAX = 4;

/** https, sans identifiants, sur un domaine autorisé ou l'un de ses sous-domaines (jamais « insee.fr.exemple.com »). */
export function urlSourceAutorisee(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "") return false;
  const h = u.hostname.toLowerCase();
  return DOMAINES_AUTORISES.some((d) => h === d || h.endsWith(`.${d}`));
}

export type ResultatHydratation = { ok: true; chiffres: ChiffreGuide[] } | { ok: false; raison: "ref_inconnue" | "ref_en_double" | "trop_de_refs" };

/** Transforme des `ref` choisies par la rédaction en entrées `chiffres` copiées à l'identique du référentiel. */
export function hydraterChiffres(refs: readonly string[], referentiel: readonly EntreeReferentiel[] = REFERENTIEL_CHIFFRES): ResultatHydratation {
  if (refs.length > CHIFFRES_MAX) return { ok: false, raison: "trop_de_refs" };
  if (new Set(refs).size !== refs.length) return { ok: false, raison: "ref_en_double" };
  const chiffres: ChiffreGuide[] = [];
  for (const ref of refs) {
    const e = referentiel.find((x) => x.id === ref);
    if (!e) return { ok: false, raison: "ref_inconnue" };
    chiffres.push({ ref: e.id, valeur: e.valeur, libelle: e.libelle, source: e.source, url: e.url, datePublication: e.datePublication });
  }
  return { ok: true, chiffres };
}

/**
 * Remplace les `{ref}` d'une réponse brute du modèle par les entrées exactes du référentiel : seule la `ref` est crue, jamais
 * la valeur, le libellé ni la source rendus par le modèle. Réponse sans liste de `ref` exploitable : rendue telle quelle.
 */
export function hydraterChiffresBruts(brut: unknown): unknown {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return brut;
  const o = brut as { chiffres?: unknown };
  if (!Array.isArray(o.chiffres)) return brut;
  const refs = o.chiffres.map((x) => (x && typeof x === "object" ? (x as { ref?: unknown }).ref : undefined));
  if (!refs.every((r): r is string => typeof r === "string")) return brut;
  const h = hydraterChiffres(refs);
  return h.ok ? { ...o, chiffres: h.chiffres } : brut;
}
