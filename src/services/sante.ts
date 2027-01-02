/**
 * SANTÉ DU SERVEUR (vérification de bout en bout n° 2, données n° 8) : la sonde publique `/api/sante` vérifie
 * maintenant la BASE, et pas seulement que le processus répond. N'expose rien d'autre que des états courts.
 * Audit D, B9 : elle vérifie aussi la BOUCLE DE FOND. Un tour bloqué laissait la boucle morte sans bruit, la sonde
 * répondait 200 : désormais, aucun tour terminé depuis 3 min (hors délai de grâce au démarrage) → 503.
 */
import "server-only";
import { sourceDesBases } from "@/donnees/bases-usine";
import { depots, sonderBase } from "@/donnees/memoire";
import { delaiDepasse } from "@/lib/demarrage";
import type { EtatExploitation } from "@/domaine/exploitation-facecam";
import { versionDuCode } from "@/lib/version-code";
import { ecrireParametre, lireParametre } from "./_commun";
import { etatBoucle, type EtatBoucle } from "./_boucle-etat";
import { etatExploitationFacecam } from "./exploitation-facecam";
import { etatVerificationSite } from "./oppositions-mots";
import { santeOppositions, type EtatOppositionsSante } from "./sante-oppositions";
import { sonderPublication, type EtatSondePublication } from "./sonde-publication";

/** Aucun tour terminé depuis plus longtemps : boucle déclarée bloquée. */
export const BOUCLE_MUETTE_MAX_MS = 3 * 60_000;

/**
 * - `ok` : un tour s'est terminé il y a moins de 3 min ;
 * - `demarrage` : boucle (ou attente du verrou) lancée il y a moins de 3 min, aucun tour terminé encore ;
 * - `inactive` : la boucle ne tourne pas dans ce processus (coupure de secours STUDIO_BOUCLE=0, développement) ;
 * - `bloquee` : aucun tour terminé depuis plus de 3 min ;
 * - `verrou-ailleurs` : une autre instance tient la boucle depuis plus de 3 min (deux studios en même temps).
 */
export type EtatBoucleSante = "ok" | "demarrage" | "inactive" | "bloquee" | "verrou-ailleurs";

/** PUR : état de la boucle pour la sonde. */
export function santeBoucle(e: Pick<EtatBoucle, "active" | "dernierTour" | "demarreLe" | "attenteVerrouDepuis">, instant = Date.now()): EtatBoucleSante {
  if (e.active) {
    if (e.dernierTour !== undefined) return instant - e.dernierTour > BOUCLE_MUETTE_MAX_MS ? "bloquee" : "ok";
    return e.demarreLe !== undefined && instant - e.demarreLe > BOUCLE_MUETTE_MAX_MS ? "bloquee" : "demarrage";
  }
  if (e.attenteVerrouDepuis !== undefined) return instant - e.attenteVerrouDepuis > BOUCLE_MUETTE_MAX_MS ? "verrou-ailleurs" : "demarrage";
  return "inactive";
}

/** Réglage : l'empreinte des bases que cette mise en ligne DOIT embarquer (ADR 0001, garde d'exécution). */
export const CLE_EMPREINTE_BASES = "bases.empreinte";

/**
 * Garde d'exécution des bases : `ok` = la copie embarquée a l'empreinte attendue ; `ecart` = une autre copie est en ligne ;
 * `non-defini` = aucune empreinte attendue enregistrée. Ne rend jamais la sonde `503` : un redémarrage ne corrigerait rien.
 */
export type EtatBasesSante = { empreinte: string; attendue: string | null; etat: "ok" | "ecart" | "non-defini" };

/** PUR. Compare l'empreinte embarquée à celle du réglage. */
export function santeBases(embarquee: string, attendue: string | null): EtatBasesSante {
  return { empreinte: embarquee, attendue, etat: attendue === null ? "non-defini" : attendue === embarquee ? "ok" : "ecart" };
}

/** À appeler par l'outillage de mise en ligne après une resynchronisation voulue des bases (écrit l'empreinte attendue). */
export async function enregistrerEmpreinteBasesAttendue(empreinte: string): Promise<void> {
  await ecrireParametre(CLE_EMPREINTE_BASES, empreinte);
}

