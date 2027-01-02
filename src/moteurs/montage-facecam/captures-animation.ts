/**
 * D-10 : la capture inclinée. PUR. Le cadre d'une capture et sa place sur la phrase choisie par la personne. Rien ne part
 * chez Claude : ni nom, ni phrase, ni image. Personne ne l'appelle encore (le transport viendra avec l'étape d'animation).
 */
import { lireCaptures, placerCaptures, type Cadre01, type CaptureFacecam } from "@/domaine/captures-facecam";
import { depuisElements, type MotMonte, type PlaquetteAncree } from "@/domaine/facecam-animation";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import type { Intervalle } from "./monteur/temps";

export const CAPTURE = Object.freeze({ largeurMax: 929, hauteurMax: 566, inclinaisonDeg: 3, dureeSec: 3.2, poseMinSec: 1.5, texteMinPx: 24 });
/** Le modèle du lot 7 : recopié (son catalogue n'est lu que par les règles et le choix), égalité tenue par un essai. */
export const MODELE_CAPTURE = "capture-inclinee";
/** Entrée, 1,5 s de pose, sortie. */
const DUREE_MIN_SEC = 2.1;
const LARGEUR_DEBOUT = 600;
/** Au-delà, un écran couché montré en entier ne se lit plus. */
const LARGEUR_LISIBLE_MAX = 620;
const AGRANDI_MAX = 2;
const ENTIERE: Cadre01 = { x: 0, y: 0, l: 1, h: 1 };

const px = (v: number) => Math.max(1, Math.floor(v + 1e-6));

/**
 * Taille affichée et partie de l'image montrée (fractions). `texteLisible` : `null` quand les dimensions sont inconnues
 * (la réception les note alors à 1).
 */
export function cadreCapture(c: Pick<CaptureFacecam, "largeur" | "hauteur" | "zone">, limites: { largeurMax: number; hauteurMax: number } = CAPTURE): { largeur: number; hauteur: number; fenetre: Cadre01; texteLisible: boolean | null } {
  const { largeurMax, hauteurMax } = limites;
  const { largeur, hauteur, zone } = c;
  if (!(largeur > 1 && hauteur > 1)) return { largeur: largeurMax, hauteur: hauteurMax, fenetre: ENTIERE, texteLisible: null };
  const debout = hauteur > largeur;
  if (zone) {
    const s = Math.min(largeurMax / (zone.l * largeur), hauteurMax / (zone.h * hauteur), AGRANDI_MAX);
    return { largeur: px(zone.l * largeur * s), hauteur: px(zone.h * hauteur * s), fenetre: zone, texteLisible: s >= (debout ? 0.5 : 1.5) };
  }
  if (debout) {
    const s = Math.min(Math.min(LARGEUR_DEBOUT, largeurMax) / largeur, AGRANDI_MAX);
    const h = Math.min(hauteurMax, px(hauteur * s));
    return { largeur: px(largeur * s), hauteur: h, fenetre: { x: 0, y: 0, l: 1, h: Math.min(1, h / (hauteur * s)) }, texteLisible: s >= 0.5 };
  }
  const s = Math.min(largeurMax / largeur, hauteurMax / hauteur, AGRANDI_MAX);
  return { largeur: px(largeur * s), hauteur: px(hauteur * s), fenetre: ENTIERE, texteLisible: largeur <= LARGEUR_LISIBLE_MAX };
}

/**
 * Chaque capture sur le premier mot de sa phrase. `occupes` : les passages déjà pris ; une capture posée en devient un.
 * `lectures` : média du plan → clé de rangement, pour les seules captures posées.
 */
export function plaquettesCaptures(x: {
  captures: readonly (CaptureFacecam & { cle: string })[];
  mots: readonly MotMonte[];
  dureeSec: number;
  occupes: readonly Intervalle[];
}): { plaquettes: PlaquetteAncree[]; lectures: Record<string, string>; absentes: { id: string; raison: "introuvable" | "pas-de-place" }[] } {
  const captures = lireCaptures(x.captures) as (CaptureFacecam & { cle: string })[];
  const { placees, introuvables } = placerCaptures(captures, x.mots);
  const absentes: { id: string; raison: "introuvable" | "pas-de-place" }[] = introuvables.map((id) => ({ id, raison: "introuvable" }));
  const lectures: Record<string, string> = {};
  const pris: Intervalle[] = [...x.occupes];
  const elements: ElementV4Plan[] = [];
  for (const { id, mot, debutSec } of [...placees].sort((a, b) => a.debutSec - b.debutSec)) {
    const dedans = pris.some((p) => p.debutSec <= debutSec && debutSec < p.finSec);
    const fin = Math.min(debutSec + CAPTURE.dureeSec, x.dureeSec, ...pris.filter((p) => p.debutSec > debutSec).map((p) => p.debutSec));
    if (dedans || fin - debutSec < DUREE_MIN_SEC - 1e-9) {
      absentes.push({ id, raison: "pas-de-place" });
      continue;
    }
    const media = `capture/${id}`;
    lectures[media] = captures.find((c) => c.id === id)!.cle;
    pris.push({ debutSec, finSec: fin });
    elements.push({ id: MODELE_CAPTURE, debut: debutSec, fin, medias: [media], motIndex: mot });
  }
  // Seules les plaquettes sont reprises : le niveau et le numéro de style appartiennent au bloc de l'appelant.
  const { plaquettes } = depuisElements(elements, x.mots, { moteur: "plaquettes-v4", niveau: "sobre", numeroStyle: 0 });
  return { plaquettes: plaquettes.map((p, k) => ({ ...p, id: `c${k + 1}` })), lectures, absentes };
}

/** D-10 : les lignes du bilan. `noms` : identifiant → nom donné par la personne, affiché en texte. */
export function phrasesBilanCaptures(x: {
  montrees: number;
  absentes: readonly { id: string; raison: "introuvable" | "pas-de-place" }[];
  /** Montrées, mais au texte trop petit (`texteLisible: false`). */
  illisibles: readonly string[];
  noms: Readonly<Record<string, string>>;
}): string[] {
  const nom = (id: string) => `Capture « ${(x.noms[id] ?? id).slice(0, 60)} »`;
  return [
    ...(x.montrees > 0 ? [`${x.montrees} capture${x.montrees > 1 ? "s montrées" : " montrée"}.`] : []),
    ...x.absentes.map((a) => `${nom(a.id)} : ${a.raison === "introuvable" ? "je n'ai pas retrouvé la phrase" : "pas de place pour la montrer à ce moment"}.`),
    ...x.illisibles.map((id) => `${nom(id)} : le texte est trop petit pour être lu sur un téléphone. Recadrez-la.`),
  ];
}
