import "server-only";

/** S-13-d : le tableau livre « prête avec remarques » (S-13-b) : variété en remarque, pas en refus. ALLUMÉ par défaut (ALLUMER-PAYANTS-e-v1) : seul un `false` écrit éteint. */
export const PARAM_PRETE_AVEC_REMARQUES = "tableau.preteAvecRemarques";

/** Vrai SAUF si la valeur lue est exactement le `false` écrit (absente, `"true"`, `1`, `null` : allumé ; lecture en échec : éteint, défaut sûr). SEUL lecteur de la clé. */
export async function preteAvecRemarquesActive(lire?: <T>(id: string, defaut: T) => Promise<T>): Promise<boolean> {
  try {
    const l = lire ?? (await import("./_commun")).lireParametre;
    return (await l<unknown>(PARAM_PRETE_AVEC_REMARQUES, true)) !== false;
  } catch {
    return false;
  }
}
