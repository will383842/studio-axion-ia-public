/**
 * Style verrouillé du face caméra : lecture, écriture et figement dans une commande. Valeur enregistrée sous
 * `facecam.styleVerrouille` : `{ courant, historique }` (versions remplacées, la plus récente d'abord).
 */
import "server-only";
import { declinaisonsDemandees, formatsDemandes, lireFormatsFacecam } from "@/briques/formats-facecam/ratios";
import { schemaStyleVerrouille, STYLE_NEUTRE, type OrigineStyle, type StyleVerrouille } from "@/domaine/facecam-style";
import { appliquerReglages, champsOuverts, lireReglages, seulement, type CleReglage } from "@/domaine/reglages-facecam-ecran";
import type { Video } from "@/domaine/types";
import { capaciteDisponible } from "./capacites-conteneurs";
import { ecrireParametre, ErreurStudio, sousVerrou } from "./_commun";
import { lireReglageFacecam } from "./reglages-facecam";

const CLE = "facecam.styleVerrouille";
const HISTORIQUE_MAX = 50;

/**
 * Réglage absent : le neutre. Style courant illisible : le neutre aussi, mais la valeur brute et l'historique sont
 * gardés pour la prochaine écriture.
 */
async function lireEnregistre(): Promise<{ courant: StyleVerrouille; historique: unknown[]; aGarder: unknown[] }> {
  const brut = await lireReglageFacecam<unknown>(CLE);
  const objet = brut && typeof brut === "object" ? (brut as { courant?: unknown; historique?: unknown }) : {};
  const historique = Array.isArray(objet.historique) ? (objet.historique as unknown[]) : [];
  const courant = schemaStyleVerrouille.safeParse(objet.courant);
  if (courant.success) return { courant: courant.data, historique, aGarder: [courant.data] };
  const neutre = structuredClone(STYLE_NEUTRE);
  if (brut === null || brut === undefined) return { courant: neutre, historique, aGarder: [neutre] };
  // Un historique qui n'est pas une liste ne se recopie pas champ à champ : la valeur entière est gardée.
  const entier = objet.historique !== undefined && !Array.isArray(objet.historique);
  return { courant: neutre, historique, aGarder: [entier ? brut : (objet.courant ?? brut)] };
}

/** Plus grand numéro lisible parmi des valeurs enregistrées, même illisibles comme styles (0 si aucun). */
function plusGrandNumero(valeurs: unknown[]): number {
  return valeurs.reduce<number>((max, v) => {
    const { numero, courant } = (v && typeof v === "object" ? v : {}) as { numero?: unknown; courant?: { numero?: unknown } };
    return [numero, courant?.numero].reduce<number>((m, n) => (Number.isSafeInteger(n) ? Math.max(m, n as number) : m), max);
  }, 0);
}

export async function lireStyleCourant(): Promise<StyleVerrouille> {
  return (await lireEnregistre()).courant;
}

/** Écrit la version suivante, si personne n'a écrit depuis que `numeroLu` a été lu. */
export async function ecrireStyle(nouveau: StyleVerrouille, numeroLu: number): Promise<StyleVerrouille> {
  return sousVerrou(async () => {
    const { courant, historique, aGarder } = await lireEnregistre();
    if (courant.numero !== numeroLu) throw new ErreurStudio("STYLE_CHANGE", "Le style a changé, rechargez");
    const numero = plusGrandNumero([...aGarder, ...historique]) + 1;
    const lu = schemaStyleVerrouille.safeParse({ ...nouveau, numero });
    if (!lu.success) {
      const champs = lu.error.issues.map((i) => i.path.join(".") || "style").join(", ");
      throw new ErreurStudio("STYLE_INVALIDE", `Style refusé, valeur non permise : ${champs}.`);
    }
    await ecrireParametre(CLE, { courant: lu.data, historique: [...aGarder, ...historique].slice(0, HISTORIQUE_MAX) });
    return lu.data;
  });
}

/** Les réglages simples ouverts aujourd'hui, et le style courant qui en décide. */
export async function ouvertureDesReglages(): Promise<{ courant: StyleVerrouille; ouverts: CleReglage[] }> {
  const courant = await lireStyleCourant();
  const reglages = {
    "dosageMotion.actif": await lireReglageFacecam("dosageMotion.actif"),
    "facecam.sousTitresMaison": await lireReglageFacecam("facecam.sousTitresMaison"),
    "facecam.recalculCoupes": await lireReglageFacecam("facecam.recalculCoupes"),
    // Demandée à l'aligneur (3 s au plus, jamais d'erreur) seulement quand l'écran unique est allumé.
    "capacite.son.profils": (await lireReglageFacecam("facecam.ecranUnique")) === true && (await capaciteDisponible("son.profils")).etat === "disponible",
  };
  return { courant, ouverts: champsOuverts({ style: courant, reglages }) };
}

/** Les champs du style qu'une vidéo peut choisir elle-même (seulement ceux qu'elle a réellement choisis). */
function choixDeLaVideo(video: Video): Record<string, unknown> {
  const s = video.styles;
  // Les pastilles écrivent `video.ratios`, le monteur `entrees.facecamFormats` : le 9:16 seul n'est pas un choix.
  const declinaisons = declinaisonsDemandees(video.ratios, lireFormatsFacecam(video.entrees).ratios);
  const choix: Record<string, unknown> = {
    "couleurs.lutId": s.lutId,
    "couleurs.intensite": s.intensiteLut,
    "sousTitres.modeleId": s.sousTitresBase,
    "bruitages.niveau": s.bruitages,
    "animation.niveauParDefaut": s.dosageMotion,
    "sortie.formats": declinaisons.length ? formatsDemandes(declinaisons) : undefined,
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
  const fige = { styleVerrouille: copie as unknown as StyleVerrouille, styleOrigine };
  // D-20a : les choix faits avant l'envoi passent en dernier. Champ fermé ou illisible : ignoré.
  const choisis = (video.entrees as { facecamReglages?: unknown } | undefined)?.facecamReglages;
  if (!choisis) return fige;
  const { ouverts } = await ouvertureDesReglages();
  const valeurs = seulement(lireReglages(choisis).valeurs, ouverts);
  const { styleVerrouille, styleOrigine: origine } = appliquerReglages({ styles: fige, valeurs, courant });
  return { styleVerrouille: styleVerrouille!, styleOrigine: origine! };
}
