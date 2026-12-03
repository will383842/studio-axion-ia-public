/**
 * GUIDES PDF (T11, PR 3) · relecture automatique des guides : interrupteur, état gardé et pastille de l'écran des mots.
 * Module PUR (aucune base, aucun réseau). L'état de la relecture est gardé dans un paramètre à part
 * (`guides.relecture.<mot>`), pour ne rien changer aux versions de rédaction ni à `types.ts`.
 */
export const VARIABLE_INTERRUPTEUR_RELECTURE_AUTO = "GUIDES_RELECTURE_AUTO_ENABLED";
export const PREFIXE_PARAM_RELECTURE = "guides.relecture.";
export const VARIABLE_LIEN_PDF = "GUIDES_PDF_LIEN_BASE";
const LONGUEUR_MAX_INTERRUPTEUR = 16;
const MAX_RAISONS = 10;
const MAX_CAR_RAISON = 300;

type Env = Record<string, string | undefined>;

/** Seul le texte exact « true » allume (défaut éteint : l'ancien parcours « À valider » par une personne reste tel quel). */
export function guidesRelectureAutoActive(env: Env = process.env): boolean {
  const v = env[VARIABLE_INTERRUPTEUR_RELECTURE_AUTO];
  return typeof v === "string" && v.length <= LONGUEUR_MAX_INTERRUPTEUR && v === "true";
}

/** Verdict gardé pour UNE version (et son empreinte) : une version déjà jugée n'est jamais relue deux fois. */
export interface EtatRelectureAuto {
  version: number;
  empreinte: string;
  etat: "alerte" | "valide";
  raisons: string[];
  relueLe: string;
}

export function lireEtatRelecture(v: unknown): EtatRelectureAuto | null {
  const o = v as Partial<EtatRelectureAuto> | null;
  if (!o || typeof o !== "object" || typeof o.version !== "number" || typeof o.empreinte !== "string") return null;
  if (o.etat !== "alerte" && o.etat !== "valide") return null;
  const raisons = Array.isArray(o.raisons) ? o.raisons.filter((r): r is string => typeof r === "string").slice(0, MAX_RAISONS) : [];
  return { version: o.version, empreinte: o.empreinte, etat: o.etat, raisons, relueLe: typeof o.relueLe === "string" ? o.relueLe : "" };
}

/** Raison brute (« [code] message ») → phrase en français simple. Jamais le code technique à l'écran. */
export function raisonLisible(brute: string): string {
  const m = /^\[([a-z0-9-]+)\]\s*(.*)$/i.exec(brute.trim());
  const code = m?.[1]?.toLowerCase() ?? "";
  const message = (m ? m[2] : brute).trim().slice(0, MAX_CAR_RAISON);
  if (code === "relecture-ia") return `La relecture signale : ${message}`;
  if (m) return message ? `Le texte ne respecte pas une règle : ${message}` : "Le texte ne respecte pas une règle du Studio.";
  return message || "Le guide a besoin d'être revu.";
}

export type PastilleGuide =
  | { etat: "pret"; libelle: "Guide prêt"; lien: string | null }
  | { etat: "a_revoir"; libelle: "À revoir"; raisons: string[] }
  | { etat: "preparation"; libelle: "En préparation" };

export interface EntreePastille {
  derniere: { version: number; statut: string } | null;
  fabrique: { version: number; cheminPdf: string | null } | null;
  relecture: EtatRelectureAuto | null;
}

/** Adresse du PDF = base publique (https, posée par l'opérateur) + chemin dérivé ; sans base valide : pas de lien. */
export function lienPdf(base: string | undefined, chemin: string | null): string | null {
  const b = base?.trim();
  if (!chemin || !b || !/^https:\/\/[^\s]+$/i.test(b) || chemin.includes("..") || chemin.startsWith("/")) return null;
  return `${b.replace(/\/+$/, "")}/${chemin}`;
}

/** Vert : PDF fabriqué pour la dernière version validée. Orange : la relecture a bloqué la dernière version. Sinon neutre. */
export function calculerPastille(e: EntreePastille, base?: string): PastilleGuide {
  const d = e.derniere;
  if (d && d.statut === "Validé" && e.fabrique && e.fabrique.version === d.version) return { etat: "pret", libelle: "Guide prêt", lien: lienPdf(base, e.fabrique.cheminPdf) };
  if (d && d.statut !== "Validé" && e.relecture && e.relecture.etat === "alerte" && e.relecture.version === d.version) {
    const raisons = e.relecture.raisons.map(raisonLisible);
    return { etat: "a_revoir", libelle: "À revoir", raisons: raisons.length ? raisons : ["Le guide a besoin d'être revu."] };
  }
  return { etat: "preparation", libelle: "En préparation" };
}
