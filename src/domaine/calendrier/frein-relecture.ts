/**
 * Lot 9 · frein CÔTÉ SERVEUR de la relecture ciblée des dates : au plus `RELECTURES_MAX_PAR_MINUTE` relectures par minute (fenêtre glissante),
 * tous écrans confondus. L'état vit sur `globalThis` (comme l'anti-rebond de « Relire le diffuseur ») : il survit au rechargement des modules.
 * Ce module n'est pas un fichier « use server » : il peut exporter des constantes.
 */
export const RELECTURES_MAX_PAR_MINUTE = 6;
export const FENETRE_RELECTURE_MS = 60_000;

const cle = Symbol.for("studio-axion-ia.relire-dates");
type AvecEtat = typeof globalThis & { [cle]?: number[] };

/** Prend un jeton si le plafond n'est pas atteint ; faux = trop de relectures, n'appelez pas le diffuseur. */
export function prendreJetonRelecture(maintenant = Date.now()): boolean {
  const g = globalThis as AvecEtat;
  const recents = (g[cle] ?? []).filter((t) => maintenant - t < FENETRE_RELECTURE_MS && t <= maintenant);
  if (recents.length >= RELECTURES_MAX_PAR_MINUTE) {
    g[cle] = recents;
    return false;
  }
  recents.push(maintenant);
  g[cle] = recents;
  return true;
}

/** Pour les tests : vide la fenêtre. */
export function reinitialiserFreinRelecture(): void {
  delete (globalThis as AvecEtat)[cle];
}
