/**
 * Règles PURES de replanification d'une publication (ADR-0017) : aucune lecture, aucune écriture, aucun fournisseur.
 *
 * - `instantVise` : jour + heure de Paris → instant ISO UTC à la seconde avec Z (heure d'été et d'hiver) ;
 *   une heure qui n'existe pas (saut de printemps) est refusée, jamais décalée en silence.
 * - `controlerDate` : jamais une date passée, jamais à moins de 30 minutes (Zernio publierait tout de suite).
 * - `cheminDe` : par où passe le changement de date d'une publication (local, Zernio programmé, Zernio brouillon) ou pourquoi il est refusé.
 */
import type { Publication } from "@/domaine/types";
import { resoudreHeureParis } from "@/lib/horloge-paris";

export type CheminReplanification = "local" | "zernio-programme" | "zernio-brouillon";

export type RefusReplanification =
  | "publiee"
  | "passee"
  | "date-passee"
  | "trop-proche"
  | "jour-illisible"
  | "heure-illisible"
  | "heure-inexistante"
  | "rapatriee"
  | "en-cours"
  | "a-verifier"
  | "retiree"
  | "simulation"
  | "inchangee";

/** Même marge que le client Zernio (`PROMOTION_MARGE_MIN_MS`) : recopiée ici pour ne rien importer d'un fournisseur. */
export const MARGE_REPLANIFICATION_MS = 30 * 60 * 1000;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^\d{2}:\d{2}$/;

