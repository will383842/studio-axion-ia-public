/**
 * X-18b : les DEUX seaux d'une prise brute (principal et secours). Deux opérations, aucune autre : dire si une clé est
 * là, et effacer UNE clé de prise. Rien n'est listé. La décision d'effacer n'est pas prise ici
 * (`services/garde-prise-facecam.ts`, seul appelant de `effacerPrise`).
 */
import { clePriseValide, type Presence } from "../../domaine/garde-prise";
import { signerAdresse } from "./signature";
import { configR2, DELAI_RESEAU_MS, type ConfigR2 } from "./stockage";

type Deps = { fetch?: typeof fetch; maintenant?: () => Date };

/** Null si le seau de secours manque ou désigne le même seau que le principal. Même compte, mêmes clés d'accès. */
export function seauxDePrise(env: NodeJS.ProcessEnv = process.env): { principal: ConfigR2; secours: ConfigR2 } | null {
  const principal = configR2(env);
  const secours = env.R2_BUCKET_SECOURS?.trim();
  if (!principal || !secours || secours === principal.seau) return null;
  return { principal, secours: { ...principal, seau: secours } };
}

function appeler(methode: "HEAD" | "DELETE", seau: ConfigR2, cle: string, deps: Deps): Promise<Response> {
  const url = signerAdresse(
    { cleAcces: seau.cleAcces, secret: seau.secret, region: "auto" },
    { methode, hote: seau.hote, chemin: `/${seau.seau}/${cle}`, expireSec: 300, date: deps.maintenant?.() ?? new Date() },
  );
  return (deps.fetch ?? fetch)(url, { method: methode, signal: AbortSignal.timeout(DELAI_RESEAU_MS) });
}

/** « absent » sur un 404 SEULEMENT ; refus, panne, délai dépassé : « inconnu ». */
export async function presencePrise(seau: ConfigR2, cle: string, deps: Deps = {}): Promise<{ presence: Presence; octets: number }> {
  try {
    const r = await appeler("HEAD", seau, cle, deps);
    if (r.status === 404) return { presence: "absent", octets: 0 };
    if (!r.ok) return { presence: "inconnu", octets: 0 };
    const octets = Number(r.headers.get("content-length") ?? 0);
    return { presence: "present", octets: Number.isSafeInteger(octets) && octets > 0 ? octets : 0 };
  } catch {
    return { presence: "inconnu", octets: 0 };
  }
}

/** Efface UNE clé de prise dans UN seau. Lève, sans aucun appel, pour toute autre clé. */
export async function effacerPrise(seau: ConfigR2, cle: string, deps: Deps = {}): Promise<void> {
  if (!clePriseValide(cle)) throw new Error("R2 : cette clé n'est pas celle d'une prise, rien n'est effacé.");
  const r = await appeler("DELETE", seau, cle, deps);
  if (!r.ok) throw new Error(`R2 DELETE ${r.status}`);
}
