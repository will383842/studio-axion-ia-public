/**
 * FICHE 26 (plan des effets V4) : exemples des planches Remotion 9:16 et 16:9.
 *
 * Une fonction (ou une constante quand le format ne change rien) par composant de la planche. Les objets sont
 * volontairement simples et déterministes : aucun réseau, aucune horloge, aucun hasard. Les textes sont génériques ;
 * seuls les logos de `LOGOS_MARQUES` sont nommés, et toujours avec `apercu: true`. Aucune vidéo n'est fournie : les
 * effets qui en attendent une dessinent leur carte neutre.
 *
 * Les géométries propres à un format viennent de `LARGEURS_V4` / `HAUTEURS_V4`. Les durées internes des effets qui
 * les exposent sont courtes en 9:16 (≤ 2 s) et longues en 16:9, comme le demande la règle commune des effets V4.
 */
import { PALETTE } from "../../../../src/briques/charte/axion-2026";
import type { OptionsIntonation } from "../../../../src/briques/motion/texte-effets/effets";
import type { ZoneSureEscalier } from "../../../../src/briques/motion/texte-effets/pastille-montante";
import type { ProprietesCaptureSurFlou } from "../ecrans-couverture/CaptureSurFlou";
import type { ProprietesCadreVerticalSombre } from "../ecrans-couverture/CadreVerticalSombre";
import type { ProprietesDefileEtiquettes } from "../ecrans-couverture/DefileEtiquettes";
import type { ProprietesEventailCartes } from "../ecrans-couverture/EventailCartes";
import type { ProprietesPleinEcranIcone } from "../ecrans-couverture/PleinEcranIcone";
import type { ProprietesTelephoneTroisD } from "../ecrans-couverture/TelephoneTroisD";
import type { ProprietesFinLogoNoir } from "../fin/FinLogoNoir";
import type { ProprietesCartesLogo } from "../logos/CartesLogo";
import type { ProprietesRevelationLogo } from "../logos/RevelationLogo";

/** Les deux formats des planches. */
export type FormatV4 = "9x16" | "16x9";

/** Ordre de lecture des planches. */
export const FORMATS_V4: readonly FormatV4[] = Object.freeze(["9x16", "16x9"] as const);

/** Largeur des deux toiles (1080 en 9:16, 1920 en 16:9). */
export const LARGEURS_V4: Readonly<Record<FormatV4, number>> = Object.freeze({ "9x16": 1080, "16x9": 1920 });

/** Hauteur des deux toiles (1920 en 9:16, 1080 en 16:9). */
export const HAUTEURS_V4: Readonly<Record<FormatV4, number>> = Object.freeze({ "9x16": 1920, "16x9": 1080 });

/** Largeur approchée d'un texte Manrope : suffit à poser une capsule de planche, sans mesure ni horloge. */
function largeurTexte(texte: string, taillePx: number): number {
  return Math.max(1, Math.round([...texte].length * taillePx * 0.58));
}

/* ---------------------------------------------------------------------------------------------------------- */
/* FlouMouvement                                                                                              */
/* ---------------------------------------------------------------------------------------------------------- */

export type ExempleFlouMouvement = {
  /** Amplitude horizontale du déplacement, en px. */
  amplitudePx: number;
  /** Nombre d'oscillations sur la durée de la composition. */
  periodes: number;
  /** Rotation maximale, en degrés. */
  angleMaxDeg: number;
  /** Nombre d'échos, image courante comprise (1 à 5). */
  echos: number;
  /** Décalage maximal d'un écho, en px (0 à 12). */
  flouMaxPx: number;
};

