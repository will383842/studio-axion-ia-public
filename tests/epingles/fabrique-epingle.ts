/** Aides des tests St-2 : une entrée d'envoi valide et un faux site. */
import type { EntreeEnvoiEpingle } from "@/domaine/epingles/corps-site";

export const ALT = "Infographie verticale qui explique en cinq étapes comment préparer un agent conversationnel pour un cabinet comptable";
export const SHA = "a".repeat(64);

export const entree = (sur: Partial<EntreeEnvoiEpingle> = {}): EntreeEnvoiEpingle => ({
  visuelId: "vis_ep-abc123",
  index: 0,
  lienZernio: "https://axion-ia.com/fr/roi?utm_source=pinterest",
  image: { fichierId: "fic-1", sha256: SHA, largeur: 1000, hauteur: 1500, mime: "image/png", taille: 412_345 },
  source: "maison",
  personne: "aucune",
  texteAlternatif: ALT,
  legende: "Cinq étapes pour préparer un agent conversationnel",
  texteInfographie: "Étape 1 : cadrer le besoin. Étape 2 : trier les documents.",
  titre: "Agent conversationnel pour comptable",
  nomFichier: "ia-comptable-agent-conversationnel",
  creeLe: "2026-12-03T10:00:00Z",
  ...sur,
});

export type AppelFaux = { url: string; methode: string; corps: string; entetes: Record<string, string>; delai: boolean };
/** Faux `fetch` : rend les réponses dans l'ordre ; garde les appels. */
export function fauxSite(...reponses: Array<{ statut: number; corps?: unknown; entetes?: Record<string, string> } | Error>) {
  const appels: AppelFaux[] = [];
  let i = 0;
  const f = (async (url: string, init: RequestInit) => {
    appels.push({ url, methode: String(init.method), corps: String(init.body ?? ""), entetes: init.headers as Record<string, string>, delai: !!init.signal });
    const r = reponses[Math.min(i++, reponses.length - 1)];
    if (r instanceof Error) throw r;
    return new Response(r.corps === undefined ? "" : JSON.stringify(r.corps), { status: r.statut, headers: r.entetes });
  }) as unknown as typeof fetch;
  return { fetch: f, appels };
}
