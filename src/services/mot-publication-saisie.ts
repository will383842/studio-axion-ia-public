/**
 * Saisie du mot à commenter d'une publication (T10 PR4). Fonctions PURES : aucune écriture, aucun réseau, aucun interrupteur.
 * Elles décident seulement si le mot peut être rangé sur la publication ; l'action serveur écrit ensuite (et n'allume rien :
 * `reponseAutoMot` n'est jamais touché ici).
 */
import { detecterConflitsMots } from "@/domaine/guide-reseau/registre-mots-publication";
import { controlerLegendeMot, motAdmissible } from "@/domaine/guide-reseau/mot-publication";
import { normaliserMot } from "@/domaine/guide-reseau/mot-normalise";
import type { Publication } from "@/domaine/types";

export const PHRASE_MOT_REFUS_RESEAU = "Le mot à commenter n'est possible que sur un post Facebook ou Instagram (pas une Story).";
export const PHRASE_MOT_INVALIDE = "Ce mot n'est pas valide : un seul mot, sans espace, lettres ou chiffres.";
export const PHRASE_MOT_ABSENT_LEGENDE = "Le mot doit apparaître dans la légende de la publication. Ajoutez-le au texte, puis enregistrez le mot.";

export type VerdictMot = { ok: true; motCommentaire: string | null; guideId: string | null } | { ok: false; message: string };

const net = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * Vérifie un mot saisi pour `publication`. `autres` : les autres publications du calendrier (pour détecter un conflit de guide
 * sur le même réseau). Un mot vide retire le mot (toujours permis). Toute phrase de refus est en français.
 */
export function verifierMotPublication(
  publication: Publication,
  premierCommentaire: string,
  autres: readonly Publication[],
  saisie: { mot: unknown; guideId?: unknown },
): VerdictMot {
  const brut = net(saisie.mot);
  if (brut === "") return { ok: true, motCommentaire: null, guideId: null };
  if (!motAdmissible(publication)) return { ok: false, message: PHRASE_MOT_REFUS_RESEAU };
  const mot = normaliserMot(brut);
  if (mot === null) return { ok: false, message: PHRASE_MOT_INVALIDE };
  const guide = net(saisie.guideId) || null;
  const candidate: Publication = { ...publication, motCommentaire: mot, guideId: guide ?? undefined };

  const controle = controlerLegendeMot(candidate, publication.texte ?? "", premierCommentaire);
  if (!controle.ok) {
    const absent = controle.raisons.find((r) => r.includes("n'apparaît pas"));
    return { ok: false, message: absent ? PHRASE_MOT_ABSENT_LEGENDE : controle.raisons.join(" ") };
  }

  const conflit = detecterConflitsMots([...autres.filter((p) => p.id !== publication.id), candidate]).find((c) => c.publicationIds.includes(publication.id));
  if (conflit) {
    return {
      ok: false,
      message: `Le mot « ${conflit.mot} » est déjà utilisé sur ce réseau pour un autre guide (${conflit.publicationIds.length - 1} autre publication). Choisissez un autre mot ou le même guide.`,
    };
  }
  return { ok: true, motCommentaire: mot, guideId: guide };
}
