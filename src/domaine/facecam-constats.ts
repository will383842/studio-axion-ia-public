/**
 * FACE CAMÉRA — constats de la prise, état d'un travail, phrases d'attente (X-10). PUR : client et serveur.
 *
 * Tout ce qui vient de `parametres` est lu comme une donnée inconnue : une forme inattendue ne dit rien, jamais d'erreur.
 */
import { EtatFacecam, LIBELLES_ETAT_FACECAM } from "./facecam";
import type { VueTravail } from "@/services/vues";

export type SourceConstat = "arret" | "son" | "image" | "couleurs" | "decoupe";

export interface ConstatPrise {
  id: string;
  source: SourceConstat;
  message: string;
  /** Deux au plus. */
  gestes: readonly { id: string; libelle: string }[];
}

/** Identifiants des gestes proposés après un arrêt du montage. */
export const GESTES_ARRET = {
  reessayer: { id: "reessayer-mise-en-texte", libelle: "Réessayer" },
  sansMontage: { id: "livrer-sans-montage", libelle: "Livrer sans montage" },
  autreVideo: { id: "choisir-autre-video", libelle: "Choisir une autre vidéo" },
} as const;

const ORDRE_SOURCES: readonly SourceConstat[] = ["arret", "son", "image", "couleurs", "decoupe"];

const ETAT_PAR_MOTIF = new Map<unknown, EtatFacecam>([
  ["mise-en-texte", EtatFacecam.MiseEnTexteRatee],
  ["aucune-voix", EtatFacecam.AucuneVoix],
  ["illisible", EtatFacecam.PriseIllisible],
]);

const DEUX_HEURES_MS = 2 * 3_600_000;

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const texte = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const chaineDe = (parametres: unknown) => objet(objet(parametres).chaine);

function etatDArret(parametres: unknown): EtatFacecam | undefined {
  return ETAT_PAR_MOTIF.get(objet(chaineDe(parametres).echec).motif);
}

/** L'attente d'un calcul sur le serveur, posée sur un suivi de la chaîne tant qu'elle dure ; la plus ancienne. */
function attenteDeJeton(parametres: unknown): { depuisMs: number } | null {
  const chaine = chaineDe(parametres);
  const suivis = [...Object.values(objet(chaine.travaux)), ...Object.values(objet(objet(chaine.declinaisons).cadrages))];
  const depuis = suivis.flatMap((s) => {
    const attente = objet(objet(s).attente);
    return attente.raison === "autre-calcul" ? [Date.parse(String(attente.depuis))] : [];
  });
  if (!depuis.length) return null;
  const dates = depuis.filter(Number.isFinite);
  return { depuisMs: dates.length ? Math.min(...dates) : Number.NaN };
}

/** Un travail qui peut encore attendre : ni fini, ni arrêté. */
const vivant = (statut: unknown) => statut === "en_file" || statut === "en_cours";

/** L'état à montrer d'après le travail ; `null` : `etatDeLaVideo` décide. */
export function etatDuTravail(t: Pick<VueTravail, "statut" | "etapes" | "parametres" | "rang">): EtatFacecam | null {
  // Le motif d'un arrêt ne compte que si le travail est bien arrêté (il peut rester après une reprise).
  if (t.statut === "echec") return etatDArret(t.parametres) ?? null;
  if (t.statut === "annule") return EtatFacecam.Annulee;
  if (!vivant(t.statut)) return null;
  if (t.statut === "en_file" || attenteDeJeton(t.parametres)) return EtatFacecam.EnFile;
  const enCours = (cle: string) => Array.isArray(t.etapes) && t.etapes.some((e) => e?.cle === cle && e.statut === "en_cours");
  if (enCours("animations")) return EtatFacecam.AnimationsEnCours;
  if (enCours("reecoute")) return EtatFacecam.ReecouteEnCours;
  return null;
}

/** Le constat d'un montage arrêté. Une prise illisible ne se livre pas sans montage. */
function constatDArret(parametres: unknown): ConstatPrise | null {
  const etat = etatDArret(parametres);
  if (!etat) return null;
  const gestes = etat === EtatFacecam.PriseIllisible ? [GESTES_ARRET.autreVideo] : [GESTES_ARRET.reessayer, GESTES_ARRET.sansMontage];
  return { id: etat, source: "arret", message: LIBELLES_ETAT_FACECAM[etat].libelle, gestes };
}

function lireConstat(v: unknown): ConstatPrise | null {
  const c = objet(v);
  if (!texte(c.id) || !texte(c.message) || !ORDRE_SOURCES.includes(c.source as SourceConstat)) return null;
  const gestes = (Array.isArray(c.gestes) ? c.gestes : []).map(objet).flatMap((g) => (texte(g.id) && texte(g.libelle) ? [{ id: g.id, libelle: g.libelle }] : []));
  return { id: c.id, source: c.source as SourceConstat, message: c.message, gestes: gestes.slice(0, 2) };
}

/** Rangés par source : arrêt, son, image, couleurs, découpe (l'ordre d'écriture est gardé dans une même source). */
export function trierConstats(constats: readonly ConstatPrise[]): ConstatPrise[] {
  return [...constats].sort((a, b) => ORDRE_SOURCES.indexOf(a.source) - ORDRE_SOURCES.indexOf(b.source));
}

/** C-10 : l'avis écrit à la réception, à côté de l'état de la chaîne (réglage éteint : jamais écrit). */
function constatDEnvoi(parametres: unknown): ConstatPrise | null {
  const message = objet(parametres).avisEnvoi;
  return texte(message) ? { id: "avis-prise-envoi", source: "couleurs", message, gestes: [] } : null;
}

/** Lit `chaine.echec.motif`, `chaine.constatsPrise` et l'avis de réception. */
export function constatsDeLaPrise(parametres: unknown): ConstatPrise[] {
  const ecrits = chaineDe(parametres).constatsPrise;
  const lus = (Array.isArray(ecrits) ? ecrits : []).map(lireConstat);
  return trierConstats([constatDArret(parametres), constatDEnvoi(parametres), ...lus].filter((c): c is ConstatPrise => c !== null));
}

/** Pourquoi on attend ; `null` : rien n'attend. L'heure de fin est ajoutée par l'écran quand elle est connue. */
export function phraseAttente(t: Pick<VueTravail, "statut" | "parametres" | "rang" | "debutVers">, maintenantMs: number): string | null {
  if (!vivant(t.statut)) return null;
  const jeton = attenteDeJeton(t.parametres);
  const phrases: string[] = [];
  if (t.statut === "en_file" && t.rang) {
    phrases.push(`Votre vidéo est la n° ${t.rang} en file.`);
    if (t.debutVers) phrases.push(`Début vers ${t.debutVers}.`);
  } else if (jeton) {
    phrases.push("Un autre calcul est en cours sur le serveur.");
    const duree = maintenantMs - jeton.depuisMs;
    if (duree > DEUX_HEURES_MS) phrases.push(`Elle attend depuis ${Math.floor(duree / 3_600_000)} heures. Rien n'est perdu.`);
  } else if (t.statut !== "en_file") return null;
  return [...phrases, "Vous pouvez fermer cette page."].join(" ");
}
