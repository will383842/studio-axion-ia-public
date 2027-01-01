/**
 * « Cette capacité est-elle là ? » (X-12), à demander AVANT d'allumer un réglage qui dépend d'un conteneur.
 * Un appel `GET /sante` par demande, délai court, aucun état gardé. Rien ne lève : tout doute refuse l'allumage.
 */

export type Conteneur = "aligneur" | "rendu";
export type ReponseCapacite = { etat: "disponible" } | { etat: "absente"; raison: string } | { etat: "non-fait"; raison: string };

const DELAI_SANTE_MS = 3_000;

const ADRESSES: Record<Conteneur, string> = { aligneur: "STUDIO_ALIGNEUR_URL", rendu: "STUDIO_RENDU_URL" };
const NOMS: Record<Conteneur, string> = { aligneur: "Le conteneur de calage", rendu: "Le conteneur de rendu" };

export async function capaciteDisponible(nom: string, conteneur: Conteneur = "aligneur"): Promise<ReponseCapacite> {
  const nonFait = (raison: string): ReponseCapacite => ({ etat: "non-fait", raison: `${NOMS[conteneur]} ${raison}` });
  const adresse = process.env[ADRESSES[conteneur]]?.trim();
  if (!adresse || !/^https?:\/\//.test(adresse)) return nonFait("n'est pas relié au studio.");

  let corps: { capacites?: unknown } | null;
  try {
    const r = await fetch(`${adresse.replace(/\/+$/, "")}/sante`, { signal: AbortSignal.timeout(DELAI_SANTE_MS), cache: "no-store" });
    if (r.status !== 200) return nonFait("n'est pas en état de répondre pour le moment.");
    corps = (await r.json()) as { capacites?: unknown } | null;
  } catch {
    return nonFait("ne répond pas.");
  }

  if (!Array.isArray(corps?.capacites)) return nonFait("est d'une version trop ancienne pour dire ce qu'il sait faire.");
  if (corps.capacites.includes(nom)) return { etat: "disponible" };
  return { etat: "absente", raison: `${NOMS[conteneur]} ne sait pas encore faire « ${nom} ».` };
}

/** `null` = allumage permis ; sinon la raison du refus. PUR. */
export function refusAllumage(r: ReponseCapacite): string | null {
  return r.etat === "disponible" ? null : r.raison;
}
