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

export const REFERENTIEL_CHIFFRES: readonly EntreeReferentiel[] = [];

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