export function exempleFlouMouvement(format: FormatV4): ExempleFlouMouvement {
  const portrait = format === "9x16";
  return {
    amplitudePx: portrait ? 120 : 220,
    periodes: 1.5,
    angleMaxDeg: 10,
    echos: 4,
    flouMaxPx: 12,
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* PastilleMontante                                                                                           */
/* ---------------------------------------------------------------------------------------------------------- */

export type ExemplePastilleMontante = {
  texte: string;
  xPx: number;
  yPx: number;
  largeurPx: number;
  hauteurPx: number;
  taillePx: number;
  debutImage: number;
  dureeImages: number;
  actif: boolean;
};

export function exemplePastilleMontante(format: FormatV4): ExemplePastilleMontante {
  const portrait = format === "9x16";
  const largeur = LARGEURS_V4[format];
  const hauteur = HAUTEURS_V4[format];
  const texte = "le temps";
  const taillePx = portrait ? 62 : 72;
  const largeurPx = largeurTexte(texte, taillePx);
  return {
    texte,
    xPx: Math.round((largeur - largeurPx) / 2),
    yPx: Math.round(hauteur * 0.44),
    largeurPx,
    hauteurPx: taillePx,
    taillePx,
    debutImage: 8,
    // Court en 9:16 (40 images, soit 1,6 s), long en 16:9 (88 images, soit 3,52 s).
    dureeImages: portrait ? 40 : 88,
    actif: false,
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* PilePastilles                                                                                              */
/* ---------------------------------------------------------------------------------------------------------- */

export type ExemplePilePastilles = {
  lignes: string[];
  debutsMotsImages: number[];
  zone: ZoneSureEscalier;
  taillePx: number;
  finImage: number;
};

export function exemplePilePastilles(format: FormatV4): ExemplePilePastilles {
  const portrait = format === "9x16";
  return {
    lignes: ["le temps", "perdu", "se voit"],
    debutsMotsImages: portrait ? [8, 16, 24] : [8, 20, 32],
    zone: portrait
      ? { xPx: 54, yPx: 900, largeurPx: 972, hauteurPx: 800 }
      : { xPx: 96, yPx: 520, largeurPx: 1728, hauteurPx: 500 },
    taillePx: portrait ? 54 : 48,
    // Court en 9:16 (fin à 1,92 s), long en 16:9 (fin à 3,68 s).
    finImage: portrait ? 48 : 92,
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* MotEmphase (mise en emphase d'un mot : intonation 300 → 800 de `texte-effets/effets.ts`)                    */
/* ---------------------------------------------------------------------------------------------------------- */

export type ExempleMotEmphase = {
  texte: string;
  taillePx: number;
  couleur: string;
  options: OptionsIntonation;
};

export function exempleMotEmphase(format: FormatV4): ExempleMotEmphase {
  return {
    texte: "maintenant",
    taillePx: format === "9x16" ? 110 : 132,
    couleur: PALETTE.ivoire,
    options: { basculeS: 0.6 },
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* PleinEcranIcone                                                                                            */
/* ---------------------------------------------------------------------------------------------------------- */

export type ExemplePleinEcranIcone = Omit<ProprietesPleinEcranIcone, "image" | "ips" | "largeur" | "hauteur">;

export function exemplePleinEcranIcone(format: FormatV4): ExemplePleinEcranIcone {
  const portrait = format === "9x16";
  return {
    mots: ["le", "temps", "perdu"],
    debutsMotsImages: portrait ? [8, 16, 24] : [8, 18, 28],
    finImage: portrait ? 48 : 92,
    fond: "noir",
    roleIcone: "etoile",
    animationIcone: "trace",
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* EventailCartes                                                                                             */
/* ---------------------------------------------------------------------------------------------------------- */

export function exempleEventailCartes(format: FormatV4): ProprietesEventailCartes {
  return {
    // Aucune adresse : les cartes restent neutres (aucune vidéo n'est lue).
    sources: format === "9x16" ? [{}, {}, {}] : [{}, {}, {}, {}],
    debut: 0.2,
    fond: "noir",
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* TelephoneTroisD                                                                                            */
/* ---------------------------------------------------------------------------------------------------------- */

export function exempleTelephoneTroisD(format: FormatV4): ProprietesTelephoneTroisD {
  return {
    // Aucune adresse : les écrans restent vides, le cadre du téléphone est seul dessiné.
    mode: format === "9x16" ? "incline" : "bascule",
    n: 1,
    debut: 0.2,
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* CadreVerticalSombre                                                                                        */
/* ---------------------------------------------------------------------------------------------------------- */

/** Aucune vidéo : la carte vide du cadre suffit à lire l'effet. */
export const EXEMPLE_CADRE_VERTICAL_SOMBRE: ProprietesCadreVerticalSombre = { debutImage: 0 };

/* ---------------------------------------------------------------------------------------------------------- */
/* RevelationLogo                                                                                             */
/* ---------------------------------------------------------------------------------------------------------- */

export type ExempleRevelationLogo = Omit<ProprietesRevelationLogo, "image" | "ips" | "largeur" | "hauteur">;

export function exempleRevelationLogo(format: FormatV4): ExempleRevelationLogo {
  return {
    // Logo réel autorisé sur une planche d'aperçu (`apercu: true`), comme le demande la fiche.
    id: "anthropic",
    apercu: true,
    teinte: format === "9x16" ? "noir" : "marque",
    fond: PALETTE.noir,
    debutImage: 0,
    opacite: 1,
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* CartesLogo                                                                                                 */
/* ---------------------------------------------------------------------------------------------------------- */

export function exempleCartesLogo(format: FormatV4): ProprietesCartesLogo {
  return {
    // Logos réels autorisés sur une planche d'aperçu (`apercu: true`).
    logos: ["anthropic", "claude", "github"],
    debut: 0.2,
    // Les deux modes de la fiche sont montrés : la rotation en 9:16, le carrousel en 16:9.
    mode: format === "9x16" ? "tournante" : "carrousel",
    apercu: true,
    teinte: "ivoire",
    fond: "noir",
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* CaptureSurFlou                                                                                             */
/* ---------------------------------------------------------------------------------------------------------- */

/** Fiche d'avis neutre : aucune capture, aucune vidéo, aucun texte de marque. */
export const EXEMPLE_CAPTURE_SUR_FLOU: ProprietesCaptureSurFlou = {
  avis: {
    auteur: "Exemple",
    note: 5,
    texte: "Une phrase d'exemple sur le temps gagné.",
    date: "2026",
    exemple: true,
  },
  fond: "noir",
  debutImage: 0,
};

/* ---------------------------------------------------------------------------------------------------------- */
/* DefileEtiquettes                                                                                           */
/* ---------------------------------------------------------------------------------------------------------- */

export function exempleDefileEtiquettes(format: FormatV4): ProprietesDefileEtiquettes {
  return {
    cartes: format === "9x16" ? 4 : 6,
    etiquettes: ["le temps", "l'argent", "la vie", "le choix", "l'erreur", "le repos"],
    graine: 7,
    fond: "noir",
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* FinLogoNoir                                                                                                */
/* ---------------------------------------------------------------------------------------------------------- */

export function exempleFinLogoNoir(format: FormatV4): ProprietesFinLogoNoir {
  const portrait = format === "9x16";
  return {
    largeur: LARGEURS_V4[format],
    hauteur: HAUTEURS_V4[format],
    // Court en 9:16 (2 s, la fin noire occupe la fin de la composition), long en 16:9 (4 s).
    dureeMs: portrait ? 2000 : 4000,
    fps: 25,
  };
}
