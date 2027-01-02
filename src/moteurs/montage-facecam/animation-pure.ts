/**
 * LES ANIMATIONS DANS LA VIDÉO VERTICALE, partie pure (fiche A-10a). PUR : aucun réseau, aucune date, aucun hasard.
 * Appelée par `animation.ts`.
 */
import { choisirDansBudget } from "@/briques/dosage-motion/budgets";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { versPrise, type Intervalle } from "@/briques/coupes";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import type { MotMonte } from "@/domaine/facecam-animation";
import { MODELE_SCENE } from "@/domaine/scene-inventee";
import type { MotHorodate } from "@/domaine/types";
import {
  DEMI_HAUTEUR_SOUS_TITRES_V4, DESCENTE_V4, ficheV4, sousTitresSurLesYeuxV4, ySousTitresV4, type FicheCatalogueV4,
} from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { idsPlaquettesAVideoOuvertes } from "@/moteurs/montage-facecam-animee/plaquettes-video-ouvertes";
import { zoneTexte } from "@/reseaux/zone-texte";
import type { RatioFacecam } from "@/briques/formats-facecam/ratios";
import { geometrieAnimation } from "./geometrie-animation";
import { adapterPlaquette } from "./plaquettes-face-camera";

/** Air gardé de part et d'autre d'un passage occupé (s). */
const ECART_OCCUPE_SEC = 1;

type FicheDeLigne = Pick<FicheCatalogueV4, "descente" | "sousTitres" | "couvreVisage">;
/**
 * Les modèles du lot 7, absents des 26 : de quoi faire suivre les sous-titres. RECOPIÉ du catalogue du lot 7,
 * qui ne s'importe pas ici ; l'égalité est tenue par un essai.
 */
const SUR_LA_TETE: FicheDeLigne = { descente: DESCENTE_V4.D1, sousTitres: "base", couvreVisage: false };
const EN_CARTE: FicheDeLigne = { descente: DESCENTE_V4.D2, sousTitres: "carte", couvreVisage: false };
const FICHES_LOT7: ReadonlyMap<string, FicheDeLigne> = new Map([
  ["titre-fixe", SUR_LA_TETE],
  ["barre-recherche", SUR_LA_TETE],
  ["capture-inclinee", EN_CARTE],
  [MODELE_SCENE, EN_CARTE],
]);

const ficheActive = (id: string): Readonly<FicheDeLigne> | undefined => {
  const f = ficheV4(id);
  return f && "gabarit" in f ? f : FICHES_LOT7.get(id);
};

type Reglage = { elements: readonly ElementV4Plan[]; occupes: readonly Intervalle[]; niveau: DosageMotion; dureeSec: number; mouvementUni?: boolean };

/**
 * Les plaquettes qui peuvent se poser, avant budget : sans vidéo (elles lancent une recherche en ligne), à 1 s au moins
 * de tout passage occupé (cartes du monteur, effets). `mouvementUni` (marque) : chacune passe d'abord par
 * `adapterPlaquette` (D-07) ; absent, les éléments rendus sont ceux reçus.
 */
export function plaquettesCandidates(e: Omit<Reglage, "niveau">): ElementV4Plan[] {
  const aVideo = idsPlaquettesAVideoOuvertes({ telephoneVideo: true });
  return e.elements
    .filter((el) => !aVideo.includes(el.id))
    .flatMap((el) => {
      if (!e.mouvementUni) return [el];
      const adaptee = adapterPlaquette(el, e.dureeSec, true);
      return "element" in adaptee ? [adaptee.element] : [];
    })
    .filter((el) => e.occupes.every((o) => el.fin <= o.debutSec - ECART_OCCUPE_SEC || el.debut >= o.finSec + ECART_OCCUPE_SEC));
}

/** Les candidates dans le budget du niveau. */
export function plaquettesPermises(e: Reglage): ElementV4Plan[] {
  const candidats = plaquettesCandidates(e).map((el) => ({ id: el.id, debutSec: el.debut, finSec: el.fin, pleinEcran: ficheActive(el.id)?.couvreVisage === true, element: el }));
  return choisirDansBudget(candidats, e.niveau, e.dureeSec).gardes.map((c) => c.element);
}

