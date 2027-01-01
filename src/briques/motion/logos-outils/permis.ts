/**
 * D-12 : qui a le droit d'apparaître. PUR. Un logo sort si, et seulement si, ses conditions d'usage sont relevées au
 * manifeste, la dernière décision est « oui » (ou l'outil est déjà accepté), et le dessin d'aujourd'hui est celui de
 * cette décision et du manifeste. Sinon, pas de logo : le nom est déjà écrit dans les sous-titres.
 */
import type { DessinLogo, StatutLogo } from "./types";

export interface DecisionLogo {
  outil: string;
  empreinte: string;
  decision: "oui" | "non";
  le: string;
  auteur: "proprietaire";
}
export type RaisonSansLogo = "sans-logo" | "conditions-inconnues" | "conditions-interdites" | "refuse" | "empreinte-changee" | "a-valider";

/** La dernière décision par outil ; illisible : écartée. Ne lève jamais. */
export function lireDecisions(brut: unknown): DecisionLogo[] {
  const parOutil = new Map<string, DecisionLogo>();
  for (const x of Array.isArray(brut) ? brut : []) {
    const d = x as Partial<DecisionLogo> | null;
    if (!d || typeof d.outil !== "string" || typeof d.empreinte !== "string" || typeof d.le !== "string" || d.auteur !== "proprietaire" || (d.decision !== "oui" && d.decision !== "non")) continue;
    parOutil.set(d.outil, { outil: d.outil, empreinte: d.empreinte, decision: d.decision, le: d.le, auteur: d.auteur });
  }
  return [...parOutil.values()];
}

/** Texte stable d'un dessin (l'empreinte sha256 est faite par le service). */
export function formeEmpreinte(d: DessinLogo): string {
  return JSON.stringify([d.vue, d.noeuds.map(([balise, a]) => [balise, a.d, a.fill ?? ""])]);
}

export function logoPermis(x: {
  outil: string;
  dessin: DessinLogo | null;
  empreinte: string;
  /** L'entrée du manifeste (côté Studio) : ce fichier, voisin du rendu, ne charge jamais le manifeste. */
  entree: { statut: StatutLogo; empreinteSha256: string } | undefined;
  /** Ce que `controlerEntreeLogo` trouve à cette entrée ; une seule faute ferme le verrou. */
  fautes: readonly string[];
  decisions: readonly DecisionLogo[];
  dejaAcceptes: readonly string[];
}): { ok: true } | { ok: false; raison: RaisonSansLogo } {
  const non = (raison: RaisonSansLogo) => ({ ok: false as const, raison });
  if (!x.dessin) return non("sans-logo");
  if (!x.entree || x.fautes.length) return non("conditions-inconnues");
  if (x.entree.statut === "interdit" || x.entree.statut === "texte-seul") return non("conditions-interdites");
  const decision = x.decisions.filter((d) => d.outil === x.outil).at(-1);
  if (decision?.decision === "non") return non("refuse");
  if (!decision && !x.dejaAcceptes.includes(x.outil)) return non("a-valider");
  if (x.entree.empreinteSha256 !== x.empreinte || (decision && decision.empreinte !== x.empreinte)) return non("empreinte-changee");
  return { ok: true };
}
