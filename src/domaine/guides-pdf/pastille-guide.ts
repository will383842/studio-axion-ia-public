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
  /** Reprise de la fabrication du PDF (guide validé dont le PDF n'est pas parti) : même attente que la relecture. */
  repriseEssais?: number;
  repriseDernierEssai?: string;
}

/** Attente entre deux essais d'une relecture « indisponible » : AUCUN verdict (jamais lue comme un jugement). */
export interface AttenteRelecture {
  version: number;
  empreinte: string;
  essais: number;
  dernierEssai: string;
}
export const DELAI_ATTENTE_BASE_MS = 15 * 60_000;
export const MAX_ESSAIS_RELECTURE = 5;
export const RAISON_RELECTURE_IMPOSSIBLE = "Relecture impossible pour l'instant";

/** Lit l'entrée d'attente (sans `etat`). Toute autre forme : null. */
export function lireAttenteRelecture(v: unknown): AttenteRelecture | null {
  const o = v as (Partial<AttenteRelecture> & { etat?: unknown }) | null;
  if (!o || typeof o !== "object" || "etat" in o) return null;
  if (typeof o.version !== "number" || typeof o.empreinte !== "string" || typeof o.essais !== "number" || typeof o.dernierEssai !== "string") return null;
  if (!Number.isFinite(o.essais) || o.essais < 1) return null;
  return { version: o.version, empreinte: o.empreinte, essais: Math.floor(o.essais), dernierEssai: o.dernierEssai };
}

/** 15 min après le 1er échec, puis doublé à chaque échec (plafonné à 12 h). */
export function delaiAttenteMs(essais: number): number {
  const n = Math.max(1, Math.min(Math.floor(essais) || 1, 10));
  return Math.min(DELAI_ATTENTE_BASE_MS * 2 ** (n - 1), 12 * 3_600_000);
}

/** Vrai tant que le délai depuis le dernier essai n'est pas écoulé (date illisible : on attend, par prudence). */
export function attenteEnCours(essais: number, dernierEssai: string | undefined, maintenant: string): boolean {
  if (!dernierEssai) return false;
  const a = Date.parse(dernierEssai);
  const b = Date.parse(maintenant);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
  return b - a < delaiAttenteMs(essais);
}

export function lireEtatRelecture(v: unknown): EtatRelectureAuto | null {
  const o = v as Partial<EtatRelectureAuto> | null;
  if (!o || typeof o !== "object" || typeof o.version !== "number" || typeof o.empreinte !== "string") return null;
  if (o.etat !== "alerte" && o.etat !== "valide") return null;
  const raisons = Array.isArray(o.raisons) ? o.raisons.filter((r): r is string => typeof r === "string").slice(0, MAX_RAISONS) : [];
  const base: EtatRelectureAuto = { version: o.version, empreinte: o.empreinte, etat: o.etat, raisons, relueLe: typeof o.relueLe === "string" ? o.relueLe : "" };
  if (typeof o.repriseEssais === "number" && Number.isFinite(o.repriseEssais) && typeof o.repriseDernierEssai === "string") {
    base.repriseEssais = Math.max(0, Math.floor(o.repriseEssais));
    base.repriseDernierEssai = o.repriseDernierEssai;
  }
  return base;
}

/** Raison brute (« [code] message ») → phrase en français simple. Jamais le code technique à l'écran. */
export function raisonLisible(brute: string): string {
  const m = /^\[([a-z0-9-]+)\]\s*(.*)$/i.exec(brute.trim());
  const code = m?.[1]?.toLowerCase() ?? "";
  const message = (m ? m[2] : brute).trim().slice(0, MAX_CAR_RAISON);
  if (code === "controle") return message || "Le texte ne respecte pas une règle du Studio.";
  if (code === "relecture-ia") return `La relecture signale : ${message}`;
  if (m) return message ? `Le texte ne respecte pas une règle : ${message}` : "Le texte ne respecte pas une règle du Studio.";
  return message || "Le guide a besoin d'être revu.";
}

export type PastilleGuide =
  | { etat: "pret"; libelle: "Guide prêt"; lien: string | null; pages?: number }
  | { etat: "a_revoir"; libelle: "À revoir"; raisons: string[] }
  | { etat: "preparation"; libelle: "En préparation" };

export interface EntreePastille {
  derniere: { version: number; statut: string } | null;
  fabrique: { version: number; cheminPdf: string | null; pages?: number | null } | null;
  relecture: EtatRelectureAuto | null;
}

/** Adresse du PDF = base publique (https, posée par l'opérateur) + chemin dérivé ; sans base valide : pas de lien. */
export function lienPdf(base: string | undefined, chemin: string | null): string | null {
  const b = base?.trim();
  if (!chemin || !b || !/^https:\/\/[^\s]+$/i.test(b) || chemin.includes("..") || chemin.startsWith("/")) return null;
  return `${b.replace(/\/+$/, "")}/${chemin}`;
}

const nombrePagesConnu = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 1000;

/** Texte de la pastille : « Guide prêt · 14 pages » quand le nombre de pages est connu, sinon le libellé seul. */
export function texteDePastille(p: PastilleGuide): string {
  if (p.etat !== "pret" || p.pages === undefined) return p.libelle;
  return `${p.libelle} · ${p.pages} ${p.pages === 1 ? "page" : "pages"}`;
}

/** Vert : PDF fabriqué pour la dernière version validée. Orange : la relecture a bloqué la dernière version. Sinon neutre. */
export function calculerPastille(e: EntreePastille, base?: string): PastilleGuide {
  const d = e.derniere;
  if (d && d.statut === "Validé" && e.fabrique && e.fabrique.version === d.version) return { etat: "pret", libelle: "Guide prêt", lien: lienPdf(base, e.fabrique.cheminPdf), ...(nombrePagesConnu(e.fabrique.pages) ? { pages: e.fabrique.pages } : {}) };
  if (d && d.statut !== "Validé" && e.relecture && e.relecture.etat === "alerte" && e.relecture.version === d.version) {
    const raisons = e.relecture.raisons.map(raisonLisible);
    return { etat: "a_revoir", libelle: "À revoir", raisons: raisons.length ? raisons : ["Le guide a besoin d'être revu."] };
  }
  return { etat: "preparation", libelle: "En préparation" };
}
