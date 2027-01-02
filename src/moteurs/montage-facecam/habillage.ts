/**
 * HABILLAGE DU FACE CAMÉRA (lot C) : de la piste montée du lot B (10 bits, PRÉ-CADRÉE, son PCM) aux paramètres de la
 * composition finale (brique commune « composition », opération `composition` existante) et aux cartes de motion
 * design à rendre d'abord (opération `composition` sans mode). PUR : la chaîne (lot B) et le monteur (lot D)
 * fournissent la piste, les mots montés, le visage et les cartes posées ; ce fichier dit quoi rendre et comment.
 *
 *   - sous-titres : groupes de 1 à 4 mots coupés par le sens, calés sur une coupe à moins de 0,2 s, ligne à 55-72 %
 *     (juste sous la bouche) ; pendant un écran partagé, dans la moitié basse sous la bouche (finitions du 10/10 : à la
 *     jonction, elle masquait la dernière ligne de la carte) ; un groupe qui répète un titre affiché n'est pas dessiné ;
 *   - une liste qui ne tient pas dans la moitié haute (même resserrée) passe en plein écran ;
 *   - cartes : celles du monteur (modèle ou sur mesure contrôlée, sinon repli sur le modèle fixe) ET les cartes
 *     automatiques d'après les mots dits (`planifierCartesAuto`, 10/10 : une toutes les 12-20 s, moitié haute), gestes
 *     de Will appliqués (retirée, déplacée, texte changé depuis la fiche ; retirée depuis le chat, vérif V1) ; une carte
 *     automatique s'efface devant celle du monteur (avant : une seule carte demandée au chat effaçait toutes les cartes
 *     automatiques — constat en production du 10/10) ;
 *   - écran partagé : la personne en bas, yeux à 37,5 % de la demi-hauteur (cadrage par calque) ;
 *   - B-roll : LUT du Look Will (même cible) ; encodage : une seule compression 8 bits (`source10bits`).
 */
