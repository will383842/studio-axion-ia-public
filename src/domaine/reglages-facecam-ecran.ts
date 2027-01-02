/**
 * RÉGLAGES SIMPLES DU FACE CAMÉRA (D-20a). PUR : lu par l'écran, l'action et le chat.
 * Un champ « pas-encore » est connu mais refusé. Aucun champ n'est ouvert sans l'interrupteur qui le sert.
 */
import { DOSAGES, type DosageMotion } from "@/briques/dosage-motion/types";
import { estRatioFacecam, formatsDemandes, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { STYLE_NEUTRE, type StyleVerrouille } from "./facecam-style";
import { NIVEAUX_ANIMATION } from "./facecam-style/animation";
import { figerSousTitres } from "./facecam-style/sous-titres";
import type { NiveauRetouche } from "./retouche-visage";
import type { CommandeFabrication } from "./types";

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
  champ("rythmePlans", "plans.densite", "Rythme des plans", "D-20c", "pas-encore"),
  champ("look", "couleurs.lutId", "Couleurs", "D-20c", "pas-encore"),
  champ("cadence", "sortie.cadence", "Images par seconde", "D-20c", "pas-encore"),
  champ("lumiereStable", "visage.stabiliserLumiere", "Lumière stable", "D-20d", "pas-encore"),
  champ("dents", "visage.dents", "Dents", "D-20d", "pas-encore"),
  champ("montrerVisage", "visage.demanderValidation", "Me montrer le visage avant / après", "D-20d", "pas-encore"),
  champ("volumeBruitages", "bruitages.volume", "Volume des bruitages", "D-20d", "pas-encore"),
]);

const NOMS_RETOUCHE: Record<NiveauRetouche, string> = { aucun: "aucun", naturel: "naturel", soigne: "soigné" };
const NOMS_PLACE = { bas: "sous la bouche", milieu: "au milieu" } as const;
const NOMS_RYTHME = { actuel: "comme d'habitude", serre: "plus serrées", naturel: "naturelles", pose: "posées" } as const;
const NOMS_SON = { actuel: "comme d'habitude", clair: "clair", naturel: "naturel", aucun: "ma voix telle quelle" } as const;

const parmi = <T extends string>(valeurs: readonly T[], v: unknown): T | undefined => (valeurs.includes(v as T) ? (v as T) : undefined);

const LECTEURS: { [C in keyof ReglagesEcran]-?: (v: unknown) => ReglagesEcran[C] | undefined } = {
  niveauAnimation: (v) => parmi(DOSAGES, v),
  retouche: (v) => parmi(Object.keys(NOMS_RETOUCHE) as NiveauRetouche[], v),
  placeSousTitres: (v) => parmi(["bas", "milieu"] as const, v),
  formats: (v) => (Array.isArray(v) && v.every(estRatioFacecam) ? formatsDemandes(v) : undefined),
  rythmeCoupes: (v) => parmi(Object.keys(NOMS_RYTHME) as (keyof typeof NOMS_RYTHME)[], v),
  profilSon: (v) => parmi(Object.keys(NOMS_SON) as (keyof typeof NOMS_SON)[], v),
};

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
  const { niveauAnimation, retouche, placeSousTitres, formats, rythmeCoupes, profilSon } = x.valeurs;
  if (!niveauAnimation && !retouche && !placeSousTitres && !formats && !rythmeCoupes && !profilSon) return x.styles;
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
  return { ...x.styles, styleVerrouille: s, styleOrigine: origine, ...(niveauAnimation ? { dosageMotion: niveauAnimation } : {}) };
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
  ].filter(Boolean);
  const phrase = parts.join(" ; ");
  return phrase ? `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.` : "";
}
