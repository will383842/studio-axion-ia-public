/**
 * Vérification d'un lien d'épingle, côté serveur (jamais « use server » : injectable et testable). HEAD d'abord, puis GET si
 * le serveur refuse le HEAD (405/501), sans jamais lire le corps. Rien n'est journalisé (ni l'URL ni les en-têtes). Ne lève
 * jamais : `null` = le lien répond, sinon la raison du refus en français.
 */
export type VerifierLien = (url: string) => Promise<string | null>;

/** Course bornée : rend « délai dépassé » quand l'appel ne répond pas à temps (le faux appeler des tests peut ignorer le signal). */
async function borneDelai<T>(appel: Promise<T>, delaiMs: number): Promise<T | "délai dépassé"> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    const attente = new Promise<"délai dépassé">((r) => { minuteur = setTimeout(() => r("délai dépassé"), delaiMs); });
    return await Promise.race([appel, attente]);
  } finally {
    clearTimeout(minuteur);
  }
}

function requete(appeler: typeof fetch, adresse: URL, methode: "HEAD" | "GET", delaiMs: number): Promise<Response> {
  return appeler(adresse, {
    method: methode,
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(delaiMs),
    headers: { "user-agent": "studio-verification-lien/1" },
  });
}

export function creerVerifierLien(o: { appeler?: typeof fetch; delaiMs?: number } = {}): VerifierLien {
  const appeler = o.appeler ?? fetch;
  const delaiMs = o.delaiMs ?? 5000;
  return async (url: string): Promise<string | null> => {
    let adresse: URL;
    try {
      adresse = new URL(url);
    } catch {
      return "lien : adresse illisible ou non https";
    }
    if (adresse.protocol !== "https:") return "lien : adresse illisible ou non https";
    try {
      let reponse = await borneDelai(requete(appeler, adresse, "HEAD", delaiMs), delaiMs);
      if (reponse === "délai dépassé") return "lien : ne répond pas (délai dépassé ou réseau)";
      if (reponse.status === 405 || reponse.status === 501) {
        reponse = await borneDelai(requete(appeler, adresse, "GET", delaiMs), delaiMs);
        if (reponse === "délai dépassé") return "lien : ne répond pas (délai dépassé ou réseau)";
      }
      await reponse.body?.cancel().catch(() => {});
      if (reponse.status >= 200 && reponse.status <= 299) return null;
      if (reponse.status >= 300 && reponse.status <= 399) return `lien : il redirige (code ${reponse.status}) ; mettez l'adresse finale`;
      return `lien : ne répond pas (code ${reponse.status})`;
    } catch {
      return "lien : ne répond pas (délai dépassé ou réseau)";
    }
  };
}
