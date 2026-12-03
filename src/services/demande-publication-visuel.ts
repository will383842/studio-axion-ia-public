/**
 * L5-01 : traduit un visuel (images ou PDF, avec textes alternatifs) en demande de publication (PUR).
 * Aucun envoi : la demande est un brouillon, `envoiAutorise` reste faux (rien ne part sans le geste du fondateur).
 */
import { PROFILS_RESEAUX, type Reseau } from "@/briques/visuels/reseaux";
import { DESCRIPTION_EPINGLE_MAX } from "@/fournisseurs/publication/epingle-limites";
import { verifierTexteAlternatif, type ErreurTexteAlternatif } from "./texte-alternatif-visuel";

export interface FichierVisuel {
  /** « video » n'est accepté que pour Pinterest (V1e1), une seule à la fois. */
  type: "image" | "pdf" | "video";
  cle: string;
  alt: string;
}

export type ErreurDemandeVisuel = "aucun-fichier" | "format-refuse" | "trop-de-pages" | "legende-trop-longue" | ErreurTexteAlternatif;

/** Profil Pinterest local : `briques/visuels/reseaux.ts` est copié dans l'image de rendu et n'est pas touché. */
export const PROFIL_PINTEREST = { livrable: "images", pagesMax: 1, legendeMax: DESCRIPTION_EPINGLE_MAX } as const;
const profilDe = (r: Reseau | "pinterest") => (r === "pinterest" ? PROFIL_PINTEREST : PROFILS_RESEAUX[r]);

export interface DemandeVisuel {
  reseau: Reseau | "pinterest";
  medias: { cle: string; alt: string }[];
  legende?: string;
  envoiAutorise: false;
}

export type ResultatDemandeVisuel = { ok: true; demande: DemandeVisuel } | { ok: false; erreurs: ErreurDemandeVisuel[] };

export function construireDemandeVisuel(entree: { reseau: Reseau | "pinterest"; fichiers: FichierVisuel[]; legende?: string }): ResultatDemandeVisuel {
  const { reseau, fichiers, legende } = entree;
  const profil = profilDe(reseau);
  const erreurs = new Set<ErreurDemandeVisuel>();
  if (fichiers.length === 0) erreurs.add("aucun-fichier");
  const attendu = profil.livrable === "pdf" ? "pdf" : "image";
  // V1e1 : la vidéo n'est permise que sur Pinterest, seule (jamais mêlée à une image ou un PDF).
  const videoPinterest = reseau === "pinterest" && fichiers.some((f) => f.type === "video");
  if (videoPinterest && fichiers.some((f) => f.type !== "video")) erreurs.add("format-refuse");
  else if (fichiers.some((f) => f.type !== (videoPinterest ? "video" : attendu))) erreurs.add("format-refuse");
  else if (attendu === "pdf" && fichiers.length > 1) erreurs.add("trop-de-pages");
  if ((attendu === "image" || videoPinterest) && fichiers.length > profil.pagesMax) erreurs.add("trop-de-pages");
  if (legende !== undefined && [...legende].length > profil.legendeMax) erreurs.add("legende-trop-longue");
  for (const f of fichiers) {
    const v = verifierTexteAlternatif(f.alt, reseau);
    if (!v.ok) v.erreurs.forEach((e) => erreurs.add(e));
  }
  if (erreurs.size) return { ok: false, erreurs: [...erreurs] };
  return {
    ok: true,
    demande: {
      reseau,
      medias: fichiers.map((f) => ({ cle: f.cle, alt: f.alt.trim() })),
      ...(legende !== undefined ? { legende } : {}),
      envoiAutorise: false,
    },
  };
}
