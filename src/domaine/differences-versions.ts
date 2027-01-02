/**
 * Ce qui a changé entre une version face caméra et sa version PARENTE (fiche X-21). PUR.
 * Ordre : coupes, éléments, réglages, sous-titres, formats. Rien de mesuré sur une version : rien n'en est dit.
 */
import type { RatioFacecam } from "@/briques/formats-facecam/ratios";
import type { ReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import type { CompteRendu, SorteElement } from "./compte-rendu-montage";
import type { ImageFacecam } from "./facecam";
import type { StyleVerrouille } from "./facecam-style";
import { NIVEAUX_ANIMATION } from "./facecam-style/animation";

export interface VersionComparable {
  compteRendu: CompteRendu;
  reglages: StyleVerrouille;
  image: ImageFacecam;
  /** Réglages donnés au monteur : teinte, son, mots corrigés dans les sous-titres. */
  monteur: Pick<ReglagesMonteur, "teinte" | "son" | "correctionsSousTitres">;
  formats: readonly RatioFacecam[];
}

const s = (n: number) => (n > 1 ? "s" : "");
const different = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

/** Les sous-titres se disent à part ; « e » : nom féminin, pour « retirée ». */
const SORTES: readonly [SorteElement, string, "" | "e"][] = [
  ["carte", "carte", "e"],
  ["animation", "animation", "e"],
  ["capture", "capture", "e"],
  ["effet", "effet", ""],
  ["bruitage", "bruitage", ""],
  ["logo", "logo", ""],
];
const VISAGE = { aucun: "sans retouche", naturel: "naturel", soigne: "soigné" } as const;
const FORMATS: Record<RatioFacecam, string> = { "9:16": "vertical", "4:5": "4:5", "1:1": "carré", "16:9": "horizontal" };

function coupes(avant: CompteRendu, apres: CompteRendu): string[] {
  const a = avant.coupe;
  const b = apres.coupe;
  if (!a || !b) return [];
  const n = b.nombre - a.nombre;
  if (n) return [`${Math.abs(n)} coupe${s(Math.abs(n))} en ${n > 0 ? "plus" : "moins"}`];
  // Les durées sont au dixième : l'écart l'est aussi.
  return Math.round(Math.abs(b.apresSec - a.apresSec) * 10) >= 3 ? ["coupes changées"] : [];
}

function elements(avant: CompteRendu, apres: CompteRendu): string[] {
  const nombre = (c: CompteRendu, sorte: SorteElement) => c.ajoute.find((a) => a.sorte === sorte)?.instantsSec.length ?? 0;
  return SORTES.flatMap(([sorte, nom, e]) => {
    const n = nombre(apres, sorte) - nombre(avant, sorte);
    const v = Math.abs(n);
    if (!n) return [];
    return [n > 0 ? `${v} ${nom}${s(v)} en plus` : `${v} ${nom}${s(v)} retiré${e}${s(v)}`];
  });
}

function reglages(avant: VersionComparable, apres: VersionComparable): string[] {
  const a = avant.reglages;
  const b = apres.reglages;
  const lignes: string[] = [];
  if (different(a.couleurs, b.couleurs) || avant.image.couleurs !== apres.image.couleurs || avant.monteur.teinte !== apres.monteur.teinte) lignes.push("couleurs changées");
  if (a.visage.retouche !== b.visage.retouche) lignes.push(`visage : ${VISAGE[b.visage.retouche]}`);
  if (avant.image.lumiere !== apres.image.lumiere) lignes.push("lumière changée");
  if (avant.image.mine !== apres.image.mine) lignes.push("mine changée");
  if (avant.image.dents !== apres.image.dents) lignes.push("dents changées");
  if (a.plans.densite !== b.plans.densite) lignes.push(`plans : ${b.plans.densite}`);
  else if (different(a.plans, b.plans)) lignes.push("plans changés");
  if (a.animation.niveauParDefaut !== b.animation.niveauParDefaut) lignes.push(`animations : ${NIVEAUX_ANIMATION[b.animation.niveauParDefaut].toLowerCase()}`);
  if (different(a.bruitages, b.bruitages)) lignes.push("bruitages changés");
  if (different(a.son, b.son) || different([avant.monteur.son.musique, avant.monteur.son.volume], [apres.monteur.son.musique, apres.monteur.son.volume])) lignes.push("son changé");
  return lignes;
}

function sousTitres(avant: VersionComparable, apres: VersionComparable): string[] {
  const change = different(avant.reglages.sousTitres, apres.reglages.sousTitres) || different(avant.monteur.correctionsSousTitres, apres.monteur.correctionsSousTitres);
  return change ? ["sous-titres changés"] : [];
}

function formats(avant: readonly RatioFacecam[], apres: readonly RatioFacecam[]): string[] {
  return [
    ...apres.filter((f) => !avant.includes(f)).map((f) => `${FORMATS[f]} ajouté`),
    ...avant.filter((f) => !apres.includes(f)).map((f) => `${FORMATS[f]} retiré`),
  ];
}

export function differencesVersions(avant: VersionComparable, apres: VersionComparable): string[] {
  // Une version d'avant ne retient pas ses éléments : seuls les coupes et les réglages se comparent.
  const entiere = !avant.compteRendu.inconnu.length && !apres.compteRendu.inconnu.length;
  return [
    ...coupes(avant.compteRendu, apres.compteRendu),
    ...(entiere ? elements(avant.compteRendu, apres.compteRendu) : []),
    ...reglages(avant, apres),
    ...(entiere ? [...sousTitres(avant, apres), ...formats(avant.formats, apres.formats)] : []),
  ];
}
