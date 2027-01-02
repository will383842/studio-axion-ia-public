/**
 * PROFIL DE SON du face caméra (`son.profilSon` du style verrouillé). PUR : le moteur n'importe aucun service, la
 * question « l'aligneur sait-il faire ? » lui est passée (capacité `son.profil`).
 *
 * L'enveloppe ajoute `parametres.profil` à la seule route `son`. Rien à envoyer (profil nul, aligneur trop ancien ou
 * muet) : la demande part telle quelle, donc le son d'aujourd'hui.
 */
import type { FournisseurFacecam } from "@/fournisseurs/facecam/client";

/** Niveau de la vidéo livrée ; les mêmes valeurs que `CIBLE_LUFS` et `CRETE_DBTP` de l'aligneur (vérifié par essai). */
export const NIVEAU_LIVRE = { lufs: -14, creteMaxDbtp: -1.5 } as const;

/** Les profils que l'aligneur sait traiter. */
export type ProfilEnvoye = "clair";

export function facecamAvecProfilSon(f: FournisseurFacecam, profil: ProfilEnvoye | null, capable: () => Promise<boolean>): FournisseurFacecam {
  if (profil === null) return f;
  return {
    id: f.id,
    mode: f.mode,
    async soumettre(route, demande) {
      if (route !== "son" || !(await capable().catch(() => false))) return f.soumettre(route, demande);
      return f.soumettre(route, { ...demande, parametres: { ...demande.parametres, profil } });
    },
    suivre: (route, idTravail) => f.suivre(route, idTravail),
  };
}