import { PALETTE } from "@/briques/charte/axion-2026";
import type { EntreeComposition, RecetteComposition } from "@/briques/composition";
import type { OutilsMontage } from "@/briques/composition/montage";
import type { ParametresExport } from "@/briques/composition/scene";
import { APERCU, exportApercu } from "./qualite-rendu";
import { visagePx, type PlanFormat, type RatioFacecam } from "@/briques/formats-facecam";
import { lignesParPlan, partageVertical } from "@/briques/formats-facecam/placer-sous-titres";
import type { PlacementSousTitres } from "./placement-sous-titres";
import { TAILLE_SOUS_TITRES_REFERENCE_PX } from "@/briques/composition";
import { dispositionQuiTient, type MemoireCartesAuto, ligneSousTitresEcranPartage, positionSousTitresFacecam, SOUS_TITRES_FACECAM, sourceYMoitieBasse, textesAffichesDesCartes, type PhraseHorodatee } from "@/briques/habillage-facecam";
import { calerCarteTous, miseEnPage, preparerCarteTous, paletteDe, type CarteMotionTous, type CodeSurMesure, type MiseEnPageCarte, type ParametresRenduCarte, type StyleMotion } from "@/briques/motion";
import { grouperSousTitresFacecam, marqueDansLeTexte, type SousTitresMaison } from "@/briques/habillage-facecam/sous-titres";
import { preparerExpliquer, type CarteExpliquer } from "@/briques/motion/expliquer";
import { reseauxDeCommande } from "@/briques/declinaison";
import { MODELE_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import { recalerSurCoupes } from "@/briques/sous-titres/groupement";
import { trouverFormat } from "@/formats";
import { marquerMotsImportants, type SourceMotsImportants } from "@/briques/sous-titres/mots-importants";
import { cartesAutoDeLaVideo, texteCarteMotion, type AjustementCarteAutoMonte, type CarteAutoVue } from "./cartes-video";
import { geometrieCote, geometrieVignette, type CoteWill, type ModeMiseEnPage } from "@/briques/habillage-facecam/mise-en-page";
import type { CarteAutoFacecam } from "@/domaine/facecam";
import { retoucheDeLaCommande } from "@/domaine/retouche-visage";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { lireReglagesMonteur, type OrdresSousTitres } from "./monteur/appliquer";
import { coupesActives, finVersMontee, priseVersMontee } from "./monteur/temps";
import type { CommandeFabrication, MotHorodate, SegmentSousTitres } from "@/domaine/types";
import type { PlanProduit } from "@/moteurs/types";

/** Ce que le format face caméra dit à la brique « composition » (piste opaque, pré-cadrée, aucun décor ajouté). */
export const RECETTE_COMPOSITION_FACECAM: RecetteComposition = {
  id: "facecam",
  angles: { principal: "face" },
  decorRepli: { teinte: PALETTE.noir, directionLumiere: "face", flouPx: 0, clair: false },
  nomDecorRepli: "Sombre chaud",
  // Fin : coupe sèche qui boucle (6 à 8 images après le dernier mot, fondu audio de 50 ms fait au montage).
  reductionLarge: { "9:16": 1, "4:5": 1, "1:1": 1 },
  centreSousTitres: { "9:16": SOUS_TITRES_FACECAM.positionParDefautPct, "4:5": SOUS_TITRES_FACECAM.positionParDefautPct, "1:1": SOUS_TITRES_FACECAM.positionParDefautPct },
  tailleSousTitresPx: TAILLE_SOUS_TITRES_REFERENCE_PX,
  incrustations: { hautPct: 50, montantTaillePx: 96, objetLargeurPct: 33, dureeMinSec: 0.4 },
  // Le Look est déjà dans la piste (passe image du lot B) : grain très léger (tramage), aucune vignette ajoutée.
  realisme: { grainPct: 2, grainTaillePx: 1.5, vignettePct: 0 },
  lutIntensiteParDefaut: 100, // jamais lu pour la face caméra : la commande donne toujours l'intensité
  // D-15b : sans effet tant que la vidéo n'est pas marquée à relire.
  exportFinie: true,
};

/** A-13 : son du fichier livré visé quand le contrôle de fin est allumé. */
export const SON_LIVRE_FACECAM = { lufs: -14, toleranceLufs: 0.5, creteMaxDbtp: -1 } as const;

/** A-13 : la cible part avec la recette. Éteint : les MÊMES outils. */
export function outilsAvecSonLivre(outils: OutilsMontage, allume: boolean): OutilsMontage {
  return allume ? { ...outils, recette: { ...outils.recette, exportSonLivre: { ...SON_LIVRE_FACECAM } } } : outils;
}

/**
 * X-22c : outils d'un aperçu. Chaque composition (pas les cartes ni les effets) part avec l'export réduit et la mention,
 * sans le contrôle des couleurs. La demande est modifiée sur place : l'état de la chaîne garde ce qui est vraiment parti.
 */
export function outilsApercu(outils: OutilsMontage): OutilsMontage {
  return {
    ...outils,
    rendu: () => {
      const r = outils.rendu();
      return {
        etat: (id) => r.etat(id),
        soumettre: (demande) => {
          const p = demande.parametres as { mode?: string; export?: ParametresExport; texte?: object; controleCouleurs?: unknown };
          if (demande.operation === "composition" && (p.mode === "complet" || p.mode === "recalque") && p.export) {
            const { controleCouleurs: _c, ...reste } = p;
            void _c;
            demande.parametres = { ...reste, export: exportApercu(p.export), texte: { ...p.texte, mention: APERCU.mention } };
          }
          return r.soumettre(demande);
        },
      };
    },
  };
}

/** D-04 : écran partagé vertical d'après le visage, médiane des plans qui recouvrent la carte ; sans plan : rien. */
function partageDuPassage(plans: PlanFormat[], debutSec: number, finSec: number): { sourceY: number; centrePct: number } | undefined {
  const sur = plans.filter((p) => Math.min(p.finSec, finSec) - Math.max(p.debutSec, debutSec) > 1e-3).map(visagePx);
  if (!sur.length) return undefined;
  const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  return partageVertical({ yeuxX: med(sur.map((v) => v.yeuxX)), yeuxY: med(sur.map((v) => v.yeuxY)) }, { haut: Math.min(...sur.map((v) => v.y - 0.12 * v.hauteur)), bas: Math.max(...sur.map((v) => v.y + v.hauteur)) });
}

/**
 * D-04 : une hauteur par groupe de mots. Un groupe entièrement sous un écran partagé a déjà sa ligne : il ne pèse pas.
 * `echelle` vaut 0.85 quand toute la vidéo doit être réduite pour tenir, sinon 1.
 */
export function lignesDuFormat(ratio: RatioFacecam, plans: readonly PlanFormat[], segments: readonly { debutSec: number; finSec: number }[], partages: readonly { debutSec: number; finSec: number }[], position: "bas" | "milieu", taille = 1): { lignes: NonNullable<EntreeComposition["lignesSousTitres"]>; echelle: number } {
  const libres = segments.filter((s) => !partages.some((p) => p.debutSec <= s.debutSec + 1e-3 && p.finSec >= s.finSec - 1e-3));
  const lignes = lignesParPlan(ratio, plans, libres, position, taille);
  return { lignes: lignes.map(({ debutSec, finSec, centrePct }) => ({ debutSec, finSec, centrePct })), echelle: lignes[0]?.echelle ?? 1 };
}

/** La recette de la vidéo : sans grain quand la retouche est allumée au niveau « Aucun ». */
export function recetteFacecam(c: Pick<CommandeFabrication, "styles">): RecetteComposition {
  const recette = recetteRetouche(c);
  return sousTitresFigesMaison(c) ? { ...recette, modeleSousTitres: MODELE_FACE_CAMERA_2027 } : recette;
}

/** D-03 : seule la valeur figée dans la commande compte (le réglage n'est lu qu'à sa construction). */
const sousTitresFigesMaison = (c: Pick<CommandeFabrication, "styles">): boolean => c.styles?.styleVerrouille?.sousTitres.modeleId === MODELE_FACE_CAMERA_2027;

/**
 * D-03 : ce que l'habillage reçoit quand la commande porte les sous-titres maison ; sinon rien. D-08b : la marque des
 * cartes ivoire passe par le même chemin (la chaîne répand ce résultat dans l'entrée de l'habillage, tous formats).
 */
export function sousTitresMaisonDe(c: CommandeFabrication): Pick<EntreeHabillageFacecam, "sousTitresMaison" | "sousTitresOrdres" | "cartesIvoire"> {
  const marque = (c.entrees as { facecamCartesIvoire?: unknown } | undefined)?.facecamCartesIvoire === 1;
  const ordres = { ...ordresAuMontage(c), ...(marque ? { cartesIvoire: true as const } : {}) };
  if (!sousTitresFigesMaison(c)) return ordres;
  const motsParGroupe = c.styles.styleVerrouille!.sousTitres.motsParGroupe;
  return { ...ordres, sousTitresMaison: { reseaux: reseauxDeCommande(c, trouverFormat(c.formatId)?.reseauxConseilles ?? []), motsMax: Math.min(4, Math.max(1, motsParGroupe)) } };
}

/** D-23 : les ordres de sous-titres de la vidéo, les passages retirés ramenés au temps du montage. */
function ordresAuMontage(c: CommandeFabrication): Pick<EntreeHabillageFacecam, "sousTitresOrdres"> {
  const reglages = lireReglagesMonteur(c.entrees);
  if (!reglages.sousTitres) return {};
  const coupes = coupesActives(lireEntreesFacecam(c.entrees ?? {}), reglages.coupesDemandees);
  const retires = reglages.sousTitres.retires?.map((r) => ({ debutSec: priseVersMontee(r.debutSec, coupes), finSec: finVersMontee(r.debutSec, r.finSec, coupes) })).filter((r) => r.finSec > r.debutSec);
  return { sousTitresOrdres: { ...reglages.sousTitres, ...(retires ? { retires } : {}) } };
}

/** D-23 : la lettre demandée (1 = celle du format) ; seuls les sous-titres maison la suivent. */
export const tailleDemandee = (e: Pick<EntreeHabillageFacecam, "sousTitresMaison" | "sousTitresOrdres">): number | undefined =>
  e.sousTitresMaison && e.sousTitresOrdres?.taillePct ? e.sousTitresOrdres.taillePct / 100 : undefined;

/**
 * D-23 : un groupe qui touche un passage retiré est MARQUÉ : la composition ne le dessine pas, et le fichier de
 * sous-titres exporté le garde.
 */
export function marquerRetires<S extends { debutSec: number; finSec: number }>(segments: S[], retires: { debutSec: number; finSec: number }[] | undefined): (S & { masque?: true })[] {
  if (!retires?.length) return segments;
  return segments.map((s) => (retires.some((r) => s.debutSec < r.finSec - 1e-3 && s.finSec > r.debutSec + 1e-3) ? { ...s, masque: true as const } : s));
}

function recetteRetouche(c: Pick<CommandeFabrication, "styles">): RecetteComposition {
  const retouche = retoucheDeLaCommande(c);
  if (!retouche || Object.values(retouche).some(Boolean)) return RECETTE_COMPOSITION_FACECAM;
  return { ...RECETTE_COMPOSITION_FACECAM, realisme: { ...RECETTE_COMPOSITION_FACECAM.realisme, grainPct: 0 } };
}

/** Une carte posée par le monteur (lot D) ou choisie d'office. */
export interface CartePosee {
  id: string;
  debutSec: number;
  finSec: number;
  disposition: "plein-ecran" | "moitie-haute";
  /** L'un des 13 modèles de la brique motion (mission L). */
  carte?: CarteMotionTous;
  code?: CodeSurMesure;
  /** Modèle fixe de repli d'une carte sur mesure refusée par les garde-fous. */
  repli?: CarteMotionTous;
  /** Lot C2 : style de la carte (absent = Sobre, le style validé). */
  style?: StyleMotion;
  /** Lot G : Will sur un côté (la carte de l'autre) ou en vignette (la carte plein écran derrière). */
  miseEnPage?: { mode: ModeMiseEnPage; cote: CoteWill };
  /** X-23 : carte « expliquer » ; elle remplace `carte` et `code`. */
  expliquer?: CarteExpliquer;
}

export interface EntreeHabillageFacecam {
  /** Clé R2 de la piste montée (10 bits, pré-cadrée 1080 × 1920, son PCM). */
  pisteMonteeCle: string;
  dureeSec: number;
  /** Mots de la vidéo montée (temps du montage). */
  mots: MotHorodate[];
  /** GV-MD-05a : mémoire des cartes figée sur la vidéo (absente : aucune). */
  memoireCartes?: MemoireCartesAuto;
  /** D-03 : sous-titres maison figés dans la commande (absent : le groupement d'avant). */
  sousTitresMaison?: Omit<SousTitresMaison, "echelle">;
  /** D-23 : ordres de sous-titres de la vidéo (`retires` : temps du montage). Absent : rien de changé. */
  sousTitresOrdres?: OrdresSousTitres;
  /** Raccords du montage (s) : les groupes de sous-titres s'y calent. */
  coupesSec?: number[];
  /** D-04 : plans du 9:16 avec le visage (absent : les positions d'avant). Les autres formats n'en lisent que `position`. */
  placement?: PlacementSousTitres;
  /** Visage médian dans la piste montée (% de la hauteur) : yeux et bouche. */
  visage?: { yeuxPct: number; bouchePct: number };
  /** Cartes posées par le monteur (les cartes automatiques s'y ajoutent, sans les chevaucher). */
  cartes?: CartePosee[];
  /** Vérif V1 : cartes automatiques retirées depuis le chat (identifiants `auto-…`, stables : tirés du contenu). */
  cartesAutoRetirees?: string[];
  /** Emphase du script, quand la commande en porte une (générateur central) ; sinon repli sur les mots forts de la transcription. */
  emphase?: string[];
  /** 10/10 : gestes de Will sur les cartes automatiques depuis la fiche, en temps du montage (résolus par la chaîne). */
  cartesAuto?: AjustementCarteAutoMonte[];
  /** V6 : passages déjà pris (effets spéciaux posés en plein écran) : aucune carte automatique dessus. */
  occupes?: { debutSec: number; finSec: number }[];
  /** Plafond atteint ou monteur indisponible : modèles fixes seulement (aucune carte sur mesure). */
  versionSimple?: boolean;
  /** LUT du Look Will (pour les B-roll). */
  lookLutCle?: string;
  /** Intensité (0 à 1) de la LUT du Look sur les plans d'illustration : celle de la commande, comme sur la prise. */
  lookLutIntensite?: number;
  /** X-17 : la fin de marque suit la vidéo (posée APRÈS cet habillage, formats compris). */
  fin?: boolean;
  /** Préfixe des clés R2 des cartes rendues (ex. `studio/prod/videos/<id>/<version>/cartes`). */
  prefixeCartes: string;
  /** D-08b : cartes ivoire figées sur la vidéo (absent : les cartes noires). */
  cartesIvoire?: true;
}

/** D-08b : la palette s'ajoute à la mise en page d'une carte sur mesure ou d'un modèle couvert ; sinon telle quelle. */
export function peindreCarte(mp: MiseEnPageCarte, modele: string | undefined, allume: boolean | undefined, surMesure = false): MiseEnPageCarte {
  const palette = surMesure && allume ? "claire" : paletteDe(modele, !!allume);
  return palette ? { ...mp, palette } : mp;
}

export interface RenduCarte {
  id: string;
  /** Clé R2 où l'opération `composition` (sans mode) dépose le MP4 de la carte. */
  cle: string;
  parametres: ParametresRenduCarte;
  /** La carte sur mesure a été refusée : le modèle fixe la remplace (« Effet non réussi » n'est pas montré). */
  repli: boolean;
  erreurs: string[];
}

export interface HabillageFacecam {
  /** GV-ST-10 : d'où viennent les mots colorés des sous-titres (script désigné, ou mots forts de la transcription). */
  sourceMotsImportants: SourceMotsImportants;
  /** Cartes à rendre AVANT la composition finale (une demande `composition` sans mode chacune). */
  cartes: RenduCarte[];
  /** Vérif V1 : cartes automatiques posées (rangées dans la version : le monteur du chat les voit et peut les retirer). */
  cartesAuto: CarteAutoFacecam[];
  /** Ce qui s'ajoute à l'entrée de la composition (le reste : `parametresComposition` de la brique). */
  entree: EntreeComposition;
  segments: SegmentSousTitres[];
  /** 10/10 : les cartes automatiques de la vidéo et leur sort (posée, retirée par Will, masquée par une carte). */
  cartesAutoVues: CarteAutoVue[];
}

/**
 * Cartes à poser : celles du monteur, puis les cartes automatiques (gestes de Will appliqués) qui ne les chevauchent
 * pas, par ordre d'apparition. Mêmes cartes, mêmes instants dans tous les formats.
 */
export function cartesAPoser(e: Pick<EntreeHabillageFacecam, "mots" | "dureeSec" | "cartes" | "cartesAuto" | "cartesAutoRetirees" | "memoireCartes">): { posees: CartePosee[]; cartesAuto: CarteAutoVue[] } {
  const r = cartesPosees(e);
  return { posees: r.posees, cartesAuto: r.vues };
}

/** Phrases horodatées depuis les mots (ponctuation forte, ou blanc de plus de 0,6 s). */
export function phrasesDesMots(mots: MotHorodate[]): PhraseHorodatee[] {
  const phrases: PhraseHorodatee[] = [];
  let courante: MotHorodate[] = [];
  mots.forEach((m, i) => {
    courante.push(m);
    const suivant = mots[i + 1];
    if (!suivant || /[.!?…]$/.test(m.mot) || suivant.debutSec - m.finSec > 0.6) {
      phrases.push({ texte: courante.map((x) => x.mot).join(" "), debutSec: courante[0].debutSec, finSec: courante[courante.length - 1].finSec });
      courante = [];
    }
  });
  return phrases;
}

/** Plan de la composition : la piste montée, un seul plan plein cadre (les tailles de plan sont déjà dans la piste). */
export function planUnique(dureeSec: number): PlanProduit[] {
  return [{ ordre: 1, debutSec: 0, finSec: dureeSec, texte: "", segmentId: "facecam", sourceImage: "double", motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.4 }, zoom: 1, valeur: "large" }, transition: "coupe", angle: "face" } as PlanProduit];
}

