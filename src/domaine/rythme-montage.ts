/**
 * Le rythme d'un montage face caméra, chiffré sur ce que la version livrée retient (fiche X-35). PUR : aucune chaîne,
 * aucun contrôle de fin, rien de bloqué. Ne mesure ni « une idée par animation », ni les mots par bloc, ni le nombre
 * d'animations ou de bruitages.
 */
import { ELEMENT_MIN_SEC, SANS_CHANGEMENT_MAX_SEC } from "@/briques/dosage-motion/budgets";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { DENSITES_PLANS, type DensitePlans } from "@/briques/realisation/mots-forts";
import type { ElementLivre, SorteElement } from "./compte-rendu-montage";

export interface EcartRythme {
  sorte: "sans-changement" | "trop-court";
  debutSec: number;
  finSec: number;
  id?: string;
}

const ECARTS_MAX = 5;
/** Les éléments qui changent l'image : ni les sous-titres (ils changent tout le temps), ni un bruitage, ni un logo. */
const VISIBLES: readonly SorteElement[] = ["carte", "animation", "capture", "effet"];

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const intervalle = (v: unknown): boolean => !!v && fini((v as { debutSec?: unknown }).debutSec) && fini((v as { finSec?: unknown }).finSec);
const arrondi = (s: number) => Math.round(s * 1000) / 1000;
const duree = (e: { debutSec: number; finSec: number }) => e.finSec - e.debutSec;

/**
 * `plans` et `elements` : en temps du montage ; `gardes` : les passages gardés, en temps de la prise. `null` : la version
 * ne retient pas de quoi le dire.
 */
export function ecartsDeRythme(x: {
  plans: readonly { debutSec: number; finSec: number; cadre?: unknown }[];
  gardes: readonly { debutSec: number; finSec: number }[];
  elements: readonly ElementLivre[];
  niveau: DosageMotion;
  densite: DensitePlans | null;
  unSeulPlan: boolean;
}): EcartRythme[] | null {
  const { plans, elements } = x;
  if (!Array.isArray(plans) || !Array.isArray(elements) || !plans.length || !elements.length || !plans.every(intervalle)) return null;
  const gardes = Array.isArray(x.gardes) ? x.gardes.filter(intervalle) : [];

  // Une coupe fait sauter l'image, même au même cadre : son instant au montage est la somme des passages d'avant.
  const coupes: number[] = [];
  let monte = 0;
  for (const g of gardes) coupes.push((monte += duree(g)));
  const fin = gardes.length ? monte : Math.max(...plans.map((p) => p.finSec));

  const poses = elements.filter((e) => !!e && e.etat === "pose" && VISIBLES.includes(e.sorte) && fini(e.debutSec));

  const courts: Required<EcartRythme>[] = [];
  for (const e of [...poses].sort((a, b) => a.debutSec - b.debutSec)) {
    // Un effet suit la durée d'une transition (souvent 1 à 1,2 s) : jamais « trop court ». Il compte toujours pour les trous.
    if (e.sorte === "effet" || !fini(e.finSec) || e.finSec - e.debutSec >= ELEMENT_MIN_SEC - 1e-6) continue;
    const ecart = { sorte: "trop-court" as const, debutSec: e.debutSec, finSec: e.finSec, id: e.id };
    const avant = courts.at(-1);
    // Deux qui se touchent : un seul est dit, le plus court (réunir leurs durées mentirait).
    if (!avant || ecart.debutSec > avant.finSec + 1e-6) courts.push(ecart);
    else if (duree(ecart) < duree(avant)) courts[courts.length - 1] = ecart;
  }

  const trous: EcartRythme[] = [];
  if (!x.unSeulPlan) {
    // Jamais sous le plus long plan que la densité choisie fait exprès, plus une seconde.
    const seuil = Math.max(SANS_CHANGEMENT_MAX_SEC[x.niveau], x.densite ? DENSITES_PLANS[x.densite].max + 1 : 0);
    const cadres = plans.map((p) => JSON.stringify(p.cadre));
    const instants = [
      0,
      fin,
      ...plans.filter((_, i) => i > 0 && cadres[i] !== cadres[i - 1]).map((p) => p.debutSec),
      ...coupes,
      ...poses.flatMap((e) => (fini(e.finSec) ? [e.debutSec, e.finSec] : [e.debutSec])),
    ]
      .filter((t) => t >= 0 && t <= fin)
      .sort((a, b) => a - b);
    for (let i = 1; i < instants.length; i++) {
      if (instants[i] - instants[i - 1] > seuil + 1e-6) trous.push({ sorte: "sans-changement", debutSec: arrondi(instants[i - 1]), finSec: arrondi(instants[i]) });
    }
  }

  return [...trous, ...courts]
    .sort((a, b) => duree(b) - duree(a))
    .slice(0, ECARTS_MAX)
    .sort((a, b) => a.debutSec - b.debutSec);
}