/** `version` : le commit en ligne (`versionDuCode`), « inconnu » si l'image a été construite sans lui. */
export type EtatSante = { ok: boolean; base: "ok" | "memoire" | "injoignable"; boucle: EtatBoucleSante; version: string; bases: EtatBasesSante; travauxFiges: number; plusVieuxEnCoursMin: number; publication: EtatSondePublication; oppositions: EtatOppositionsSante; /** X-40 : absent si le réglage `facecam.relevesExploitation` est éteint ou la lecture impossible. */ facecam?: EtatExploitation };

/** Budget propre de la sonde de publication (informative) : court, lancé en parallèle de la base. */
export const DELAI_SONDE_PUBLICATION_MS = 1000;

/** GV2-22 : lecture seule des travaux « en_cours » ; ne change jamais `ok`. Une lecture en échec rend 0 et 0. */
async function etatTravaux(): Promise<{ travauxFiges: number; plusVieuxEnCoursMin: number }> {
  try {
    const maintenant = Date.now();
    const enCours = await depots().travaux.lister((t) => t.statut === "en_cours");
    const figes = enCours.filter((t) => maintenant - Date.parse(t.modifieLe) > 2 * 3600_000).length;
    const plusVieux = enCours.reduce((m, t) => Math.max(m, maintenant - Date.parse(t.creeLe)), 0);
    return { travauxFiges: figes, plusVieuxEnCoursMin: Math.floor(plusVieux / 60_000) };
  } catch {
    return { travauxFiges: 0, plusVieuxEnCoursMin: 0 };
  }
}

/** STOP-01 : ligne informative (état court, aucun nombre), calculée en mémoire ; ne change jamais `ok`. */
function ligneOppositions(): EtatOppositionsSante {
  try {
    return santeOppositions(process.env, etatVerificationSite());
  } catch {
    return "inconnu";
  }
}

/** Une base qui ne répond pas en 3 s est déclarée injoignable (la sonde de Docker coupe à 5 s). */
export async function etatSante(delaiMs = 3000, options: { sonde?: () => Promise<{ etat: EtatSondePublication }>; exploitation?: () => Promise<EtatExploitation | null> } = {}): Promise<EtatSante> {
  const boucle = santeBoucle(etatBoucle());
  const boucleOk = boucle !== "bloquee" && boucle !== "verrou-ailleurs";
  const version = versionDuCode(process.env);
  const embarquee = sourceDesBases().empreinte;
  // L5-07 : la sonde de publication est informative. Lente ou en échec = « inconnu » ; elle n'agit JAMAIS sur `ok` ni sur le statut HTTP.
  // Lancée EN PARALLÈLE de la base (jamais en série : le budget de la sonde de Docker, 5 s, reste tenu), avec un délai propre et court.
  const publicationP = delaiDepasse((options.sonde ?? sonderPublication)(), Math.min(delaiMs, DELAI_SONDE_PUBLICATION_MS)).then((r) => r.etat, (): EtatSondePublication => "inconnu");
  // X-40 : informatif comme la publication (en parallèle, délai court) ; ne change JAMAIS `ok`.
  const facecamP = delaiDepasse((options.exploitation ?? etatExploitationFacecam)(), Math.min(delaiMs, DELAI_SONDE_PUBLICATION_MS)).catch(() => null);
  try {
    const base = await delaiDepasse(sonderBase(), delaiMs);
    const attendue = await delaiDepasse(lireParametre<string | null>(CLE_EMPREINTE_BASES, null), delaiMs).catch(() => null);
    const facecam = await facecamP;
    return { ...(facecam ? { facecam } : {}), ok: boucleOk, base, boucle, version, bases: santeBases(embarquee, attendue), ...(await etatTravaux()), publication: await publicationP, oppositions: ligneOppositions() };
  } catch {
    return { ok: false, base: "injoignable", boucle, version, bases: santeBases(embarquee, null), travauxFiges: 0, plusVieuxEnCoursMin: 0, publication: await publicationP, oppositions: ligneOppositions() };
  }
}
