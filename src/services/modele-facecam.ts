/**
 * Modèle et effort Claude du face caméra, par rôle, réglables en base (`facecam.modele.<role>`, `facecam.effort.<role>`).
 * Sans réglage : les valeurs d'aujourd'hui. Rien ici ne refuse ni n'empêche une vidéo : un réglage illisible ou un coût
 * élevé ne donne qu'une ligne au journal (type « budget »). Serveur seulement.
 */
import "server-only";
import type { EffortClaude } from "@/fournisseurs/claude/client";
import { MODELE_ECRITURE, TARIFS_CLAUDE, tarifConnu } from "@/fournisseurs/claude/tarifs";
import { depots, journaliser } from "./_commun";
import { MODELE_CLAUDE_VIDEO } from "./demo-facecam-claude";
import { taux } from "./generation-claude";
import { lireReglageFacecam } from "./reglages-facecam";
import { MODELE_RETOUCHE_CHAT } from "./retouche-chat/comprendre";

export type RoleClaudeFacecam = "realisateur" | "plan-scenes" | "monteur" | "retouche";

/** Les valeurs d'aujourd'hui. `plan-scenes` et `retouche` sont connus ici mais leurs appels ne sont pas branchés. */
const DEFAUTS: Record<RoleClaudeFacecam, { modele: string; effort: EffortClaude }> = {
  realisateur: { modele: MODELE_ECRITURE, effort: "low" },
  "plan-scenes": { modele: MODELE_CLAUDE_VIDEO, effort: "high" },
  monteur: { modele: MODELE_ECRITURE, effort: "high" },
  retouche: { modele: MODELE_RETOUCHE_CHAT, effort: "high" },
};

/** claude-haiku-4-5 (et ses variantes datées) est exclu : il refuse le paramètre `effort`, toujours envoyé. */
export const MODELES_PERMIS: readonly string[] = [...Object.keys(TARIFS_CLAUDE).filter((m) => !m.startsWith("claude-haiku-4-5")), "claude-opus-5-6"];
const EFFORTS_PERMIS: readonly EffortClaude[] = ["low", "medium", "high", "xhigh", "max"];
const CLE_SEUIL = "facecam.seuilAlerteCentimes";
const SEUIL_CENTIMES = 10;

/** Ne lève jamais : une ligne de journal perdue ne doit pas coûter une vidéo. */
async function alerter(message: string, videoId?: string): Promise<void> {
  try {
    await journaliser("budget", message, videoId ? { type: "video", id: videoId } : undefined);
  } catch {
    console.warn("[studio] journal indisponible :", message);
  }
}

/** Réglage absent : le défaut, en silence. Lecture en échec ou valeur refusée : le défaut et une alerte (sans la valeur). */
async function lireChoix<T>(cle: string, defaut: T, permis: (valeur: unknown) => boolean): Promise<T> {
  try {
    const valeur = await lireReglageFacecam<unknown>(cle);
    if (valeur === null || valeur === undefined) return defaut;
    if (permis(valeur)) return valeur as T;
  } catch {
    // Même suite qu'une valeur refusée.
  }
  await alerter(`Réglage « ${cle} » illisible ou hors liste : la valeur habituelle est gardée.`);
  return defaut;
}

export function modelePour(role: RoleClaudeFacecam): Promise<string> {
  return lireChoix(`facecam.modele.${role}`, DEFAUTS[role].modele, (v) => MODELES_PERMIS.includes(v as string));
}

export function effortPour(role: RoleClaudeFacecam): Promise<EffortClaude> {
  return lireChoix(`facecam.effort.${role}`, DEFAUTS[role].effort, (v) => EFFORTS_PERMIS.includes(v as EffortClaude));
}

/** La définition du rôle avec le modèle et l'effort réglés ; à attendre AVANT l'appel. */
export async function roleRegle<D extends { modele: string; effort: EffortClaude }>(role: RoleClaudeFacecam, definition: D): Promise<D> {
  const [modele, effort] = await Promise.all([modelePour(role), effortPour(role)]);
  return { ...definition, modele, effort };
}

/**
 * Après l'appel : alerte au journal (sans montant) si le coût réel dépasse le seuil (centimes d'euro), ou « coût non connu » si le
 * modèle qui a répondu n'a pas de tarif. Rend le résultat tel quel et ne lève jamais.
 */
export async function surveillerCout<R extends { ok: boolean; simule?: boolean; coutUsd?: number; modele?: string }>(role: RoleClaudeFacecam, videoId: string, resultat: R): Promise<R> {
  try {
    if (!resultat.ok || resultat.simule || resultat.coutUsd === undefined) return resultat;
    // Vidéo supprimée pendant l'appel : plus rien ne s'écrit à son sujet.
    if (!(await depots().videos.obtenir(videoId))) return resultat;
    if (!tarifConnu(resultat.modele ?? "")) {
      await alerter(`Face caméra (${role}) : coût non connu, le modèle qui a répondu n'a pas de tarif enregistré.`, videoId);
      return resultat;
    }
    const seuil = await lireChoix(CLE_SEUIL, SEUIL_CENTIMES, (v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
    const centimes = resultat.coutUsd * (await taux()) * 100;
    if (centimes > seuil) {
      // Aucun montant dans le journal, que l'utilisateur lit : le chiffre reste dans les traces du serveur.
      console.info(`[studio] face caméra (${role}) : environ ${Math.ceil(centimes)} centimes, seuil d'alerte ${seuil}.`);
      await alerter(`Face caméra (${role}) : un appel a dépassé le seuil d'alerte. La vidéo continue.`, videoId);
    }
  } catch (e) {
    console.warn("[studio] coût face caméra non surveillé :", e instanceof Error ? e.message : e);
  }
  return resultat;
}
