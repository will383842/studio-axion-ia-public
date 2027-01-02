/**
 * TEINT VISÉ (C-03) : enveloppe du fournisseur face caméra. Le champ de style `visage.peauCible` vide (défaut) rend le
 * même fournisseur. Posé, la passe image reçoit `parametres.peauCible` si le conteneur sait la lire ; sinon la demande
 * part telle quelle (même objet). Les deux passes (9:16 et autres formats) passent par le même fournisseur. PUR.
 */
import type { FournisseurFacecam } from "@/fournisseurs/facecam/client";
import type { StyleVerrouille } from "@/domaine/facecam-style";

export function facecamAvecPeauCible(f: FournisseurFacecam, cible: StyleVerrouille["visage"]["peauCible"], capable: () => Promise<boolean>): FournisseurFacecam {
  if (!cible) return f;
  const { L, a, b } = cible;
  return {
    id: f.id,
    mode: f.mode,
    async soumettre(route, demande) {
      if (route !== "image" || demande.parametres?.etape !== "passe") return f.soumettre(route, demande);
      // Capacité illisible : rien n'est changé.
      if (!(await capable().catch(() => false))) return f.soumettre(route, demande);
      // La cible seule fait foi : l'ancienne référence de la peau (mesurée avant la LUT) ne part plus ; le mur reste.
      const { lookWill, ...parametres } = demande.parametres;
      const { peauLab: _ancienne, ...mur } = (lookWill ?? {}) as Record<string, unknown>;
      void _ancienne;
      return f.soumettre(route, { ...demande, parametres: { ...parametres, ...(Object.keys(mur).length ? { lookWill: mur } : {}), peauCible: { L, a, b } } });
    },
    suivre: (route, idTravail) => f.suivre(route, idTravail),
  };
}