/** Hors 9:16 (A-10b) : la descente et la ligne de carte du format, sous la zone du texte, jamais sur les yeux. */
function centreDuFormat(fiche: Readonly<FicheDeLigne>, lignePct: number, d: number, ratio: RatioFacecam): number | null {
  if (fiche.sousTitres === null) return null;
  const g = geometrieAnimation(ratio);
  const D = g.descente(d);
  const voulu = fiche.sousTitres === "base" ? lignePct / 100 + D : fiche.sousTitres === "carte" ? g.ligneCarte : fiche.sousTitres;
  const borne = Math.min(voulu, (100 - zoneTexte(ratio).bas) / 100 - DEMI_HAUTEUR_SOUS_TITRES_V4);
  return sousTitresSurLesYeuxV4(borne, D) ? ySousTitresV4({ sousTitres: 0 }, D) : borne;
}

/** Centre (fraction de H) pour la fiche, à la descente `d`, sans passer sous la zone du texte ; `null` : masqués. */
function centreSous(fiche: Readonly<FicheDeLigne>, lignePct: number, d: number): number | null {
  const y = ySousTitresV4({ sousTitres: fiche.sousTitres === "base" ? lignePct / 100 + d : fiche.sousTitres }, d);
  if (y === null) return null;
  const limite = (100 - zoneTexte("9:16").bas) / 100 - DEMI_HAUTEUR_SOUS_TITRES_V4;
  const borne = Math.min(y, limite);
  // Le bornage ne doit pas les poser sur les yeux : la règle du catalogue les remonte alors juste au-dessus.
  return sousTitresSurLesYeuxV4(borne, d) ? ySousTitresV4({ sousTitres: 0 }, d) : borne;
}

/**
 * La ligne des sous-titres pendant les plaquettes, même calcul que le rendu (`positionSousTitresV4`), en % de l'image.
 * Entre deux plaquettes la personne reste descendue : la ligne de l'intervalle est donnée aussi. Hors de ces passages,
 * la ligne habituelle vaut.
 */
export function lignesSousPlaquettes(elements: readonly ElementV4Plan[], lignePct: number, ratio: RatioFacecam = "9:16"): { lignes: { debutSec: number; finSec: number; centrePct: number }[]; masques: Intervalle[] } {
  const lignes: { debutSec: number; finSec: number; centrePct: number }[] = [];
  const masques: Intervalle[] = [];
  const connues = elements
    .flatMap((e) => {
      const fiche = ficheActive(e.id);
      return fiche ? [{ e, fiche }] : [];
    })
    .sort((a, b) => a.e.debut - b.e.debut);
  const poser = (debutSec: number, finSec: number, y: number) => lignes.push({ debutSec, finSec, centrePct: Math.floor(y * 1000 + 1e-6) / 10 });
  connues.forEach(({ e, fiche }, i) => {
    const centre = (f: Readonly<FicheDeLigne>) => (ratio === "9:16" ? centreSous(f, lignePct, f.descente) : centreDuFormat(f, lignePct, f.descente, ratio));
    const y = centre(fiche);
    if (y === null) masques.push({ debutSec: e.debut, finSec: e.fin });
    else poser(e.debut, e.fin, y);
    const suivante = connues[i + 1]?.e;
    if (suivante && suivante.debut > e.fin && fiche.descente > 0) {
      // Sans plaquette, le rendu reprend la ligne habituelle, descendue d'autant.
      poser(e.fin, suivante.debut, centre({ ...fiche, sousTitres: "base" })!);
    }
  });
  return { lignes, masques };
}

/** Les mots du montage, chacun avec son début dans la prise. Le milieu du mot désigne son passage : sûr au raccord. */
export function motsAvecPrise(mots: readonly MotHorodate[], gardes: readonly Intervalle[]): MotMonte[] {
  if (!gardes.length) return [...mots];
  return mots.map((m) => {
    const demi = Math.max(0, m.finSec - m.debutSec) / 2;
    return { ...m, priseSec: Math.round((versPrise(m.debutSec + demi, [...gardes]) - demi) * 1000) / 1000 };
  });
}