/** Vérif V1 : textes et identifiant stable d'une carte automatique (définis avec les cartes de la vidéo). */
export { idCarteAuto, texteCarteMotion } from "./cartes-video";

const motNu = (m: string) => m.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Vérif V1 : mots corrigés depuis le fil (« écris Certifexemple et pas Calliopi ») appliqués aux mots montés, partout où
 * l'ancien est dit (suite de mots comprise). La ponctuation du dernier mot est gardée ; les temps ne bougent pas.
 * Rend aussi le nombre de remplacements.
 */
export function corrigerMots(mots: MotHorodate[], corrections: { ancien: string; nouveau: string }[] = []): { mots: MotHorodate[]; remplaces: number } {
  let sortie = [...mots];
  let remplaces = 0;
  for (const { ancien, nouveau } of corrections) {
    const cherche = ancien.split(/\s+/).map(motNu).filter(Boolean);
    if (!cherche.length || !nouveau.trim()) continue;
    const suite: MotHorodate[] = [];
    for (let i = 0; i < sortie.length; ) {
      if (i + cherche.length <= sortie.length && cherche.every((c, k) => motNu(sortie[i + k].mot) === c)) {
        const dernier = sortie[i + cherche.length - 1];
        const fin = dernier.mot.match(/[.,;:!?…]+$/)?.[0] ?? "";
        suite.push({ ...sortie[i], mot: `${nouveau.trim()}${fin}`, finSec: dernier.finSec });
        remplaces++;
        i += cherche.length;
      } else suite.push(sortie[i++]);
    }
    sortie = suite;
  }
  return { mots: sortie, remplaces };
}

