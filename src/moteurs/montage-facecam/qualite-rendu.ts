/**
 * X-22c : QUALITÉ d'un rendu face caméra — PUR. « apercu » : la même vidéo, en petite image et avec une mention, pour
 * vérifier vite une retouche. Tout ce qui n'est pas exactement « apercu » est une finale. Personne n'écrit encore
 * `facecamQualite` : le réglage et le travail « aperçu » viendront après.
 */
import type { ParametresExport } from "@/briques/composition/scene";
import type { PlanCamera } from "@/briques/realisation";
import type { CommandeFabrication } from "@/domaine/types";
import { plansDuTemoin } from "./animation-temoin";
import type { RepriseChaine } from "./retouche";

export type QualiteRendu = "finale" | "apercu";
export const APERCU = Object.freeze({ largeur: 540, hauteur: 960, crf: 28, mention: "APERÇU" });
/** Début du nom des fichiers d'un aperçu : rien de ce qui le porte n'est repris par une autre version. */
export const PREFIXE_APERCU = "apercu-";

export function qualiteDe(c: Pick<CommandeFabrication, "entrees">): QualiteRendu {
  return (c.entrees as { facecamQualite?: unknown } | undefined)?.facecamQualite === "apercu" ? "apercu" : "finale";
}

export function sortieCadrage(q: QualiteRendu): { largeur: number; hauteur: number } {
  return q === "apercu" ? { largeur: APERCU.largeur, hauteur: APERCU.hauteur } : { largeur: 1080, hauteur: 1920 };
}

/** Export réduit : composé en grand, réduit en dernier ; note de qualité demandée à 0. */
export function exportApercu(e: ParametresExport): ParametresExport {
  return { ...e, apercu: { largeur: APERCU.largeur, hauteur: APERCU.hauteur }, mode: "crf", crf: APERCU.crf, vmafMin: 0 };
}

export function repriseEstFinale(r: RepriseChaine | null): boolean {
  return !!r && r.signature.qualite !== "apercu";
}

export function estCleApercu(cle: string | undefined): boolean {
  return !!cle && cle.slice(cle.lastIndexOf("/") + 1).startsWith(PREFIXE_APERCU);
}

/**
 * Contrôle de fin d'un aperçu : lisible à la bonne taille, durée juste, son présent. Une taille autre que 540 × 960
 * dit aussi que le rendu a ignoré l'aperçu (donc la mention). Mesure absente (simulation) : rien à redire.
 */
export function controleApercu(m: Partial<Record<"largeur" | "hauteur" | "dureeSec" | "audioCanaux", number>> | undefined, dureeAttendueSec: number): string | null {
  if (!m) return null;
  if ((m.largeur !== undefined && m.largeur !== APERCU.largeur) || (m.hauteur !== undefined && m.hauteur !== APERCU.hauteur)) return "L'aperçu n'est pas sorti à la bonne taille.";
  if (m.dureeSec !== undefined && Math.abs(m.dureeSec - dureeAttendueSec) > 0.5) return "L'aperçu n'a pas la durée attendue.";
  if (m.audioCanaux === 0) return "L'aperçu n'a pas de son.";
  return null;
}

/** X-37 : l'aperçu ne montre qu'UNE animation (`entrees.facecamTemoin`, écrit par `lancerApercu`). */
export function temoinDe(c: Pick<CommandeFabrication, "entrees">): { modelesEcartes: string[] } | null {
  const m = (c.entrees as { facecamTemoin?: unknown } | undefined)?.facecamTemoin;
  if (!m || typeof m !== "object") return null;
  const ecartes = (m as { modelesEcartes?: unknown }).modelesEcartes;
  return { modelesEcartes: Array.isArray(ecartes) ? ecartes.filter((x): x is string => typeof x === "string") : [] };
}

/** Les plans à cadrer : tous, ou en témoin ceux autour de l'animation. */
export function plansAuRendu(c: Pick<CommandeFabrication, "entrees">, plans: readonly PlanCamera[], animation: { debutSec: number; finSec: number }): { plans: readonly PlanCamera[]; decalageSec: number } {
  return temoinDe(c) ? plansDuTemoin(plans, animation) : { plans, decalageSec: 0 };
}

/** Les passages de la PRISE que ces plans montrent, ceux qui se touchent réunis : le son du témoin suit l'image. */
export function gardesDesPlans(plans: readonly PlanCamera[]): { debutSec: number; finSec: number }[] {
  const r: { debutSec: number; finSec: number }[] = [];
  for (const p of plans) {
    const dernier = r.at(-1);
    if (dernier && Math.abs(dernier.finSec - p.priseDebutSec) < 1e-3) dernier.finSec = p.priseFinSec;
    else r.push({ debutSec: p.priseDebutSec, finSec: p.priseFinSec });
  }
  return r;
}
