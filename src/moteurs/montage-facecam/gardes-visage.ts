/**
 * GARDES DU VISAGE (C-05) : enveloppe du fournisseur face caméra. Quand le réglage `facecam.gardesVisage` est allumé,
 * la passe image reçoit `parametres.gardesVisage: true` ; éteint, la demande part telle quelle (même objet).
 * Les deux passes (9:16 et autres formats) passent par le même fournisseur. PUR.
 */
import type { FournisseurFacecam } from "@/fournisseurs/facecam/client";

export function facecamAvecGardes(f: FournisseurFacecam, allume: () => Promise<boolean>): FournisseurFacecam {
  return {
    id: f.id,
    mode: f.mode,
    async soumettre(route, demande) {
      if (route !== "image" || demande.parametres?.etape !== "passe") return f.soumettre(route, demande);
      // Réglage ou capacité illisible : rien n'est allumé.
      const oui = await allume().catch(() => false);
      return f.soumettre(route, oui ? { ...demande, parametres: { ...demande.parametres, gardesVisage: true } } : demande);
    },
    suivre: (route, idTravail) => f.suivre(route, idTravail),
  };
}
