/**
 * St-2 · TABLE DES 301 du site pour les pages secteur × prestation (module PUR). Copie à l'identique de
 * `src/lib/redirections/secteurs-prestations-vides.ts` du site (#2694) : le site refait le même calcul et refuse (422) si le
 * chemin du Studio diffère. Ces pages croisées sont redirigées vers le pilier du secteur : l'image s'y affiche.
 * Une valeur ajoutée côté site s'ajoute ici (même ordre, mêmes noms).
 */
export const SECTEURS_REDIRIGES = [
  "comptabilite_finance",
  "btp_immobilier",
  "restauration_hotellerie",
  "sante_medecine",
  "juridique",
  "commerce_retail",
  "industrie_logistique",
  "artisanat_services",
  "rh_recrutement",
  "collectivites_public",
] as const;

export const PRESTATIONS_REDIRIGEES = ["audit", "implementation", "un-a-un", "sites-web-augmentes", "interventions-formations"] as const;

const RE_CROISEE = new RegExp(`^(?:/(?:fr|en))?/secteurs/(${SECTEURS_REDIRIGES.join("|")})/(?:${PRESTATIONS_REDIRIGEES.join("|")})$`);

/** Cible FR (`/fr/secteurs/<secteur>`) si `chemin` (sans paramètres) est une page croisée redirigée ; sinon `null`. */
export function cibleSecteurPrestationVide(chemin: string): string | null {
  const m = RE_CROISEE.exec(chemin);
  return m ? `/fr/secteurs/${m[1]}` : null;
}
