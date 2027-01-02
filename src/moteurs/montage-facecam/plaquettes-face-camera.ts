import { ficheV4 } from "../montage-facecam-animee/realisateur/catalogue-v4";
import type { ElementV4Plan } from "../../domaine/facecam-animee/plan";

/**
 * D-07 : les règles des plaquettes PROPRES au face caméra. PUR. Le catalogue sert aussi l'ancien générateur animé : rien
 * n'y change ; `adapterPlaquette` prend une plaquette du plan et la rend conforme, ou dit pourquoi elle est écartée.
 * La durée n'est réglée que pour les neuf animations remises à niveau ; les autres passent telles quelles.
 */
export const HORS_FACE_CAMERA: readonly string[] = Object.freeze(["BadgeProfil"]);
export const LIMITES = Object.freeze({ elements: 3, motsParLigne: 2, motsEnTete: 3, poseMinSec: 1.2, poseChiffreSec: 0.5 });
export type RaisonEcart = "hors-face-camera" | "trop-d-elements" | "trop-long" | "trop-court";

const IPS = 30;
const LISTES = new Set(["CarteChecklist", "CarteStatuts", "RangeePastilles"]);
/** Images d'entrée en mode uni : plaque au-dessus de la tête (POP), carte (CHUTE). */
const ENTREE = { M1: 10, M2: 12 } as const;
/** Images entre le début de la sortie et la fin de la plaquette, comme le registre et le dessin la font partir. */
const SORTIES: Readonly<Record<string, number>> = Object.freeze({ EtiquetteTete: 9, MotSaute: 9, RangeePastilles: 15 });
const SORTIE = 6;
const NEUF: Readonly<Record<string, keyof typeof ENTREE>> = Object.freeze({
  EtiquetteTete: "M1", MotSaute: "M1", RangeePastilles: "M1", Chrono: "M1",
  CarteChecklist: "M2", CarteComparaison: "M2", CarteStatuts: "M2", GraphiqueBarres: "M2", JaugePourcentage: "M2",
});

/** Image (depuis le début de la plaquette) d'un instant dit. */
const image = (e: ElementV4Plan, t: number) => Math.max(0, Math.round((t - e.debut) * IPS));

/**
 * Image à partir de laquelle tout est arrivé et ne bouge plus, en mode uni : mêmes instants que le registre et les neuf
 * dessins (tenu par l'essai sur le dessin réel).
 */
function arrivee(e: ElementV4Plan): number {
  const instants = (e.instants ?? []).map((t) => image(e, t));
  const lignes = (e.lignes ?? []).map((l) => image(e, l.a));
  const mots = e.mots?.length ?? 0;
  switch (e.id) {
    case "EtiquetteTete":
      // Sur-étiquette (image 4), puis seconde ligne (11 images après son instant, 12 par défaut).
      return Math.max(e.lignes?.[0]?.texte ? 14 : 0, mots > 1 ? (instants[0] ?? 12) + 11 : 0);
    case "MotSaute":
      // Sur-étiquette : arrivée (8) + 15, puis 10 images. Sans elle : les traits d'impact s'effacent à 14.
      return e.mots?.[1] ? 33 : 14;
    case "RangeePastilles":
      return Math.max(4 + 2 * (lignes.length - 1) + 10, ...lignes.map((a) => a + 3));
    case "Chrono":
      // Arrêt du chiffre, libellé.
      return Math.max((instants[0] ?? 10) + 14, (instants[1] ?? 20) + 10);
    case "CarteChecklist":
      // Dernière ligne, sa coche (+6), puis la puce (+4, 10 images).
      return Math.max(0, ...lignes.map((a) => Math.max(3, a) + 20));
    case "CarteStatuts": {
      const dernier = Math.max(3, ...lignes);
      const fait = instants.length ? instants[0] : dernier + 18;
      return Math.max(dernier + 12, fait + 6);
    }
    case "CarteComparaison": {
      const [gauche, vs, droite] = instants.map((i) => Math.max(3, i));
      return Math.max((gauche ?? 0) + 8 + 2 * Math.max(0, lignes.length - 1), (vs ?? 0) + 10, (droite ?? 0) + 14);
    }
    case "GraphiqueBarres": {
      const [axe, fort, puce] = instants.map((i) => Math.max(3, i));
      if (axe === undefined) return 0;
      const dites = e.valeurs?.some((v) => v.valeur > 0) ? e.valeurs.length : 0;
      // Montée de la dernière barre ; sans valeurs dites, la ligne « AVANT » se trace après le mot fort.
      return Math.max(axe + 4 + 2 * ((dites || 5) - 1) + 13, !dites && fort !== undefined ? fort + 16 : 0, puce === undefined ? 0 : puce + 9);
    }
    case "JaugePourcentage": {
      const premier = instants[0] ?? 4;
      // Dernier saut, puis la puce « PRÊT ».
      return Math.max(premier + 6, instants[instants.length - 1] ?? 0) + 11;
    }
    default:
      return 0;
  }
}

/** Secondes : tout est entré (chaque élément daté compris), 36 images de pose, puis la sortie. */
export function dureeMinimale(e: ElementV4Plan): number {
  const entree = ENTREE[NEUF[e.id] ?? "M1"];
  const dits = [...(e.instants ?? []), ...(e.lignes ?? []).map((l) => l.a)].map((t) => image(e, t));
  const posee = Math.max(entree, ...dits.map((d) => d + entree), arrivee(e));
  return (posee + LIMITES.poseMinSec * IPS + (SORTIES[e.id] ?? SORTIE)) / IPS;
}

/** `mouvementUni` : la durée haute de la fiche monte alors jusqu'au minimum, sinon la plaquette trop courte est écartée. */
export function adapterPlaquette(e: ElementV4Plan, borneFinSec: number, mouvementUni = false): { element: ElementV4Plan } | { ecartee: RaisonEcart } {
  if (HORS_FACE_CAMERA.includes(e.id)) return { ecartee: "hors-face-camera" };
  // Une liste dite n'est jamais tronquée : au-delà de trois, la plaquette entière est écartée.
  if (LISTES.has(e.id) && (e.lignes?.length ?? 0) > LIMITES.elements) return { ecartee: "trop-d-elements" };
  const fiche = ficheV4(e.id);
  if (!NEUF[e.id] || !fiche || !("dureeSec" in fiche)) return { element: e };
  const minimum = dureeMinimale(e);
  if (e.fin - e.debut >= minimum - 1e-6) return { element: e };
  if (!mouvementUni && minimum > fiche.dureeSec[1] + 1e-6) return { ecartee: "trop-long" };
  if (e.debut + minimum > borneFinSec + 1e-6) return { ecartee: "trop-court" };
  return { element: { ...e, fin: e.debut + minimum } };
}
