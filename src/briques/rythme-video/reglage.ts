/**
 * INTERRUPTEUR `rythmeVideo.<générateur>` — fiche 07 du plan des effets V4.
 *
 * UN interrupteur par générateur : `rythmeVideo.facecam`, `rythmeVideo.cas-concret`, `rythmeVideo.tableau-anime`…
 * ÉTEINT par défaut (R-9) : absent, `false`, `"true"` (chaîne), nombre, liste, `{ actif: false }` et lecture en échec
 * valent « éteint ». Seuls `true` EXACT et `{ actif: true }` allument ; `{ actif: true, niveau }` allume ET propose un
 * niveau (`"sobre"`, `"standard"`, `"dynamique"` — c'est `correspondances.ts` qui juge un niveau inconnu).
 *
 * `cleReglageRythme` fabrique la clé, `reglageRythme` lit et décide. La lecture est INJECTÉE (`LireReglage`) : cette
 * brique n'ouvre aucune base, n'importe aucun service, n'appelle rien. Le service (`services/rythme-video.ts`) est le
 * seul endroit qui lit ces clés en base, et AUCUN GÉNÉRATEUR N'EST BRANCHÉ : rien n'appelle ce service en production.
 *
 * PUR : aucune horloge, aucun réseau, aucun `Math.random`, aucun import. Jamais d'exception : une valeur absurde comme
 * une lecture en échec rend `null` (« éteint »). La décision ne regarde QUE la valeur lue : elle ne dépend ni du format
 * de la vidéo (1080×1920 comme 1920×1080) ni de sa durée, donc les mêmes cas rendent la même réponse partout.
 */

/** Lecture d'un réglage en base : la clé et le défaut à rendre quand la clé est absente. */
export type LireReglage = (cle: string, defaut: unknown) => Promise<unknown>;

/** Préfixe des clés de l'interrupteur : `rythmeVideo.` suivi de l'id du générateur. */
export const PREFIXE_CLE_RYTHME = "rythmeVideo";

/** Clé du réglage d'un générateur : `rythmeVideo.<générateur>` (l'id est repris tel quel, sans contrôle). */
export function cleReglageRythme(generateur: string): string {
  return `${PREFIXE_CLE_RYTHME}.${generateur}`;
}

/** Réglage retenu : allumé, avec le niveau écrit en base s'il y en a un. */
export type ReglageRythme = { niveau?: string };

/**
 * Décision prise sur la valeur lue : `{}` (allumé sans niveau) ou `{ niveau }` (allumé avec niveau), `null` sinon.
 * `true` exact allume ; un objet allume seulement si son champ `actif` vaut exactement `true` ; tout le reste éteint.
 * Le niveau n'est gardé que s'il est une chaîne (un nombre, `null` ou un objet ne font pas échouer la lecture : le
 * réglage reste allumé, sans niveau).
 */
function decision(valeur: unknown): ReglageRythme | null {
  if (valeur === true) return {};
  if (typeof valeur !== "object" || valeur === null || Array.isArray(valeur)) return null;
  const objet = valeur as { actif?: unknown; niveau?: unknown };
  if (objet.actif !== true) return null;
  return typeof objet.niveau === "string" ? { niveau: objet.niveau } : {};
}

/**
 * Réglage du rythme d'un générateur, ou `null` quand il est éteint.
 *
 * `null` : clé absente, `false`, `"true"` (chaîne), nombre, liste, `{ actif: false }`, `{ niveau }` sans `actif`, ou
 * lecture en échec (une erreur de lecture n'échappe jamais d'ici). `{}` : allumé sans niveau. `{ niveau }` : allumé
 * avec le niveau lu.
 */
export async function reglageRythme(lire: LireReglage, generateur: string): Promise<ReglageRythme | null> {
  try {
    return decision(await lire(cleReglageRythme(generateur), false));
  } catch {
    return null;
  }
}
