/**
 * CONTRÔLE DE FIN du face caméra (A-13). PUR. Chaque coche du rapport vient d'une mesure prise sur le fichier livré ;
 * sans mesure, la ligne dit « non fait » et la coche reste vide. Aucun calcul n'est relancé : les mesures sont celles
 * que `studio-rendu` (vidéo habillée) ou le `studio-aligneur` (piste montée) ont déjà rendues. Le contrôle avertit, il
 * ne bloque jamais.
 */
import { phraseBruitages } from "./effets-chaine";
import { DIMENSIONS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { choisirInstants, jugerRegard } from "@/briques/regardeur";
import { CADENCE_CHAINE_FACECAM } from "@/domaine/facecam-style/sortie";
import { lireConstatLumiere } from "@/domaine/lumiere-stable";
import type { AlerteQualite, CodeAlerteQualite } from "@/domaine/types";
import { versMontage } from "@/briques/coupes";
import { lignesBilanImage } from "./bilan-image";
import type { ControlesMontage, EtatChaine, EtatHabillage } from "./chaine";
import { pisteAnimable, sourceDeLaPasse } from "./piste-animable";
import { lignesQualiteImage, NOTE_MIN } from "./qualite-image";
import { ligneReprises } from "./reprises-claude";
import { jugerRaccords, jugerSynchro } from "./synchro-livree";

/** Numéro propre au contrôle de fin, sans lien avec `VERSION_CONTROLES` (contrôles du studio-aligneur). */
export const VERSION_CONTROLE_FIN = 1;

/** Cadence d'une vidéo dont l'état n'en garde pas (C-15b : l'état ne la garde qu'à 30). */
export const CADENCE_ATTENDUE = CADENCE_CHAINE_FACECAM;

export type EtatControle = "reussi" | "averti" | "rate" | "non-fait";

export interface LigneControle {
  cle: string;
  ratio: RatioFacecam;
  etat: EtatControle;
  message: string;
  fichierLu: "video-livree" | "piste-montee";
  mesure?: number | string;
  attendu?: number | string;
  /** C-17 : le moment du défaut, au temps du montage. */
  instantSec?: number;
}

export interface BilanFin {
  version: 1;
  lignes: LigneControle[];
  sousTitres: Partial<Record<RatioFacecam, boolean>>;
}

export interface AttenduLivraison {
  ratio: RatioFacecam;
  largeur: number;
  hauteur: number;
  dureeSec: number;
  cadence: number;
}

/** Contrôle ajouté par une autre partie du studio : ses lignes rejoignent le bilan. */
export type ControleSupplementaire = (etat: EtatChaine, ratios: readonly RatioFacecam[]) => LigneControle[];
export const controlesSupplementaires: ControleSupplementaire[] = [lignesQualiteImage, lignesBilanImage];

/** B-10 : « réussi », pas « averti » : la prudence est voulue, la note ne baisse pas. Aucun doute : aucune ligne. */
controlesSupplementaires.push((etat) => {
  const n = etat.coupes?.doutes?.length ?? 0;
  const message = n === 1 ? "1 passage non coupé par prudence." : `${n} passages non coupés par prudence.`;
  return n ? [{ cle: "coupes-prudence", ratio: "9:16", etat: "reussi", fichierLu: "piste-montee", mesure: n, message }] : [];
});

const DUREE_ECART_SEC = { reussi: 0.1, averti: 0.5 } as const;
const NIVEAU = { lufs: -14, tolerance: 0.5, creteMaxDbtp: -1 } as const;
/** FFmpeg rend environ −70 LUFS pour un silence. */
const SILENCE_LUFS = -60;
const SILENCE_MESURE_LUFS = -70;
const DEBIT_MIN_KBPS = 8000;
/** 75 % du débit son demandé (256 kb/s) : l'encodeur reste sous la demande sur une voix seule. */
const DEBIT_SON_MIN_KBPS = 192;
const EPSILON = 1e-6;

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

const LIBELLES: Record<string, string> = {
  duree: "Durée",
  taille: "Taille de l'image",
  cadence: "Cadence",
  format: "Format du fichier",
  "image-noire": "Image noire",
  "son-coupe": "Présence du son",
  "niveau-sonore": "Niveau sonore",
  debit: "Débit de l'image",
  "debit-son": "Débit du son",
  "animations-hors-cadre": "Animations dans le cadre",
  synchronisation: "Synchronisation",
  "couleurs-prise": "Couleurs de la prise",
  animation: "Animations",
};

type Verdict = { etat: EtatControle; mesure?: number | string; attendu?: number | string; detail?: string };
const NON_FAIT: Verdict = { etat: "non-fait" };

function ligne(cle: string, ratio: RatioFacecam, v: Verdict, fichierLu: LigneControle["fichierLu"] = "video-livree"): LigneControle {
  const suite = { reussi: "vérifié", averti: "à surveiller", rate: "en défaut", "non-fait": "non contrôlé" }[v.etat];
  return {
    cle,
    ratio,
    etat: v.etat,
    message: `${LIBELLES[cle] ?? cle} (${ratio}) : ${suite}${v.detail ? ` — ${v.detail}` : ""}.`,
    fichierLu,
    ...(v.mesure !== undefined ? { mesure: v.mesure } : {}),
    ...(v.attendu !== undefined ? { attendu: v.attendu } : {}),
  };
}

function duree(mesuree: unknown, attendue: number): Verdict {
  if (!fini(mesuree) || !(attendue > 0)) return NON_FAIT;
  const ecart = Math.abs(mesuree - attendue);
  const etat = ecart <= DUREE_ECART_SEC.reussi + EPSILON ? "reussi" : ecart <= DUREE_ECART_SEC.averti + EPSILON ? "averti" : "rate";
  return { etat, mesure: mesuree, attendu: attendue, ...(etat === "reussi" ? {} : { detail: `${mesuree.toFixed(2)} s au lieu de ${attendue.toFixed(2)} s` }) };
}

function sonCoupe(m: Record<string, number>): Verdict {
  if (m.audioHz === 0) return { etat: "rate", detail: "aucune piste son" };
  // Par HTTP, une mesure non finie arrive `null` : avec une piste son, c'est une vidéo muette.
  const lufs = m.lufs as number | null | undefined;
  if (fini(lufs) && lufs <= SILENCE_LUFS) return { etat: "rate", mesure: lufs, detail: "vidéo muette" };
  if (!fini(m.audioHz) || lufs === undefined) return NON_FAIT;
  return fini(lufs) ? { etat: "reussi", mesure: lufs } : { etat: "rate", detail: "niveau non mesurable, vidéo muette" };
}

function niveau(lufs: unknown, crete: unknown): Verdict {
  const attendu = `${NIVEAU.lufs} ± ${NIVEAU.tolerance} LUFS, crête ${NIVEAU.creteMaxDbtp} dBTP au plus`;
  const horsNiveau = fini(lufs) && Math.abs(lufs - NIVEAU.lufs) > NIVEAU.tolerance + EPSILON;
  const horsCrete = fini(crete) && crete > NIVEAU.creteMaxDbtp + EPSILON;
  const mesure = fini(lufs) ? { mesure: lufs } : {};
  if (horsNiveau || horsCrete) {
    const detail = [fini(lufs) ? `${lufs.toFixed(1)} LUFS` : "", fini(crete) ? `crête ${crete.toFixed(1)} dBTP` : ""].filter(Boolean).join(", ");
    return { etat: "averti", attendu, detail, ...mesure };
  }
  return fini(lufs) && fini(crete) ? { etat: "reussi", attendu, ...mesure } : { ...NON_FAIT, ...mesure };
}

function auMoins(mesure: unknown, minimum: number): Verdict {
  if (!fini(mesure)) return NON_FAIT;
  return mesure >= minimum ? { etat: "reussi", mesure, attendu: minimum } : { etat: "averti", mesure, attendu: minimum, detail: `${mesure} kb/s` };
}

/** Lignes tirées des mesures d'UN fichier livré. Mesure absente ou non finie : « non fait ». */
export function controlerLivraison(mesures: Record<string, number> | undefined, attendu: AttenduLivraison): LigneControle[] {
  const m = mesures ?? {};
  const taille: Verdict =
    fini(m.largeur) && fini(m.hauteur)
      ? { etat: m.largeur === attendu.largeur && m.hauteur === attendu.hauteur ? "reussi" : "rate", mesure: `${m.largeur}x${m.hauteur}`, attendu: `${attendu.largeur}x${attendu.hauteur}` }
      : NON_FAIT;
  const cadence: Verdict = fini(m.fps) ? { etat: Math.abs(m.fps - attendu.cadence) < 0.01 ? "reussi" : "rate", mesure: m.fps, attendu: attendu.cadence } : NON_FAIT;
  const etiquettes = [m.bt709, m.plageTv, m.yuv420p, m.faststart];
  const format: Verdict = etiquettes.some((x) => x === 0) ? { etat: "averti" } : etiquettes.every((x) => x === 1) ? { etat: "reussi" } : NON_FAIT;
  const noire: Verdict = m.imageNoireTete === 1 ? { etat: "rate", detail: "en tête de vidéo" } : m.imageNoireTete === 0 ? { etat: "reussi" } : NON_FAIT;
  const verdicts: [string, Verdict][] = [
    ["duree", duree(m.dureeSec, attendu.dureeSec)],
    ["taille", taille],
    ["cadence", cadence],
    ["format", format],
    ["image-noire", noire],
    ["son-coupe", sonCoupe(m)],
    ["niveau-sonore", niveau(m.lufs, m.creteVraieDbtp)],
    ["debit", auMoins(m.debitKbps, DEBIT_MIN_KBPS)],
    ["debit-son", auMoins(m.audioKbps, DEBIT_SON_MIN_KBPS)],
  ];
  return verdicts.map(([cle, v]) => ligne(cle, attendu.ratio, v));
}

interface Cadrage {
  largeur?: number;
  hauteur?: number;
  dureeSec?: number;
  controles?: ControlesMontage;
}

/** Ce qui se lit sur la piste montée quand elle est elle-même le fichier livré (habillage absent ou abandonné). */
function mesuresDeLaPiste(c: Cadrage | undefined): Record<string, number> {
  const brut = { largeur: c?.largeur, hauteur: c?.hauteur, dureeSec: c?.dureeSec, lufs: c?.controles?.niveauLufs, creteVraieDbtp: c?.controles?.cretedBTP };
  return Object.fromEntries(Object.entries(brut).filter((x): x is [string, number] => fini(x[1])));
}

/** Aucune lecture d'image ici : sans elle, le regardeur commun ne relit rien et la ligne reste « non fait ». */
function animations(base: EtatHabillage["base"] | undefined, dureeSec: number): Verdict {
  const posees = [...(base?.supplements?.ecransPartages ?? []), ...(base?.supplements?.cartesPleinEcran ?? []), ...(base?.supplementsMiseEnPage?.misesEnPage ?? [])];
  const parties = posees.map((x) => ({ id: x.carteCle, debutSec: x.debutSec, finSec: x.finSec, texteAttendu: true }));
  const verdict = jugerRegard({ instants: choisirInstants({ parties, dureeSec: dureeSec > 0 ? dureeSec : 0 }), lecture: null, textesPermis: [] });
  if (verdict.defauts.some((d) => d.code === "hors-cadre")) return { etat: "averti" };
  return verdict.relues > 0 && verdict.nonRelues === 0 ? { etat: "reussi" } : NON_FAIT;
}

const COULEURS_INCONNUES = "Les couleurs de cette prise ne sont pas reconnues : l'image peut sortir verte ou violette. Filmez en HDR normal ou en SDR.";

/** A-12 : sur le 9:16 seul ; aucune ligne quand l'aligneur n'a rien dit de la prise. */
function lignesCouleursPrise(etat: EtatChaine, ratios: readonly RatioFacecam[]): LigneControle[] {
  const source = ratios.includes("9:16") ? sourceDeLaPasse(etat.travaux.passe?.resultat) : null;
  if (!source) return [];
  const inconnues = !pisteAnimable({ source, piste: {}, ratio: "9:16" }).ok;
  const l = ligne("couleurs-prise", "9:16", { etat: inconnues ? "averti" : "reussi" }, "piste-montee");
  return [inconnues ? { ...l, message: COULEURS_INCONNUES } : l];
}
controlesSupplementaires.push(lignesCouleursPrise);

/** A-10a : une ligne pour l'animation du 9:16 ; commande sans marque : aucune. Jamais « en défaut ». */
function lignesAnimation(etat: EtatChaine, ratios: readonly RatioFacecam[]): LigneControle[] {
  return [...ligneAnimationVerticale(etat, ratios), ...lignesAnimationFormats(etat, ratios)];
}

const phrasePosees = (n: number) => (n === 1 ? "1 animation posée" : `${n} animations posées`);

/** A-10b : une ligne par autre format ; ce qu'il ne montre pas est compté. */
function lignesAnimationFormats(etat: EtatChaine, ratios: readonly RatioFacecam[]): LigneControle[] {
  return (Object.entries(etat.animation?.formats ?? {}) as [RatioFacecam, NonNullable<NonNullable<EtatChaine["animation"]>["formats"]>["4:5"]][]).flatMap(([ratio, f]) => {
    if (!f || !ratios.includes(ratio) || (f.statut !== "fait" && f.statut !== "sans")) return [];
    const l = ligne("animation", ratio, { etat: f.statut === "fait" ? "reussi" : "averti" }, "piste-montee");
    const n = f.retirees ?? 0;
    const retirees = n ? `, ${n === 1 ? "1 retirée car elle occupe" : `${n} retirées car elles occupent`} tout l'écran` : "";
    return [{ ...l, message: f.statut === "fait" ? `${ratio} : ${phrasePosees(f.gardees ?? 0)}${retirees}.` : (f.phrase ?? "") }];
  });
}

function ligneAnimationVerticale(etat: EtatChaine, ratios: readonly RatioFacecam[]): LigneControle[] {
  const a = etat.animation;
  if (!a || !ratios.includes("9:16") || (a.statut !== "fait" && a.statut !== "sans") || (a.statut === "sans" && !a.phrase)) return [];
  const n = a.posees?.length ?? 0;
  const simple = a.statut !== "fait" || a.cause === "credit-epuise";
  const l = ligne("animation", "9:16", { etat: simple ? "averti" : "reussi" }, "piste-montee");
  const posees = `${phrasePosees(n)}.`;
  const message = a.statut === "sans" ? a.phrase! : a.cause === "credit-epuise" ? `${posees} ${a.phrase}` : posees;
  // D-10 et D-11 : leurs lignes suivent ; sans capture ni bruitage, la phrase d'avant, à l'octet.
  const suites = [...(a.phrasesCaptures ?? []), ...(a.statut === "fait" && a.bruitages ? [phraseBruitages(a.bruitages)] : [])].filter(Boolean);
  return [{ ...l, message: [message, ...suites].join(" ") }];
}
controlesSupplementaires.push(lignesAnimation);

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** C-04 : un saut dans un passage coupé ne se dit pas ; constat absent ou mesure impossible : « non contrôlé ». */
function ligneLumiere(etat: EtatChaine): LigneControle {
  const dire = (e: EtatControle, message: string, mesure?: number): LigneControle => ({ cle: "lumiere", ratio: "9:16", etat: e, message, fichierLu: "piste-montee", ...(mesure !== undefined ? { mesure } : {}) });
  const constat = lireConstatLumiere(etat.travaux.passe?.resultat);
  if (!constat || constat.raison === "mesure-impossible") return dire("non-fait", "La lumière n'a pas été vérifiée.");
  const saut = constat.sauts.map((t) => versMontage(t, etat.coupes?.gardes ?? [])).find((t) => t !== null);
  return saut === undefined || saut === null ? dire("reussi", "La lumière est stable.") : dire("averti", `La lumière change d'un coup à ${minutes(saut)}.`, saut);
}

/** B-12, C-13 : rien d'écrit (réglages éteints) : aucune ligne. */
controlesSupplementaires.push((etat) => {
  const reprises = ligneReprises(etat.avisReprises);
  return reprises ? [{ cle: "reprises-claude", ratio: "9:16", fichierLu: "piste-montee", ...reprises }] : [];
});
controlesSupplementaires.push((etat) => {
  const n = (etat.constatsPrise ?? []).filter((c) => c.id.startsWith("image-")).length;
  const message = `Votre prise a ${n} défaut${n > 1 ? "s" : ""} : voyez « Votre prise ».`;
  return n ? [{ cle: "prise", ratio: "9:16", etat: "averti", fichierLu: "piste-montee", mesure: n, message }] : [];
});

const ligneVideo = (cle: string, e: EtatControle, message: string, instantSec?: number): LigneControle => ({ cle, ratio: "9:16", etat: e, message, fichierLu: "video-livree", ...(instantSec !== undefined ? { instantSec } : {}) });
const instantDit = (s: number) => `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** B-16 : jamais le mot dit, seulement où réécouter (trois instants au plus). Réglage éteint : aucune ligne. */
controlesSupplementaires.push((etat) => {
  const r = etat.reecoute;
  if (!r || r.statut === "en-cours") return [];
  if (r.statut === "non-faite") return [ligneVideo("reecoute", "non-fait", "Contrôle non fait : la vidéo n'a pas pu être réécoutée.")];
  if (!r.fautes.length) return [ligneVideo("reecoute", "reussi", "Vidéo réécoutée : aucun mot mangé.")];
  const n = r.fautes.length;
  const dits = r.fautes.slice(0, 3).map((f) => instantDit(f.instantSec)).join(", ");
  return [ligneVideo("reecoute", "averti", `${n} passage${n > 1 ? "s" : ""} à réécouter : vers ${dits}.`, r.fautes[0].instantSec)];
});

/** B-17 : raccords restants et synchro du fichier livré. Réglage éteint : aucune ligne. */
controlesSupplementaires.push((etat) => {
  if (!etat.controleRaccords) return [];
  const restants = etat.travaux.son?.resultat?.raccords;
  const raccords = jugerRaccords(restants);
  const lignes = raccords ? [ligneVideo("raccords", raccords.etat, raccords.message, (restants as { instantSec?: number }[])[0]?.instantSec)] : [];
  // Sans habillage, la piste montée est le fichier livré : elle est déjà mesurée par le cadrage.
  if (etat.habillage?.sortie) {
    const synchro = jugerSynchro((etat.travaux["synchro-livree"]?.resultat as { synchro?: { ms?: number } | null } | undefined)?.synchro);
    lignes.push(ligneVideo("synchro-livree", synchro.etat, synchro.message));
  }
  return lignes;
});

/** X-27 : la retouche du visage a été sautée (budget de temps). La phrase ne donne aucune durée. */
controlesSupplementaires.push((etat) => (etat.travaux.passe?.resultat?.retoucheSautee ? [ligneVideo("retouche-sautee", "averti", "Visage non retouché : la prise est longue.")] : []));

/** Bilan des fichiers livrés par la chaîne. `ratios` absent : le 9:16 et les formats de la vidéo. */
export function bilanDeLaChaine(etat: EtatChaine, options: { sousTitresDemandes: boolean; ratios?: readonly RatioFacecam[]; lumiereStable?: boolean }): BilanFin {
  const ratios = options.ratios ?? (["9:16", ...(etat.declinaisons?.ratios ?? [])] as const);
  const lignes: LigneControle[] = [];
  const sousTitres: BilanFin["sousTitres"] = {};
  for (const ratio of ratios) {
    const travail = ratio === "9:16" ? etat.travaux.cadrage : etat.declinaisons?.cadrages[ratio];
    // Un format raté n'est pas livré : rien à contrôler (le 9:16 est toujours jugé).
    if (ratio !== "9:16" && travail?.statut !== "termine") continue;
    const cadrage = travail?.resultat as Cadrage | undefined;
    const habillage = ratio === "9:16" ? etat.habillage : etat.declinaisons?.habillages?.[ratio];
    const sortie = habillage?.sortie;
    const fichier = sortie ? "video-livree" : "piste-montee";
    const mesures = sortie ? sortie.mesures : mesuresDeLaPiste(cadrage);
    const dureeSec = (sortie ? habillage.base.dureeSec : etat.coupes?.dureeSortieSec) ?? Number.NaN;
    const duFichier = controlerLivraison(mesures, { ratio, ...DIMENSIONS_FACECAM[ratio], dureeSec, cadence: etat.cadence ?? CADENCE_ATTENDUE }).map((l) => ({ ...l, fichierLu: fichier }) as LigneControle);
    // Les passages noirs ne sont cherchés que sur la piste montée.
    const noirs = cadrage?.controles?.noirs;
    const i = duFichier.findIndex((l) => l.cle === "image-noire");
    if (noirs?.length) {
      const lu = mesures?.imageNoireTete === 1 ? fichier : "piste-montee";
      duFichier[i] = ligne("image-noire", ratio, { etat: "rate", mesure: noirs.length, detail: `${noirs.length} passage(s) noir(s)` }, lu);
    } else if (!noirs && duFichier[i].etat === "reussi") {
      duFichier[i] = ligne("image-noire", ratio, NON_FAIT, fichier);
    }
    // La synchronisation n'est mesurée qu'avant l'habillage : la valeur est notée, jamais cochée ici.
    const decalage = cadrage?.controles?.decalageSynchroImages;
    lignes.push(
      ...duFichier,
      ligne("animations-hors-cadre", ratio, animations(habillage?.base, dureeSec), fichier),
      ligne("synchronisation", ratio, { ...NON_FAIT, ...(fini(decalage) ? { mesure: decalage } : {}) }, "piste-montee"),
    );
    sousTitres[ratio] = !!sortie && !!habillage.base.segments.length && options.sousTitresDemandes;
  }
  // Un contrôle ajouté ne parle que des formats jugés ici (un format ajouté seul ne redit rien du 9:16).
  for (const controle of controlesSupplementaires) lignes.push(...controle(etat, ratios).filter((l) => ratios.includes(l.ratio)));
  // C-04 : seulement quand la commande a demandé la lumière stable.
  if (options.lumiereStable && ratios.includes("9:16")) lignes.push(ligneLumiere(etat));
  return { version: VERSION_CONTROLE_FIN, lignes, sousTitres };
}

const acquises = (bilan: BilanFin, ratio: RatioFacecam, cles: string[]) =>
  cles.every((cle) => bilan.lignes.some((l) => l.ratio === ratio && l.cle === cle && (l.etat === "reussi" || l.etat === "averti")));

export function cochesDuBilan(bilan: BilanFin, ratio: RatioFacecam): { image: boolean; son: boolean; sousTitres: boolean } {
  return {
    image: acquises(bilan, ratio, ["duree", "taille", "cadence", "format", "image-noire"]),
    son: acquises(bilan, ratio, ["son-coupe", "niveau-sonore"]),
    sousTitres: bilan.sousTitres[ratio] === true,
  };
}

const CODES: Record<string, CodeAlerteQualite> = {
  duree: "duree",
  taille: "export",
  cadence: "export",
  format: "export",
  debit: "export",
  "debit-son": "export",
  "image-noire": "image-noire",
  "son-coupe": "niveau-sonore",
  "niveau-sonore": "niveau-sonore",
  // Même code que la note VMAF de l'export : une note basse ne donne qu'une alerte.
  nettete: "export",
};

/** C-17 : lignes de l'image, toujours dites (une autre alerte d'image ne les remplace pas). */
const LIGNES_IMAGE: ReadonlySet<string> = new Set(["peau", "nettete-visage", "visage-present", "retouche-visage"]);

/**
 * Alertes d'une sortie complétées par le bilan (jamais bloquantes). Un « raté » est toujours dit ; un « à surveiller »
 * ne double pas une alerte déjà présente du même code, sauf simple information.
 */
export function alertesAvecBilan(bilan: BilanFin, ratio: RatioFacecam, alertes: AlerteQualite[]): AlerteQualite[] {
  const presents = new Set(alertes.filter((a) => a.gravite !== "info").map((a) => a.code));
  const ajouts = bilan.lignes
    .filter((l) => l.ratio === ratio && (l.etat === "averti" || l.etat === "rate"))
    // La netteté n'est doublée par l'alerte de l'export que sous sa note moyenne : un passage flou seul reste dit.
    .filter((l) => l.etat === "rate" || !presents.has(CODES[l.cle] ?? "defaut-visuel") || (l.cle === "nettete" && !(typeof l.mesure === "number" && l.mesure < NOTE_MIN)) || LIGNES_IMAGE.has(l.cle))
    // La chaîne dit déjà « Un élément cache votre visage. » : la ligne du bilan ne le redit pas en alerte.
    .filter((l) => l.cle !== "texte-visage" || !alertes.some((a) => a.message === l.message))
    .map((l): AlerteQualite => ({ code: CODES[l.cle] ?? "defaut-visuel", gravite: "attention", message: l.message }));
  return [...alertes, ...ajouts];
}

/** Niveau mesuré sur le fichier livré ; `undefined` : rien de mesuré. */
export function niveauDuBilan(bilan: BilanFin, ratio: RatioFacecam): number | undefined {
  const de = (cle: string) => bilan.lignes.find((l) => l.ratio === ratio && l.cle === cle);
  const mesure = de("niveau-sonore")?.mesure;
  if (typeof mesure === "number") return mesure;
  return de("son-coupe")?.etat === "rate" ? SILENCE_MESURE_LUFS : undefined;
}