/**
 * Cartes posées : celles du monteur, puis les cartes automatiques qui ne les croisent pas, gestes de Will appliqués
 * (retirées depuis le chat — vérif V1 — ou depuis la fiche ; déplacées ; texte changé) et hors des passages occupés
 * (effets spéciaux, V6 P0 n° 9), par ordre d'apparition. Rend
 * aussi les cartes automatiques posées (`auto`, livrées au monteur du chat) et la vue de chacune (`vues`, fiche
 * « Cartes et effets »). Mêmes cartes, mêmes instants dans tous les formats (`declinaisons.ts`).
 */
export function cartesPosees(e: Pick<EntreeHabillageFacecam, "cartes" | "cartesAutoRetirees" | "cartesAuto" | "occupes" | "mots" | "dureeSec" | "memoireCartes">): { posees: CartePosee[]; auto: CarteAutoFacecam[]; vues: CarteAutoVue[] } {
  const monteur = e.cartes ?? [];
  // V6 P0 n° 9 : ni sur une carte du monteur, ni sur un passage occupé (effet spécial en plein écran).
  const r = cartesAutoDeLaVideo(e.mots, e.dureeSec, e.cartesAuto ?? [], [...monteur, ...(e.occupes ?? [])], e.cartesAutoRetirees ?? [], e.memoireCartes ?? {});
  const posees: CartePosee[] = [...monteur, ...r.posees].sort((a, b) => a.debutSec - b.debutSec);
  const auto: CarteAutoFacecam[] = r.vues.filter((v) => v.etat === "posee").map((v) => ({ id: v.idStable, debutSec: v.debutSec, finSec: v.finSec, modele: v.modele, texte: texteCarteMotion(v.carte) }));
  return { posees, auto, vues: r.vues };
}

