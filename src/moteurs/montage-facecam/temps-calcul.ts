/** Tableau des temps mesurés par étape (X-07b). Pur : lit `resultat.calcul` des travaux d'une chaîne. */
import type { EtatChaine } from "./chaine";

export function tempsParEtape(travaux: EtatChaine["travaux"], dureePriseSec: number): { etape: string; calculSec: number; attenteSec: number; parMinuteDePrise: number; picMo: number | null; detail?: Record<string, number> }[] {
  return Object.entries(travaux).flatMap(([etape, t]) => {
    const c = t?.resultat?.calcul as { dureeSec?: number; attenteSec?: number; picMo?: number | null } | undefined;
    if (typeof c?.dureeSec !== "number") return [];
    const parMinuteDePrise = dureePriseSec > 0 ? +((c.dureeSec * 60) / dureePriseSec).toFixed(1) : 0;
    return [{ etape, calculSec: c.dureeSec, attenteSec: c.attenteSec ?? 0, parMinuteDePrise, picMo: c.picMo ?? null, ...(t?.resultat?.tempsSec ? { detail: t.resultat.tempsSec as Record<string, number> } : {}) }];
  });
}
