/**
 * Style verrouillé du face caméra : lecture, écriture et figement dans une commande. Valeur enregistrée sous
 * `facecam.styleVerrouille` : `{ courant, historique }` (versions remplacées, la plus récente d'abord).
 */
import "server-only";
import { formatsDemandes } from "@/briques/formats-facecam/ratios";
import { schemaStyleVerrouille, STYLE_NEUTRE, type OrigineStyle, type StyleVerrouille } from "@/domaine/facecam-style";
import type { Video } from "@/domaine/types";
import { ecrireParametre, ErreurStudio, sousVerrou } from "./_commun";
import { lireReglageFacecam } from "./reglages-facecam";

const CLE = "facecam.styleVerrouille";
const HISTORIQUE_MAX = 50;

/** Réglage absent ou illisible : le style neutre, sans historique. */
async function lireEnregistre(): Promise<{ courant: StyleVerrouille; historique: StyleVerrouille[] }> {
  const brut = (await lireReglageFacecam(CLE)) as { courant?: unknown; historique?: unknown } | null;
  const courant = schemaStyleVerrouille.safeParse(brut?.courant);
  if (!courant.success) return { courant: structuredClone(STYLE_NEUTRE), historique: [] };
  return { courant: courant.data, historique: Array.isArray(brut!.historique) ? (brut!.historique as StyleVerrouille[]) : [] };
}

export async function lireStyleCourant(): Promise<StyleVerrouille> {
  return (await lireEnregistre()).courant;
}

/** Écrit la version suivante, si personne n'a écrit depuis que `numeroLu` a été lu. */
export async function ecrireStyle(nouveau: StyleVerrouille, numeroLu: number): Promise<StyleVerrouille> {
  return sousVerrou(async () => {
    const { courant, historique } = await lireEnregistre();
    if (courant.numero !== numeroLu) throw new ErreurStudio("STYLE_CHANGE", "Le style a changé, rechargez");
    const lu = schemaStyleVerrouille.safeParse({ ...nouveau, numero: numeroLu + 1 });
    if (!lu.success) {
      const champs = lu.error.issues.map((i) => i.path.join(".") || "style").join(", ");
      throw new ErreurStudio("STYLE_INVALIDE", `Style refusé, valeur non permise : ${champs}.`);
    }
    await ecrireParametre(CLE, { courant: lu.data, historique: [courant, ...historique].slice(0, HISTORIQUE_MAX) });
    return lu.data;
  });
}

/** Les champs du style qu'une vidéo peut choisir elle-même (seulement ceux qu'elle a réellement choisis). */
function choixDeLaVideo(video: Video): Record<string, unknown> {
  const s = video.styles;
  const formats = (video.entrees as { facecamFormats?: unknown } | undefined)?.facecamFormats;
  const choix: Record<string, unknown> = {
    "couleurs.lutId": s.lutId,
    "couleurs.intensite": s.intensiteLut,
    "sousTitres.modeleId": s.sousTitresBase,
    "bruitages.niveau": s.bruitages,
    "animation.niveauParDefaut": s.dosageMotion,
    "sortie.formats": Array.isArray(formats) && formats.length ? formatsDemandes(formats) : undefined,
  };
  return Object.fromEntries(Object.entries(choix).filter(([, v]) => v !== undefined));
}

/** Ordre au figement : choix de la vidéo, puis style enregistré, puis défaut du code. */
export async function figerStylePourVideo(video: Video): Promise<{ styleVerrouille: StyleVerrouille; styleOrigine: Record<string, OrigineStyle> }> {
  const courant = await lireStyleCourant();
  const socle: OrigineStyle = courant.numero === STYLE_NEUTRE.numero ? "defaut" : "style";
  const copie = structuredClone(courant) as unknown as Record<string, unknown>;
  const styleOrigine: Record<string, OrigineStyle> = {};
  for (const [partie, valeur] of Object.entries(copie)) {
    if (!valeur || typeof valeur !== "object") continue;
    for (const champ of Object.keys(valeur)) styleOrigine[`${partie}.${champ}`] = socle;
  }
  for (const [chemin, valeur] of Object.entries(choixDeLaVideo(video))) {
    const [partie, champ] = chemin.split(".");
    (copie[partie] as Record<string, unknown>)[champ] = valeur;
    styleOrigine[chemin] = "video";
  }
  return { styleVerrouille: copie as unknown as StyleVerrouille, styleOrigine };
}