/** Écart minimal entre une carte du monteur (ou un effet) et une carte automatique posée à côté (s). */
export { ECART_CARTES_OCCUPEES_SEC as ECART_CARTES_AUTO_SEC } from "./cartes-video";

/**
 * V6 P0 n° 9 : cartes du monteur PUIS cartes automatiques dans les trous (avant : une seule carte du monteur effaçait
 * toutes les automatiques). Une automatique qui toucherait une carte du monteur ou un passage occupé (effet spécial)
 * à moins de `ECART_CARTES_AUTO_SEC` est écartée ; celles du monteur ne bougent jamais. (Même règle que `cartesPosees`.)
 */
export function cartesAvecAutomatiques(monteur: CartePosee[] | undefined, mots: MotHorodate[], dureeSec: number, occupes: { debutSec: number; finSec: number }[] = []): CartePosee[] {
  return cartesPosees({ cartes: monteur, mots, dureeSec, occupes }).posees;
}

/** GV-ST-10 : mots mis en valeur dans le script (`emphase` des segments) ; à défaut, ceux des plans ; sans doublon. */
export function emphaseDuScript(c: Pick<CommandeFabrication, "script" | "plans">): string[] {
  const dedoublonner = (l: string[]) => [...new Set(l.map((m) => m.trim()).filter(Boolean))];
  const duScript = dedoublonner((c.script?.blocs ?? []).flatMap((b) => b.segments.flatMap((s) => s.emphase ?? [])));
  return duScript.length ? duScript : dedoublonner((c.plans ?? []).flatMap((p) => p.motsEnValeur ?? []));
}