function jourExiste(jour: string): boolean {
  if (typeof jour !== "string" || !JOUR.test(jour)) return false;
  const [a, m, d] = jour.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** « 2026-12-10 » + « 09:30 » (heure de Paris) → ISO UTC à la seconde, terminé par Z. */
export function instantVise(jour: string, heure: string): { ok: true; iso: string } | { ok: false; refus: "jour-illisible" | "heure-illisible" | "heure-inexistante" } {
  if (!jourExiste(jour)) return { ok: false, refus: "jour-illisible" };
  if (typeof heure !== "string" || !HEURE.test(heure)) return { ok: false, refus: "heure-illisible" };
  const [h, m] = heure.split(":").map(Number);
  if (h > 23 || m > 59) return { ok: false, refus: "heure-illisible" };
  const r = resoudreHeureParis(jour, heure);
  if (r.avertissement) return { ok: false, refus: "heure-inexistante" };
  const t = Date.parse(r.instant);
  if (!Number.isFinite(t)) return { ok: false, refus: "heure-illisible" };
  return { ok: true, iso: new Date(t).toISOString().replace(/\.000Z$/, "Z") };
}

/** Règles 1 et 2 : null si la date convient, sinon le refus. L'origine passée est contrôlée en premier. */
export function controlerDate(isoVise: string, isoActuel: string, maintenant: Date): RefusReplanification | null {
  const vise = Date.parse(isoVise);
  const actuel = Date.parse(isoActuel);
  const t = maintenant.getTime();
  if (!Number.isFinite(vise)) return "heure-illisible";
  if (!Number.isFinite(actuel) || actuel < t) return "passee";
  if (vise < t) return "date-passee";
  if (vise < t + MARGE_REPLANIFICATION_MS) return "trop-proche";
  if (vise === actuel) return "inchangee";
  return null;
}

/** Par où passe le changement de date : un chemin, ou le motif du refus. Aucune lecture hors de la publication. */
export function cheminDe(
  p: Pick<Publication, "statut" | "via" | "etatEnvoi" | "idExterne" | "rapatrieeLe" | "retireeLe"> & { envoiCommenceLe?: string; cleEnvoi?: string; origineDiffuseur?: "import-buffer" | "studio" | "externe" },
): CheminReplanification | RefusReplanification {
  if (p.statut === "publiee") return "publiee";
  if (p.via === "simulation") return "simulation";
  if (p.retireeLe) return "retiree";
  if (p.rapatrieeLe) {
    // D7 : un post PROGRAMMÉ par le Studio (ou venu de l'ancien outil), dont la clé d'envoi est connue, se déplace comme les autres :
    // le client Zernio l'accepte (post à nous). Un post créé directement dans Zernio, ou un brouillon rapatrié, reste fixe.
    const aNous = p.origineDiffuseur === "studio" || p.origineDiffuseur === "import-buffer";
    if (p.via === "zernio" && p.statut === "programmee" && p.etatEnvoi === "envoye" && !!p.idExterne && !!p.cleEnvoi && aNous) return "zernio-programme";
    return "rapatriee";
  }
  if (p.statut === "echec") return "a-verifier";
  if (p.etatEnvoi === "en-cours") return "en-cours";
  if (p.etatEnvoi === "a-verifier") return "a-verifier";
  if (p.via === "zernio") {
    if (!p.idExterne) return "a-verifier";
    if (p.statut === "brouillon") return "zernio-brouillon";
    if (p.statut === "programmee" && p.etatEnvoi === "envoye") return "zernio-programme";
    return "a-verifier";
  }
  // D7 : un brouillon local (rien envoyé, aucune trace chez Zernio) se déplace aussi dans le Studio.
  if (p.via === "manuel" && (p.statut === "programmee" || p.statut === "brouillon") && !p.idExterne && !p.envoiCommenceLe && (p.etatEnvoi === undefined || p.etatEnvoi === "absent")) return "local";
  return "a-verifier";
}

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « jeudi 10 décembre à 09:30 (heure de Paris) » à partir du jour et de l'heure de Paris saisis. */
export function libelleDate(jour: string, heure: string): string {
  const [a, m, d] = jour.split("-").map(Number);
  const jourSemaine = JOURS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${jourSemaine} ${d} ${MOIS[m - 1]} à ${heure} (heure de Paris)`;
}

export const PHRASES_REPLANIFICATION: Readonly<Record<RefusReplanification | "conflit" | "zernio-refuse" | "zernio-a-verifier" | "zernio-injoignable" | "envoi-coupe" | "ecriture" | "introuvable" | "reseau-different" | "zernio-absent" | "a-change" | "deja-fait" | "ecriture-locale", string>> = {
  publiee: "Cette publication est déjà publiée : elle ne se déplace plus.",
  passee: "La date de cette publication est déjà passée (ou trop proche) : elle ne se déplace plus.",
  "date-passee": "Cette date est passée : choisissez une date à venir.",
  "trop-proche": "Cette date est à moins de 30 minutes : elle partirait tout de suite. Choisissez une heure plus tard.",
  "jour-illisible": "Ce jour est illisible : choisissez une date à venir.",
  "heure-illisible": "Cette heure est illisible : indiquez une heure au format HH:MM.",
  "heure-inexistante": "Cette heure n'existe pas à Paris ce jour-là (changement d'heure) : choisissez une autre heure.",
  rapatriee: "Cette publication a été créée directement dans Zernio (ou y est en brouillon) : déplacez-la dans Zernio, le Studio suivra.",
  "en-cours": "Un envoi est en cours pour cette publication : elle ne se déplace pas tant qu'il n'est pas fini.",
  "a-verifier": "Le Studio ne sait pas où en est cette publication : elle ne se déplace pas pour le moment. Rien n'a été changé.",
  retiree: "Cette publication a été retirée : elle ne se déplace pas.",
  simulation: "Cette publication est une simulation : elle ne se déplace pas.",
  inchangee: "La publication est déjà à cette date : rien n'a été changé.",
  conflit: "La date a déjà été changée chez Zernio. Rien n'a été changé : rechargez la page.",
  "zernio-refuse": "Zernio a refusé le changement de date. Rien n'a été changé.",
  "zernio-a-verifier": "Le Studio ne sait pas si Zernio a pris le changement. Rien n'a été changé dans le Studio : relisez la publication.",
  "zernio-injoignable": "Zernio ne répond pas. Rien n'a été changé dans le Studio : réessayez dans un instant.",
  "envoi-coupe": "L'envoi vers Zernio est coupé dans les Réglages : rien n'a été changé.",
  ecriture: "Zernio a changé la date, mais le Studio n'a pas pu l'enregistrer. La publication est marquée « à vérifier » : la prochaine synchronisation remettra le calendrier à la date de Zernio.",
  "ecriture-locale": "Le Studio n'a pas pu enregistrer le changement. Rien n'a été changé : réessayez dans un instant.",
  introuvable: "Cette publication est introuvable. Rechargez la page.",
  "reseau-different": "Cette publication n'est pas prévue pour ce réseau. Rien n'a été changé.",
  "zernio-absent": "Le changement de date chez Zernio n'est pas disponible. Rien n'a été changé.",
  "a-change": "La publication vient de changer : rechargez la page. Rien n'a été changé.",
  "deja-fait": "Cette demande est déjà faite : rien n'a été changé de plus.",
};

/** Succès : « Déplacée au jeudi 10 décembre à 09:30 (heure de Paris), aussi chez Zernio. » */
export const phraseSucces = (jour: string, heure: string, chezZernio: boolean): string =>
  `Déplacée au ${libelleDate(jour, heure)}${chezZernio ? ", aussi chez Zernio" : ". Rien n'est encore parti : seul le calendrier du Studio change"}.`;

/** Refus de Zernio avec son motif lisible. */
export const phraseRefusZernio = (motif: string): string => `Zernio a refusé le changement de date : ${motif}. Rien n'a été changé.`;
