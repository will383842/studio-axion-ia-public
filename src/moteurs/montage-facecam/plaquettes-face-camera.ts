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
const SORTIE = 6;
const NEUF: Readonly<Record<string, keyof typeof ENTREE>> = Object.freeze({
  EtiquetteTete: "M1", MotSaute: "M1", RangeePastilles: "M1", Chrono: "M1",
  CarteChecklist: "M2", CarteComparaison: "M2", CarteStatuts: "M2", GraphiqueBarres: "M2", JaugePourcentage: "M2",
});

/** Image (depuis le début de la plaquette) d'un instant dit. */
const image = (e: ElementV4Plan, t: number) => Math.max(0, Math.round((t - e.debut) * IPS));

/** Image où le chiffre s'arrête, comme le registre le dessine ; `null` : pas de chiffre qui compte. */
function arretChiffre(e: ElementV4Plan): number | null {
  const instants = (e.instants ?? []).map((t) => image(e, t));
  if (e.id === "Chrono") return (instants.length ? instants[0] : 10) + 14;
  if (e.id === "JaugePourcentage") {
    const premier = instants[0] ?? 4;
    return Math.max(premier + 6, instants[instants.length - 1] ?? 0);
  }
  // Barres aux valeurs dites : axe, puis une barre toutes les 2 images (4 au plus), 13 images de montée.
  if (e.id === "GraphiqueBarres" && e.valeurs) return Math.max(3, instants[0] ?? 3) + 4 + 2 * (e.valeurs.length - 1) + 13;
  return null;
}

/** Secondes : entrée + pose + sortie ; chaque élément daté a fini d'entrer ; 0,5 s après le dernier chiffre. */
export function dureeMinimale(e: ElementV4Plan): number {
  const entree = ENTREE[NEUF[e.id] ?? "M1"];
  const dits = [...(e.instants ?? []), ...(e.lignes ?? []).map((l) => l.a)].map((t) => image(e, t));
  const arret = arretChiffre(e);
  return Math.max(
    (entree + SORTIE) / IPS + LIMITES.poseMinSec,
    (Math.max(0, ...dits) + entree + SORTIE) / IPS,
    arret === null ? 0 : (arret + SORTIE) / IPS + LIMITES.poseChiffreSec,
  );
}

export function adapterPlaquette(e: ElementV4Plan, borneFinSec: number): { element: ElementV4Plan } | { ecartee: RaisonEcart } {
  if (HORS_FACE_CAMERA.includes(e.id)) return { ecartee: "hors-face-camera" };
  // Une liste dite n'est jamais tronquée : au-delà de trois, la plaquette entière est écartée.
  if (LISTES.has(e.id) && (e.lignes?.length ?? 0) > LIMITES.elements) return { ecartee: "trop-d-elements" };
  const fiche = ficheV4(e.id);
  if (!NEUF[e.id] || !fiche || !("dureeSec" in fiche)) return { element: e };
  const minimum = dureeMinimale(e);
  if (e.fin - e.debut >= minimum - 1e-6) return { element: e };
  if (minimum > fiche.dureeSec[1] + 1e-6) return { ecartee: "trop-long" };
  if (e.debut + minimum > borneFinSec + 1e-6) return { ecartee: "trop-court" };
  return { element: { ...e, fin: e.debut + minimum } };
}
