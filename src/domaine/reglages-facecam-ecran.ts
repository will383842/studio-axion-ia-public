/**
 * RÉGLAGES SIMPLES DU FACE CAMÉRA (D-20a). PUR : lu par l'écran, l'action et le chat.
 * Un champ « pas-encore » est connu mais refusé. Aucun champ n'est ouvert sans l'interrupteur qui le sert.
 */
import { DOSAGES, type DosageMotion } from "@/briques/dosage-motion/types";
import { estRatioFacecam, formatsDemandes, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { NOMS_DENSITE, type DensitePlans } from "@/briques/realisation/mots-forts";
import { LUT_AUCUNE } from "@/donnees/luts-axion";
import { INTENSITE_DEPART, lutPourAmbiance, NOMS_AMBIANCE, type Ambiance } from "./ambiance-image";
import { STYLE_NEUTRE, type StyleVerrouille } from "./facecam-style";
import { NIVEAUX_ANIMATION } from "./facecam-style/animation";
import { figerSousTitres } from "./facecam-style/sous-titres";
import type { NiveauRetouche } from "./retouche-visage";
import type { CommandeFabrication, StylesResolus } from "./types";

export type CleReglage =
  | "niveauAnimation" | "retouche" | "placeSousTitres" | "formats"
  | "rythmeCoupes" | "profilSon" | "rythmePlans" | "look" | "cadence" | "lumiereStable" | "dents" | "montrerVisage" | "volumeBruitages";

export interface ReglagesEcran {
  niveauAnimation?: DosageMotion;
  retouche?: NiveauRetouche;
  placeSousTitres?: StyleVerrouille["sousTitres"]["position"];
  formats?: RatioFacecam[];
  rythmeCoupes?: StyleVerrouille["coupes"]["rythmeCoupes"];
  profilSon?: StyleVerrouille["son"]["profilSon"];
  rythmePlans?: "un-seul" | DensitePlans;
  look?: Ambiance;
  cadence?: 25 | 30 | "comme-le-film";
  lumiereStable?: boolean;
  dents?: StyleVerrouille["visage"]["dents"];
  montrerVisage?: boolean;
  volumeBruitages?: -6 | -3 | 0 | 3 | 6;
}

/** D-20d : le geste sur « mon style », EN PLUS des champs. Lu à part : jamais par `lireReglages`. */
export interface GesteStyle {
  garderPourMesVideos?: true;
  garderCeTeint?: true;
  reprendreStyle?: number;
  numeroLu: number;
}

type Visibilite = "toujours" | "plus" | "pas-encore";
const champ = (cle: CleReglage, chemin: string, libelle: string, fiche: string, visible: Visibilite) => Object.freeze({ cle, chemin, libelle, fiche, visible });

export const CHAMPS: readonly { cle: CleReglage; chemin: string; libelle: string; fiche: string; visible: Visibilite }[] = Object.freeze([
  champ("niveauAnimation", "animation.niveauParDefaut", "Animations", "D-20a", "toujours"),
  champ("retouche", "visage.retouche", "Visage", "D-20a", "toujours"),
  champ("placeSousTitres", "sousTitres.position", "Sous-titres", "D-20a", "toujours"),
  champ("formats", "sortie.formats", "Formats", "D-20a", "plus"),
  champ("rythmeCoupes", "coupes.rythmeCoupes", "Rythme des coupes", "D-20b", "plus"),
  champ("profilSon", "son.profilSon", "Son", "D-20b", "plus"),
  champ("rythmePlans", "plans.densite", "Rythme des plans", "D-20c", "plus"),
  champ("look", "couleurs.lutId", "Couleurs", "D-20c", "plus"),
  champ("cadence", "sortie.cadence", "Images par seconde", "D-20c", "plus"),
  champ("lumiereStable", "visage.stabiliserLumiere", "Lumière stable", "D-20d", "plus"),
  champ("dents", "visage.dents", "Dents", "D-20d", "plus"),
  champ("montrerVisage", "visage.demanderValidation", "Me montrer le visage avant / après", "D-20d", "plus"),
  champ("volumeBruitages", "bruitages.volume", "Volume des bruitages", "D-20d", "plus"),
]);

const NOMS_RETOUCHE: Record<NiveauRetouche, string> = { aucun: "aucun", naturel: "naturel", soigne: "soigné" };
const NOMS_PLACE = { bas: "sous la bouche", milieu: "au milieu" } as const;
const NOMS_RYTHME = { actuel: "comme d'habitude", serre: "plus serrées", naturel: "naturelles", pose: "posées" } as const;
const NOMS_SON = { actuel: "comme d'habitude", clair: "clair", naturel: "naturel", aucun: "ma voix telle quelle" } as const;

const NOMS_PLANS: Record<NonNullable<ReglagesEcran["rythmePlans"]>, string> = { "un-seul": "un seul plan", calme: NOMS_DENSITE.calme.toLowerCase(), normal: NOMS_DENSITE.normal.toLowerCase(), vif: NOMS_DENSITE.vif.toLowerCase() };
const NOMS_CADENCE = { 25: "25 images par seconde", 30: "30 images par seconde", "comme-le-film": "comme le film" } as const;

const NOMS_DENTS = { aucune: "aucune retouche", naturelle: "naturelles", claire: "claires" } as const;
const NOMS_VOLUME = { "-6": "très doux", "-3": "doux", "0": "normal", "3": "fort", "6": "très fort" } as const;
export const CRANS_VOLUME = [-6, -3, 0, 3, 6] as const;
const ouiNon = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

const parmi = <T extends string | number>(valeurs: readonly T[], v: unknown): T | undefined => (valeurs.includes(v as T) ? (v as T) : undefined);

const LECTEURS: { [C in keyof ReglagesEcran]-?: (v: unknown) => ReglagesEcran[C] | undefined } = {
  niveauAnimation: (v) => parmi(DOSAGES, v),
  retouche: (v) => parmi(Object.keys(NOMS_RETOUCHE) as NiveauRetouche[], v),
  placeSousTitres: (v) => parmi(["bas", "milieu"] as const, v),
  formats: (v) => (Array.isArray(v) && v.every(estRatioFacecam) ? formatsDemandes(v) : undefined),
  rythmeCoupes: (v) => parmi(Object.keys(NOMS_RYTHME) as (keyof typeof NOMS_RYTHME)[], v),
  profilSon: (v) => parmi(Object.keys(NOMS_SON) as (keyof typeof NOMS_SON)[], v),
  rythmePlans: (v) => parmi(Object.keys(NOMS_PLANS) as (keyof typeof NOMS_PLANS)[], v),
  look: (v) => parmi(Object.keys(NOMS_AMBIANCE) as Ambiance[], v),
  cadence: (v) => parmi([25, 30, "comme-le-film"] as const, v),
  lumiereStable: ouiNon,
  dents: (v) => parmi(Object.keys(NOMS_DENTS) as (keyof typeof NOMS_DENTS)[], v),
  montrerVisage: ouiNon,
  volumeBruitages: (v) => parmi(CRANS_VOLUME, v),
};

export const CLES_GESTE = ["garderPourMesVideos", "garderCeTeint", "reprendreStyle", "numeroLu"] as const;
const entier = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** Un seul geste à la fois, avec le numéro du style lu à l'écran. Sans geste : `null`, sans erreur. */
export function lireGesteStyle(brut: unknown): { geste: GesteStyle | null; erreur?: string } {
  const o = brut && typeof brut === "object" && !Array.isArray(brut) ? (brut as Record<string, unknown>) : {};
  const demandes = (["garderPourMesVideos", "garderCeTeint", "reprendreStyle"] as const).filter((k) => o[k] !== undefined);
  if (!demandes.length) return { geste: null };
  const [k] = demandes;
  const valide = k === "reprendreStyle" ? entier(o[k]) : o[k] === true;
  if (demandes.length > 1) return { geste: null, erreur: "Un seul geste à la fois sur le style." };
  if (!valide || !entier(o.numeroLu)) return { geste: null, erreur: "Geste sur le style non compris, rechargez." };
  return { geste: { [k]: o[k], numeroLu: o.numeroLu } as unknown as GesteStyle };
}

/**
 * La couleur d'UNE vidéo pour une ambiance (D-20c). `null` : étalonnage coupé pour cette vidéo, il le reste. La valeur
 * et le fichier de la couleur viennent du service.
 */
export function couleurDeLAmbiance(a: Ambiance, actuelle: StylesResolus["lut"]): StylesResolus["lut"] {
  if (actuelle === null) return null;
  const id = lutPourAmbiance(a);
  return {
    id,
    nom: id === LUT_AUCUNE ? "Sans LUT" : NOMS_AMBIANCE[a],
    intensite: INTENSITE_DEPART,
    cible: actuelle?.cible ?? ["personnage", "illustrations", "rushs", "decor", "accessoire"],
    origine: "video",
  };
}

/** Chaque champ est jugé seul. Une clé inconnue n'est pas un champ : le service la refuse. */
export function lireReglages(brut: unknown): { valeurs: ReglagesEcran; erreurs: Partial<Record<CleReglage, string>> } {
  const objet = brut && typeof brut === "object" && !Array.isArray(brut) ? (brut as Record<string, unknown>) : {};
  const valeurs: Record<string, unknown> = {};
  const erreurs: Partial<Record<CleReglage, string>> = {};
  for (const { cle, visible } of CHAMPS) {
    const v = objet[cle];
    if (v === undefined) continue;
    if (visible === "pas-encore") {
      erreurs[cle] = "Pas encore possible.";
      continue;
    }
    const lu = LECTEURS[cle as keyof ReglagesEcran](v);
    if (lu === undefined) erreurs[cle] = "Valeur non permise.";
    else valeurs[cle] = lu;
  }
  return { valeurs: valeurs as ReglagesEcran, erreurs };
}

/** `style` : le style COURANT ; `reglages` : les interrupteurs du face caméra. */
export function champsOuverts(x: { style: StyleVerrouille; reglages: Record<string, unknown> }): CleReglage[] {
  const ouverts: Partial<Record<CleReglage, boolean>> = {
    niveauAnimation: x.reglages["dosageMotion.actif"] === true,
    retouche: x.style.visage.retoucheActive === true,
    placeSousTitres: x.reglages["facecam.sousTitresMaison"] === true,
    formats: true,
    // Sans recalcul, un autre rythme referait le montage avec les mêmes coupes.
    rythmeCoupes: x.reglages["facecam.recalculCoupes"] === true && x.style.coupes.coupeAuCreux === true,
    // Un aligneur trop ancien garderait le son d'aujourd'hui sans le dire.
    profilSon: x.reglages["capacite.son.profils"] === true,
    // D-20c : l'interrupteur de chacun est un champ du style lui-même.
    rythmePlans: x.style.plans.auBonMoment === true,
    look: x.style.couleurs.lutId !== null,
    cadence: x.style.sortie.cadence !== undefined,
    // D-20d : les capacités de l'aligneur, la pose des bruitages, et l'interrupteur des dents.
    lumiereStable: x.reglages["capacite.image.lumiere-stable"] === true,
    dents: x.style.visage.dentsActives === true,
    montrerVisage: x.reglages["capacite.image.planche"] === true,
    volumeBruitages: x.reglages["facecam.bruitages"] === true,
  };
  return CHAMPS.filter((c) => ouverts[c.cle] === true).map((c) => c.cle);
}

/** Les valeurs des seuls champs donnés. */
export function seulement(valeurs: ReglagesEcran, cles: readonly CleReglage[]): ReglagesEcran {
  return Object.fromEntries(Object.entries(valeurs).filter(([cle]) => cles.includes(cle as CleReglage)));
}

/**
 * Les styles d'UNE vidéo avec ces valeurs (champs ouverts seulement : à l'appelant de les filtrer). L'interrupteur de
 * style allumé dans le style courant est recopié avec la valeur ; rien n'est allumé qui ne le soit déjà.
 */
export function appliquerReglages(x: { styles: CommandeFabrication["styles"]; valeurs: ReglagesEcran; courant: StyleVerrouille }): CommandeFabrication["styles"] {
  const { niveauAnimation, retouche, placeSousTitres, formats, rythmeCoupes, profilSon, rythmePlans, cadence, lumiereStable, dents, volumeBruitages } = x.valeurs;
  // Étalonnage coupé pour la vidéo : la couleur n'est écrite nulle part (style et image disent toujours la même chose).
  const look = x.styles.lut === null ? undefined : x.valeurs.look;
  if (!niveauAnimation && !retouche && !placeSousTitres && !formats && !rythmeCoupes && !profilSon && !rythmePlans && !look && !cadence && lumiereStable === undefined && !dents && volumeBruitages === undefined) return x.styles;
  let s = structuredClone(x.styles.styleVerrouille ?? STYLE_NEUTRE);
  const origine = { ...x.styles.styleOrigine };
  if (niveauAnimation) {
    s.animation = { ...s.animation, niveauParDefaut: niveauAnimation, ...(x.courant.animation.parMinute === true ? { parMinute: true } : {}) };
    origine["animation.niveauParDefaut"] = "video";
  }
  if (retouche) {
    s.visage = { ...s.visage, retouche, ...(x.courant.visage.retoucheActive === true ? { retoucheActive: true as const } : {}) };
    origine["visage.retouche"] = "video";
  }
  if (placeSousTitres) {
    // La place n'est ouverte qu'avec les sous-titres maison : la vidéo les prend avec elle.
    s = figerSousTitres({ ...s, sousTitres: { ...s.sousTitres, position: placeSousTitres } }, true);
    origine["sousTitres.position"] = "video";
  }
  if (formats) {
    s.sortie = { ...s.sortie, formats };
    origine["sortie.formats"] = "video";
  }
  if (rythmeCoupes) {
    // La coupe au creux accompagne le rythme : sans elle, seules les marges et les durées changeraient.
    s.coupes = { ...s.coupes, rythmeCoupes, ...(x.courant.coupes.coupeAuCreux === true ? { coupeAuCreux: true } : {}) };
    origine["coupes.rythmeCoupes"] = "video";
  }
  if (profilSon) {
    s.son = { ...s.son, profilSon };
    origine["son.profilSon"] = "video";
  }
  if (rythmePlans) {
    // « Un seul plan » est un choix du rythme : la densité gardée n'est alors pas lue.
    const choix = rythmePlans === "un-seul" ? { plusieurs: false } : { plusieurs: true, densite: rythmePlans };
    s.plans = { ...s.plans, ...choix, ...(x.courant.plans.auBonMoment === true ? { auBonMoment: true } : {}) };
    origine["plans.plusieurs"] = "video";
    origine["plans.densite"] = "video";
  }
  if (look) {
    s.couleurs = { lutId: lutPourAmbiance(look), intensite: INTENSITE_DEPART };
    origine["couleurs.lutId"] = "video";
    origine["couleurs.intensite"] = "video";
  }
  if (cadence) {
    s.sortie = { ...s.sortie, cadence };
    origine["sortie.cadence"] = "video";
  }
  if (lumiereStable !== undefined) {
    s.visage = { ...s.visage, stabiliserLumiere: lumiereStable };
    origine["visage.stabiliserLumiere"] = "video";
  }
  if (dents) {
    s.visage = { ...s.visage, dents, ...(x.courant.visage.dentsActives === true ? { dentsActives: true as const } : {}) };
    origine["visage.dents"] = "video";
  }
  if (volumeBruitages !== undefined) {
    s.bruitages = { ...s.bruitages, volume: volumeBruitages };
    origine["bruitages.volume"] = "video";
  }
  // « Me montrer le visage » ne change pas l'image : il ne s'écrit que dans le style enregistré.
  return { ...x.styles, ...(look ? { lut: couleurDeLAmbiance(look, x.styles.lut) } : {}), styleVerrouille: s, styleOrigine: origine, ...(niveauAnimation ? { dosageMotion: niveauAnimation } : {}) };
}

/** « Animations : posé ; visage : soigné. » Sert aussi de consigne : elle dit les VALEURS. */
export function phraseReglages(v: ReglagesEcran): string {
  const parts = [
    v.niveauAnimation && `animations : ${NIVEAUX_ANIMATION[v.niveauAnimation].toLowerCase()}`,
    v.retouche && `visage : ${NOMS_RETOUCHE[v.retouche]}`,
    v.placeSousTitres && `sous-titres : ${NOMS_PLACE[v.placeSousTitres]}`,
    v.formats && `formats : ${v.formats.join(", ")}`,
    v.rythmeCoupes && `coupes : ${NOMS_RYTHME[v.rythmeCoupes]}`,
    v.profilSon && `son : ${NOMS_SON[v.profilSon]}`,
    v.rythmePlans && `plans : ${NOMS_PLANS[v.rythmePlans]}`,
    v.look && `couleurs : ${NOMS_AMBIANCE[v.look].toLowerCase()}`,
    v.cadence && `fluidité : ${NOMS_CADENCE[v.cadence]}`,
    v.lumiereStable !== undefined && `lumière : ${v.lumiereStable ? "stable" : "telle que filmée"}`,
    v.dents && `dents : ${NOMS_DENTS[v.dents]}`,
    v.montrerVisage !== undefined && `visage avant / après : ${v.montrerVisage ? "montré" : "non montré"}`,
    v.volumeBruitages !== undefined && `bruitages : ${NOMS_VOLUME[`${v.volumeBruitages}`]}`,
  ].filter(Boolean);
  const phrase = parts.join(" ; ");
  return phrase ? `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.` : "";
}
