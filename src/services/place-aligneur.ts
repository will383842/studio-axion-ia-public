/** X-27b : place libre et coefficient annoncés par `/sante` du studio-aligneur (réponse sans clé). Serveur seulement. */
import "server-only";

const DELAI_SANTE_MS = 3000;

/** `null` : adresse absente, aligneur injoignable ou ancien, mesure illisible, contrôle éteint. Ne lève jamais. */
export async function lirePlaceAligneur(): Promise<{ placeLibreGo: number; coefficientPlace: number } | null> {
  const adresse = process.env.STUDIO_ALIGNEUR_URL?.trim().replace(/\/+$/, "");
  if (!adresse) return null;
  try {
    const r = await fetch(`${adresse}/sante`, { signal: AbortSignal.timeout(DELAI_SANTE_MS) });
    const { placeLibreGo, coefficientPlace } = (await r.json()) as { placeLibreGo?: unknown; coefficientPlace?: unknown };
    if (typeof placeLibreGo !== "number" || typeof coefficientPlace !== "number" || !(coefficientPlace > 0)) return null;
    return { placeLibreGo, coefficientPlace };
  } catch {
    return null;
  }
}
