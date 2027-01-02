/**
 * X-27 : DEUX PERSONNES À L'IMAGE, PRISE TRÈS LONGUE. PUR.
 * Enveloppe du fournisseur : réglage `facecam.casLimites` éteint ou illisible, les demandes partent telles quelles.
 * Aucune limite n'est un refus, et aucune n'est due à une dépense.
 */
import type { CommandeFabrication } from "@/domaine/types";
import type { DemandeFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam";

/** Secondes de retouche du visage permises par minute de prise. `null` = aucune limite (à écrire après la mesure). */
export const BUDGET_RETOUCHE_SEC_PAR_MINUTE: number | null = null;

/** En dessous, c'est un passant : rien n'est dit. */
const SECONDE_PERSONNE_PCT = 5;

export const deuxPersonnesVues = (autrePersonnePct: number | undefined): boolean => (autrePersonnePct ?? 0) >= SECONDE_PERSONNE_PCT;

/** La personne a demandé la version complète de CETTE vidéo (entrées de la commande, jamais le style). */
export function versionCompleteDemandee(c: Pick<CommandeFabrication, "entrees">): boolean {
  return (c.entrees as { facecamVersionComplete?: unknown } | undefined)?.facecamVersionComplete === true;
}

type Annuler = (...args: unknown[]) => unknown;

export function facecamAvecCasLimites(
  f: FournisseurFacecam,
  o: { allume: () => Promise<boolean>; versionComplete: boolean; dureePriseSec: number; budgetParMinute?: number | null },
): FournisseurFacecam {
  const budget = o.budgetParMinute === undefined ? BUDGET_RETOUCHE_SEC_PAR_MINUTE : o.budgetParMinute;
  const ajout = (route: RouteFacecam, demande: DemandeFacecam): Record<string, unknown> | null => {
    if (route === "visages") return { deuxVisages: true };
    if (route === "image" && demande.parametres?.etape === "passe" && budget !== null && !o.versionComplete) return { budgetRetoucheSec: Math.round((budget * o.dureePriseSec) / 60) };
    return null;
  };
  const annuler = (f as FournisseurFacecam & { annuler?: Annuler }).annuler;
  const enveloppe: FournisseurFacecam = {
    id: f.id,
    mode: f.mode,
    async soumettre(route, demande) {
      const parametres = ajout(route, demande);
      const allume = parametres !== null && (await o.allume().catch(() => false));
      return f.soumettre(route, allume ? { ...demande, parametres: { ...demande.parametres, ...parametres } } : demande);
    },
    suivre: (route, idTravail) => f.suivre(route, idTravail),
  };
  return annuler ? Object.assign(enveloppe, { annuler: annuler.bind(f) }) : enveloppe;
}
