/** Le résultat d'une action serveur, dit pour un écran : la donnée, ou une phrase. Ne lève jamais. */
import type { Resultat } from "@/services/_commun";

export async function resultatDe<T>(appel: () => Promise<Resultat<T>>): Promise<{ donnees: T } | { erreur: string }> {
  try {
    const r = await appel();
    return r.ok ? { donnees: r.donnees } : { erreur: r.message };
  } catch {
    return { erreur: "La connexion a coupé." };
  }
}
