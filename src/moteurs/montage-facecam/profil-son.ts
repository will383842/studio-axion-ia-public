/**
 * PROFIL DE SON du face caméra (`son.profilSon` du style verrouillé). PUR : le moteur n'importe aucun service, la
 * question « l'aligneur sait-il faire ce profil ? » lui est passée (capacité : `CAPACITE_DU_PROFIL`).
 *
 * L'enveloppe ajoute `parametres.profil` à la seule route `son`. Rien à envoyer (profil nul, aligneur trop ancien ou
 * muet) : la demande part telle quelle, donc le son d'aujourd'hui.
 */
import type { FournisseurFacecam } from "@/fournisseurs/facecam/client";

/** Niveau de la vidéo livrée ; les mêmes valeurs que `CIBLE_LUFS` et `CRETE_DBTP` de l'aligneur (vérifié par essai). */
export const NIVEAU_LIVRE = { lufs: -14, creteMaxDbtp: -1.5 } as const;

/** Les profils que l'aligneur sait traiter (« actuel » n'envoie rien). */
export type ProfilEnvoye = "clair" | "naturel" | "aucun";

/** Un aligneur qui ne connaît que « clair » annonce `son.profil` et refuserait les deux autres : d'où `son.profils`. */
export const CAPACITE_DU_PROFIL: Record<ProfilEnvoye, string> = { clair: "son.profil", naturel: "son.profils", aucun: "son.profils" };

export function facecamAvecProfilSon(f: FournisseurFacecam, profil: ProfilEnvoye | null, capable: (profil: ProfilEnvoye) => Promise<boolean>): FournisseurFacecam {
  if (profil === null) return f;
  return {
    id: f.id,
    mode: f.mode,
    async soumettre(route, demande) {
      if (route !== "son" || !(await capable(profil).catch(() => false))) return f.soumettre(route, demande);
      return f.soumettre(route, { ...demande, parametres: { ...demande.parametres, profil } });
    },
    suivre: (route, idTravail) => f.suivre(route, idTravail),
  };
}