/** D-03 : sous-titres maison allumés, l'emphase suit la règle de marque des mots affichés ; sinon telle quelle. */
export function emphaseAffichee(e: Pick<EntreeHabillageFacecam, "emphase" | "sousTitresMaison">): string[] | undefined {
  return e.sousTitresMaison ? e.emphase?.map(marqueDansLeTexte) : e.emphase;
}

/**
 * GV-ST-10 : marque les mots importants avec l'emphase du script ; si elle n'en marque AUCUN (mots jamais dits),
 * repli sur les mots forts de la transcription. La source rendue dit ce qui a vraiment servi.
 */
export function marquerMotsDuScript<S extends { mots: { mot: string; enValeur?: boolean }[] }>(segments: readonly S[], emphase?: readonly string[]): { segments: S[]; source: SourceMotsImportants } {
  const r = marquerMotsImportants(segments, { emphaseScript: emphase });
  const marques = (l: readonly S[]) => l.reduce((n, s) => n + s.mots.filter((m) => m.enValeur).length, 0);
  if (r.source === "script" && marques(r.segments) <= marques(segments)) return marquerMotsImportants(segments, {});
  return r;
}


/** Tout l'habillage d'une vidéo face caméra en 9:16. */
export function habillageFacecam(e: EntreeHabillageFacecam): HabillageFacecam {
  const ratio = "9:16" as const;
  const hauteur = 1920;
  const demi = 960;
  // 1. Cartes : celles du monteur et les cartes automatiques d'après les mots dits (calées au mot dit, moitié haute)
  //    là où le monteur n'a rien posé ; une liste qui ne tient pas dans la moitié haute passe en plein écran.
  const { posees: brutes, auto: cartesAuto, vues: cartesAutoVues } = cartesPosees(e);
  const posees: CartePosee[] = brutes.map((c) => (c.miseEnPage ? c : { ...c, disposition: dispositionQuiTient(c.carte, c.disposition, ratio) }));
  const cartes: RenduCarte[] = [];
  const ecransPartages: NonNullable<EntreeComposition["ecransPartages"]> = [];
  const cartesPleinEcran: NonNullable<EntreeComposition["cartesPleinEcran"]> = [];
  const misesEnPage: NonNullable<EntreeComposition["misesEnPage"]> = [];
  const affichees: Parameters<typeof textesAffichesDesCartes>[0] = [];
  const sourceY = sourceYMoitieBasse({ yeuxY: ((e.visage?.yeuxPct ?? 33) / 100) * hauteur }, hauteur, demi);
  // Pendant un écran partagé : ligne des sous-titres dans la moitié basse, sous la bouche (jamais sur la carte).
  const ligne = { centrePct: ligneSousTitresEcranPartage(e.visage, demi, hauteur) };
  for (const c of posees) {
    const duree = c.finSec - c.debutSec;
    // Lot G : côté → carte rendue à la largeur de sa colonne ; vignette → carte plein écran.
    const cote = c.miseEnPage?.mode === "cote" ? geometrieCote(1080, c.miseEnPage.cote, e.visage ? { yeuxPct: e.visage.yeuxPct / 100 } : {}) : undefined;
    const base = miseEnPage(ratio, c.miseEnPage ? "plein-ecran" : c.disposition, duree);
    const mp = { ...base, ...(cote ? { largeur: cote.largeurCarte } : {}), ...(c.style ? { style: c.style } : {}) };
    const carte = c.carte ? calerCarteTous(c.carte, e.mots, c.debutSec, mp.images / mp.fps) : undefined;
    const code = e.versionSimple ? undefined : c.code;
    const r = c.expliquer ? preparerExpliquer(c.expliquer, mp, { ligneSousTitresPct: positionSousTitresFacecam(e.visage?.bouchePct) }) : preparerCarteTous({ carte, code, repli: c.repli ? calerCarteTous(c.repli, e.mots, c.debutSec, mp.images / mp.fps) : undefined }, peindreCarte(mp, carte?.modele, e.cartesIvoire, !!code));
    if (!r.parametres) continue;
    const cle = `${e.prefixeCartes}/${c.id}.mp4`;
    const fin = +(c.debutSec + mp.images / mp.fps).toFixed(3);
    cartes.push({ id: c.id, cle, parametres: r.parametres, repli: r.repli, erreurs: r.erreurs });
    if (!c.miseEnPage) affichees.push({ debutSec: c.debutSec, finSec: Math.min(e.dureeSec, fin), disposition: c.disposition, carte });
    if (c.miseEnPage) {
      const geometrie = cote ? { cote } : { vignette: geometrieVignette(1080, hauteur, c.miseEnPage.cote, e.visage ? { yeuxPct: e.visage.yeuxPct / 100 } : {}) };
      misesEnPage.push({ debutSec: c.debutSec, finSec: Math.min(e.dureeSec, fin), carteCle: cle, mode: c.miseEnPage.mode, cote: c.miseEnPage.cote, geometrie });
    } else if (c.disposition === "moitie-haute") {
      const pose = e.placement ? partageDuPassage(e.placement.plans, c.debutSec, Math.min(e.dureeSec, fin)) : undefined;
      ecransPartages.push({ debutSec: c.debutSec, finSec: Math.min(e.dureeSec, fin), carteCle: cle, sourceY: pose?.sourceY ?? sourceY, ligne: pose ? { centrePct: pose.centrePct } : ligne });
    }
    else cartesPleinEcran.push({ debutSec: c.debutSec, finSec: Math.min(e.dureeSec, fin), carteCle: cle });
  }
  // 2. Sous-titres : 1 à 4 mots coupés par le sens, calés sur les raccords à moins de 0,2 s.
  const taille = tailleDemandee(e);
  const groupes = grouperSousTitresFacecam(e.mots, ratio, e.sousTitresMaison && (taille ? { ...e.sousTitresMaison, echelle: taille } : e.sousTitresMaison));
  // Mots importants : une règle unique avec repli (emphase du script, sinon mots forts de la transcription), dans le style choisi.
  const { segments: marques, source: sourceMotsImportants } = marquerMotsDuScript(e.coupesSec?.length ? recalerSurCoupes(groupes, e.coupesSec, { fenetreSec: SOUS_TITRES_FACECAM.fenetreCoupeSec }) : groupes, emphaseAffichee(e));
  const segments = marquerRetires(marques, e.sousTitresOrdres?.retires);
  // Un titre affiché (appel à l'action, carte plein écran) n'est pas répété en sous-titre pendant la carte.
  const textesAffiches = textesAffichesDesCartes(affichees);
  const pose = e.placement ? lignesDuFormat(ratio, e.placement.plans, segments, ecransPartages, e.placement.position, taille ?? 1) : undefined;
  const lettre = pose && pose.echelle !== 1 ? (taille ?? 1) * pose.echelle : taille;
  // 3. Entrée de la composition : piste pré-cadrée 10 bits, cartes, ligne des sous-titres, Look sur les B-roll.
  const entree: EntreeComposition = {
    ratio,
    plans: planUnique(e.dureeSec),
    segments,
    dureeSec: e.dureeSec,
    mots: e.mots,
    audioCle: e.pisteMonteeCle,
    pistesDouble: { face: e.pisteMonteeCle },
    pistesDepuisLook: true,
    sourcePreCadree: true,
    source10bits: true,
    positionSousTitresPct: positionSousTitresFacecam(e.visage?.bouchePct),
    ...(lettre ? { echelleSousTitres: lettre } : {}),
    ...(pose?.lignes.length ? { lignesSousTitres: pose.lignes } : {}),
    ...(e.sousTitresMaison && e.sousTitresOrdres?.accent === "aucun" ? { accentSousTitres: "aucun" as const } : {}),
    ...(ecransPartages.length ? { ecransPartages } : {}),
    ...(cartesPleinEcran.length ? { cartesPleinEcran } : {}),
    ...(misesEnPage.length ? { misesEnPage } : {}),
    ...(e.lookLutCle ? { lookBroll: { lutCle: e.lookLutCle, ...(e.lookLutIntensite !== undefined ? { intensite: e.lookLutIntensite } : {}) } } : {}),
    ...(textesAffiches.length ? { textesAffiches } : {}),
  };
  return { cartes, entree, segments, cartesAuto, cartesAutoVues, sourceMotsImportants };
}

/** Intensité de la LUT de la commande (0 à 100) : erreur lisible si elle manque (elle est toujours remplie à la fabrication). */
export function intensiteLutCommande(lut: { intensite?: number } | null | undefined): number {
  if (lut?.intensite === undefined) throw new Error("Intensité de la LUT absente de la commande face caméra.");
  return lut.intensite;
}
