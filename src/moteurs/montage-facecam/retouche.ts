/**
 * RETOUCHE RÉELLE DU FACE CAMÉRA (lot G) — PUR, aucun réseau.
 *
 * Une consigne (fil « Discuter avec mon monteur », feuilles Coupes / Retoucher l'image / Cartes / Sous-titres, Annuler
 * une consigne, correction de la relecture) donne une NOUVELLE version. On ne relance que ce qui a changé, en
 * réutilisant ce qui est déjà sur R2 (transcription, visages, son, passe image 10 bits, cartes déjà rendues) :
 *   - coupes (rétablir, couper)        → assemblage : son monté, plans, piste montée (cadrage), mots montés, habillage ;
 *                                        la passe image (dans le temps de la prise) est gardée si sa bande couvre
 *                                        encore tous les cadres ;
 *   - image (3 crans, teinte)          → passe image, puis cadrage et habillage ;
 *   - son (nettoyer, volume, musique)  → son monté, puis cadrage et habillage ;
 *   - carte (dont retirer / déplacer / changer le texte d'une carte automatique), écran partagé, mise en page,
 *     sous-titres, style               → l'habillage SEUL, et seules les cartes changées sont
 *                                        rendues (les autres sont reprises par leur empreinte).
 * Ce que la chaîne a fait est rangé dans `projetMontage.reprise` de la version (clés, petits résultats, empreinte des
 * entrées) : la version suivante repart de là.
 */
import { lireCaptures } from "@/domaine/captures-facecam";
import { marqueAnimation, type EtatAnimation } from "./animation";
import { estCleApercu, PREFIXE_APERCU, qualiteDe, temoinDe } from "./qualite-rendu";
import { lireRetouches } from "./animation-retouches";
import { lireBlocAnimation } from "@/domaine/facecam-animation";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { StyleVerrouille } from "@/domaine/facecam-style";
import { empreinte as empreinteAnimation } from "@/domaine/facecam-style/animation";
import { empreinte as empreinteBruitages } from "@/domaine/facecam-style/bruitages";
import { empreinte as empreinteCouleurs } from "@/domaine/facecam-style/couleurs";
import { empreinte as empreinteCoupes } from "@/domaine/facecam-style/coupes";
import { empreinte as empreintePlans } from "@/domaine/facecam-style/plans";
import { empreinte as empreinteSon } from "@/domaine/facecam-style/son";
import { empreinteSortieFichier, empreinteSortieImage } from "@/domaine/facecam-style/sortie";
import { empreinte as empreinteSousTitres } from "@/domaine/facecam-style/sous-titres";
import { empreinte as empreinteTexte } from "@/domaine/facecam-style/texte";
import { empreinte as empreinteVisage } from "@/domaine/facecam-style/visage";
import { appliquerRecalages, recalerCoupesDemandees, texteSousTitresGardes } from "@/briques/coupes";
import { lireEntreesFacecam, type EntreesFacecam, type ImageFacecam } from "@/domaine/facecam";
import type { DefinitionEtapeMoteur } from "../types";
import type { CleTravailChaine, EtatChaine, SuiviTravail } from "./chaine";
import { versionCompleteDemandee } from "./cas-limites";
import type { SourceMotsImportants } from "@/briques/sous-titres/mots-importants";
import { lireReglagesMonteur, type ReglagesMonteur } from "./monteur/appliquer";
import { reordonner } from "./monteur/deplacement";
import { coupesActives, resumerCoupes, type CoupesMontage, type Intervalle } from "./monteur/temps";
import { passageEffetSpecial } from "./monteur/effets";
import { effetDuPassage } from "./monteur/effet-realiste";

/** Version du format de reprise rangé dans le projet de montage. */
export const VERSION_REPRISE = 1;

/** Ce qui, dans les entrées, décide de chaque étape (comparé entre deux versions). */
export interface SignatureMontage {
  /** Coupes en vigueur dans la prise (studio − rétablies + demandées). */
  coupes: Intervalle[];
  /** Ouverture forte : la phrase déplacée au début (temps de la prise) ; absente : ordre de la prise. */
  ouverture?: Intervalle;
  image: ImageFacecam;
  teinte: ReglagesMonteur["teinte"];
  son: Omit<ReglagesMonteur["son"], "bruitages">;
  /** Empreinte de tout ce que l'habillage lit (passages posés, bruitages). */
  habillage: string;
  /** X-27 : la version complète (retouche du visage sans budget de temps) a été demandée ; absente sinon. */
  complete?: true;
  /** Lot K : empreinte des effets réalistes par IA (morceaux reposés par le cadrage) ; absente : aucun. */
  effetsRealistes?: string;
  /** V6 : empreinte des zooms demandés (plans serrés posés par la réalisation) ; absente : aucun. */
  zooms?: string;
  /** Style verrouillé : une empreinte par partie présente ; absent : commande sans style. */
  style?: Record<string, string>;
  /** A-11b : ce qui décide l'animation (marque, retouches, cartes posées) ; absente : commande sans marque. */
  animation?: string;
  /** X-22c : posée seulement pour un aperçu ; absente : vraie vidéo (anciennes versions au caractère près). */
  qualite?: "apercu";
}

/** Ce qu'une version garde pour que la suivante reparte de là (petit : clés R2 et petits résultats). */
export interface RepriseChaine {
  version: number;
  signature: SignatureMontage;
  travaux: Partial<Record<CleTravailChaine, SuiviTravail>>;
  coupes?: EtatChaine["coupes"];
  /** C-15b : absente = 25. */
  cadence?: 30;
  plans?: EtatChaine["plans"];
  mots?: EtatChaine["mots"];
  decor?: EtatChaine["decor"];
  /** Lot F1 : formats 4:5, 1:1, 16:9 (plans et pistes pré-cadrées ; sans leur habillage, toujours refait). */
  declinaisons?: EtatChaine["declinaisons"];
  /** Mission H : piste multicaméra (reprise tant que la piste montée ne change pas : aucun angle refabriqué). */
  multicamera?: EtatChaine["multicamera"];
  /** GV-N2 : mots colorés validés à l'origine ; une retouche les garde au lieu de les recalculer depuis le script. */
  motsImportants?: { source: SourceMotsImportants; emphase: string[] };
  /** A-10a : le plan des animations et son rendu : une retouche ne repaie jamais. */
  animation?: Pick<EtatAnimation, "bloc" | "reserve" | "pisteCle" | "sortie" | "posees" | "gardes" | "motsCle" | "demandees" | "formats" | "rejouees" | "retirees" | "phrasesCaptures">;
  /** Cartes déjà rendues (empreinte des paramètres → clé R2 du MP4). */
  cartes: { empreinte: string; cle: string }[];
  /** B-16 : réécoute faite, sans la première vidéo ; gardée tant que ni le son ni les passages ne changent. */
  reecoute?: EtatChaine["reecoute"];
  /** B-17 : le son repris a été demandé avec le contrôle des raccords. */
  controleRaccords?: true;
  /** Durée de la vidéo montée (estimation du temps de la retouche). */
  dureeSec: number;
}

/** Étape refaite par une retouche. Lot K : `effets` = effets réalistes changés → seule la piste montée est refaite. */
export type PartieRefaite = "assemblage" | "image" | "son" | "habillage" | "effets" | "plans" | "coupes" | "animation";

const arrondi = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Version des contrôles machine du studio-aligneur (`image.VERSION_CONTROLES`). Une reprise dont la piste montée porte
 * des contrôles plus anciens la refait (10/10, `docs/facecam/JOURNAL-CONTROLES-QUALITE.md` : synchro et visage n'étaient
 * pas fiables, et restaient figés d'une version à l'autre tant que la piste montée était reprise).
 */
export const VERSION_CONTROLES = 2;

/** Empreinte courte et stable d'un texte (FNV-1a 32 bits, deux passes). Pas de sécurité : seulement l'égalité. */
export function empreinte(texte: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x0100019d) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}-${texte.length}`;
}

/** Empreinte hachée de chaque partie présente du style. */
function signatureStyle(style: StyleVerrouille): Record<string, string> {
  const parties = {
    coupes: empreinteCoupes(style.coupes),
    son: empreinteSon(style.son),
    visage: empreinteVisage(style.visage),
    couleurs: empreinteCouleurs(style.couleurs),
    plans: empreintePlans(style.plans),
    animation: empreinteAnimation(style.animation),
    texte: empreinteTexte(style.texte),
    sousTitres: empreinteSousTitres(style.sousTitres),
    bruitages: empreinteBruitages(style.bruitages),
    sortieImage: empreinteSortieImage(style.sortie),
    sortieFichier: empreinteSortieFichier(style.sortie),
  };
  return Object.fromEntries(Object.entries(parties).flatMap(([partie, texte]) => (texte ? [[partie, empreinte(texte)]] : [])));
}

/**
 * Ce que chaque partie du style fait refaire, en plus de l'habillage (toujours refait). Les parties absentes d'ici
 * (texte, sous-titres, bruitages, fichiers de sortie) ne demandent que lui.
 */
const REFAIT_PAR_PARTIE: Record<string, PartieRefaite[]> = {
  coupes: ["assemblage"],
  son: ["son"],
  visage: ["image"],
  couleurs: ["image"],
  plans: ["plans"],
  animation: ["plans"],
  sortieImage: ["image", "plans"],
};

export function signatureMontage(entrees: Record<string, unknown> | undefined, style?: StyleVerrouille): SignatureMontage {
  const facecam: EntreesFacecam = lireEntreesFacecam(entrees ?? {});
  const reglages = lireReglagesMonteur(entrees ?? {});
  const passages = facecam.passages.map((p) => {
    const { id, type, debutSec, finSec, modele, contenuCle, texte } = p;
    const x = p as { operation?: unknown; sansDetourage?: boolean };
    return { id, type, debutSec: arrondi(debutSec), finSec: arrondi(finSec), modele, contenuCle, texte, operation: x.operation, sansDetourage: x.sansDetourage };
  });
  const effets = facecam.passages.map(effetDuPassage).filter(Boolean).map((e) => [e!.id, arrondi(e!.debutPriseSec), arrondi(e!.finPriseSec), e!.consigneVideo]);
  // V6 : un zoom change les plans (ancre dans la prise : les temps montés suivent les coupes).
  const plansChoisis = lireReglagesMonteur(entrees).plansChoisis ?? [];
  const zooms = facecam.passages.filter((p) => (p as { operation?: { type?: string } }).operation?.type === "zoom").map((p) => [(p as { ancre?: unknown }).ancre ?? [p.debutSec, p.finSec]]);
  const actives = coupesActives(facecam, reglages.coupesDemandees);
  return {
    ...(actives.ouverture ? { ouverture: { debutSec: arrondi(actives.ouverture.debutSec), finSec: arrondi(actives.ouverture.finSec) } } : {}),
    ...(effets.length ? { effetsRealistes: empreinte(JSON.stringify(effets)) } : {}),
    // D-24b : un plan demandé à la main refait les plans ; sans choix, même empreinte qu'avant.
    ...(zooms.length || plansChoisis.length ? { zooms: empreinte(JSON.stringify(plansChoisis.length ? [zooms, plansChoisis] : zooms)) } : {}),
    coupes: actives.map((c) => ({ debutSec: arrondi(c.debutSec), finSec: arrondi(c.finSec) })),
    image: { ...facecam.image },
    teinte: reglages.teinte,
    ...(versionCompleteDemandee({ entrees: entrees ?? {} }) ? { complete: true as const } : {}),
    son: { nettoyer: reglages.son.nettoyer, musique: reglages.son.musique, volume: reglages.son.volume },
    // Vérif V1 (retraits et corrections du chat) et 10/10 (gestes sur les cartes automatiques depuis la fiche) : absents,
    // empreinte inchangée pour les versions d'avant.
    habillage: empreinte(JSON.stringify({ passages, bruitages: reglages.son.bruitages, ...(reglages.cartesAutoRetirees.length ? { cartesAutoRetirees: reglages.cartesAutoRetirees } : {}), ...(reglages.correctionsSousTitres.length ? { correctionsSousTitres: reglages.correctionsSousTitres } : {}), ...(reglages.cartesAuto.length ? { cartesAuto: reglages.cartesAuto } : {}), ...(reglages.sousTitres ? { sousTitres: reglages.sousTitres } : {}) })),
    ...(style ? { style: signatureStyle(style) } : {}),
    // Ni bruitages (posés au mixage), ni numéro de style, ni heure, ni clé de fichier.
    ...((marque) => (marque ? { animation: empreinte(JSON.stringify([marque, lireRetouches(entrees), facecam.passages.map((p) => [arrondi(p.debutSec), arrondi(p.finSec)]), ...capturesSignees(marque, entrees), ...ecartesSignes(entrees)])) } : {}))(marqueAnimation(entrees)),
    ...(qualiteDe({ entrees: entrees ?? {} }) === "apercu" ? { qualite: "apercu" as const } : {}),
  };
}

/** D-10 : les captures validées, marque allumée seulement ; aucune : rien, l'empreinte d'avant est gardée. */
function capturesSignees(marque: { captures?: 1 }, entrees: Record<string, unknown> | undefined): string[][] {
  const ids = marque.captures ? lireCaptures(entrees?.facecamCaptures).map((c) => c.id) : [];
  return ids.length ? [ids.sort()] : [];
}

/** X-37 : les modèles refusés après un témoin ; aucun : rien, l'empreinte d'avant est gardée. */
function ecartesSignes(entrees: Record<string, unknown> | undefined): { ecartes: unknown[] }[] {
  const lus = entrees?.facecamAnimationEcartes;
  return Array.isArray(lus) && lus.length ? [{ ecartes: [...lus].sort() }] : [];
}

const memes = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Ce qu'il faut refaire entre deux versions. L'habillage est toujours refait (c'est lui qui donne la nouvelle vidéo) ;
 * le reste seulement si ce qui le décide a changé. Sans signature d'avant : tout.
 */
export function partiesARefaire(avant: SignatureMontage | undefined, apres: SignatureMontage, options?: { recalculCoupes?: boolean }): Set<PartieRefaite> {
  const r = new Set<PartieRefaite>(["habillage"]);
  if (!avant) return new Set<PartieRefaite>(["assemblage", "image", "son", "habillage"]);
  if (!memes(avant.coupes, apres.coupes) || !memes(avant.ouverture, apres.ouverture)) r.add("assemblage");
  // X-27 : l'image est refaite quand la version complète APPARAÎT, jamais quand elle disparaît.
  if (!memes(avant.image, apres.image) || avant.teinte !== apres.teinte || (apres.complete && !avant.complete)) r.add("image");
  if (!memes(avant.son, apres.son)) r.add("son");
  if ((avant.effetsRealistes ?? "") !== (apres.effetsRealistes ?? "")) r.add("effets");
  if ((avant.zooms ?? "") !== (apres.zooms ?? "")) r.add("plans");
  // Style : une partie absente d'un côté compte comme changée.
  for (const [partie, refaites] of Object.entries(REFAIT_PAR_PARTIE)) {
    // A-11b : avec la marque, changer le niveau ne refait que l'animation, pas les plans ni la piste montée.
    if (avant.style?.[partie] !== apres.style?.[partie]) (partie === "animation" && apres.animation ? (["animation"] as const) : refaites).forEach((p) => r.add(p));
  }
  // A-11c : réglage allumé seulement, la liste des coupes est recalculée (en plus de l'assemblage).
  if (options?.recalculCoupes && avant.style?.coupes !== apres.style?.coupes) r.add("coupes");
  if (apres.animation) {
    // Une reprise sans empreinte (d'avant) n'est pas refaite pour elle-même.
    const changee = avant.animation !== undefined && avant.animation !== apres.animation;
    if (changee || (["assemblage", "coupes", "image", "son", "plans", "effets"] as const).some((p) => r.has(p))) r.add("animation");
  }
  return r;
}

/** Passages gardés de la prise, d'après les coupes en vigueur ; la phrase d'ouverture, si la liste en porte une, devant. */
export function gardesDepuisCoupes(coupes: CoupesMontage, dureeSec: number): Intervalle[] {
  const gardes: Intervalle[] = [];
  let t = 0;
  for (const c of [...coupes].sort((a, b) => a.debutSec - b.debutSec)) {
    if (c.debutSec > t + 1e-6) gardes.push({ debutSec: t, finSec: Math.min(c.debutSec, dureeSec) });
    t = Math.max(t, c.finSec);
  }
  if (dureeSec > t + 1e-6) gardes.push({ debutSec: t, finSec: dureeSec });
  return reordonner(gardes.filter((g) => g.finSec > g.debutSec + 1e-6), coupes.ouverture);
}

/** Lit la reprise rangée dans un projet de montage (absente, d'un autre moteur ou d'un autre format : null). */
export function lireReprise(projetMontage: Record<string, unknown> | undefined): RepriseChaine | null {
  const r = (projetMontage as { moteur?: string; reprise?: RepriseChaine } | undefined) ?? undefined;
  if (r?.moteur !== "montage-facecam" || !r.reprise || r.reprise.version !== VERSION_REPRISE) return null;
  // GV-N2 : une ancienne reprise sans mots colorés les retrouve dans la reprise des formats (même liste figée).
  if (!r.reprise.motsImportants) {
    const emphase = (projetMontage as { repriseFormats?: { habillage?: { emphase?: string[] } } }).repriseFormats?.habillage?.emphase;
    if (emphase?.length) return { ...r.reprise, motsImportants: { source: "script", emphase: [...emphase] } };
  }
  return r.reprise;
}

/**
 * Reprise d'une chaîne finie : clés R2 et petits résultats seulement. Les mots de la transcription en ligne sont
 * retirés dès qu'ils sont sur R2 (le projet de montage reste petit).
 */
export function repriseDeLaChaine(etat: EtatChaine, signature: SignatureMontage, dureeSec: number): RepriseChaine {
  const reprise = repriseBrute(etat, signature, dureeSec);
  return etat.apercu ? sansApercu(reprise, etat) : reprise;
}

/**
 * X-22c : la reprise d'un aperçu n'emporte rien de fabriqué en aperçu : tout travail qui nomme un fichier d'aperçu part
 * (la version suivante le refait en grand), comme les mots calés sur sa piste, la transcription recalée, les cartes
 * rangées sous un nom d'aperçu et la sortie d'une animation qui reste à rendre.
 */
function sansApercu(r: RepriseChaine, etat: EtatChaine): RepriseChaine {
  const travaux = Object.fromEntries(Object.entries(r.travaux).filter(([, t]) => !t.apercu && !JSON.stringify(t).includes(`/${PREFIXE_APERCU}`))) as RepriseChaine["travaux"];
  const { mots, coupes, animation, ...reste } = r;
  const { transcriptionCle, ...coupesSansCle } = coupes ?? {};
  let gardee = animation;
  if (animation && etat.animation?.statut !== "fait") {
    const { sortie: _s, formats, ...bloc } = animation;
    void _s;
    gardee = { ...bloc, ...(formats ? { formats: Object.fromEntries(Object.entries(formats).map(([ratio, f]) => [ratio, { ...f, sortie: undefined }])) as typeof formats } : {}) };
  }
  return {
    ...reste,
    signature: { ...r.signature, qualite: "apercu" },
    travaux,
    ...(coupes ? { coupes: (estCleApercu(transcriptionCle) ? coupesSansCle : coupes) as NonNullable<RepriseChaine["coupes"]> } : {}),
    ...(mots && !estCleApercu(mots.cle) && travaux.cadrage ? { mots } : {}),
    ...(gardee ? { animation: gardee } : {}),
    cartes: r.cartes.filter((c) => !c.cle.includes(`/${PREFIXE_APERCU}`)),
  };
}

function repriseBrute(etat: EtatChaine, signature: SignatureMontage, dureeSec: number): RepriseChaine {
  const travaux: RepriseChaine["travaux"] = {};
  for (const [nom, t] of Object.entries(etat.travaux) as [CleTravailChaine, SuiviTravail][]) {
    // B-16, B-17 : la réécoute et la mesure de synchro portent sur UNE vidéo finie : jamais reprises.
    if (t?.statut !== "termine" || nom === "reecoute" || nom === "synchro-livree") continue;
    const resultat = { ...(t.resultat ?? {}) };
    if (nom === "transcrire" && resultat.transcriptionCle) delete resultat.mots;
    travaux[nom] = { ...t, resultat };
  }
  const cartes = (etat.habillage?.cartes ?? []).filter((c) => c.statut === "faite").map((c) => ({ empreinte: empreinte(JSON.stringify(c.demande.parametres)), cle: c.demande.sortie.cle }));
  return {
    version: VERSION_REPRISE,
    signature,
    travaux,
    ...(etat.coupes ? { coupes: etat.coupes } : {}),
    ...(etat.cadence ? { cadence: etat.cadence } : {}),
    ...(etat.plans ? { plans: etat.plans } : {}),
    ...(etat.mots?.statut === "fait" ? { mots: etat.mots } : {}),
    ...(etat.decor ? { decor: etat.decor } : {}),
    ...(etat.declinaisons ? { declinaisons: declinaisonsSansHabillage(etat.declinaisons) } : {}),
    ...(etat.multicamera ? { multicamera: etat.multicamera } : {}),
    ...(etat.animation?.bloc ? { animation: animationGardee(etat.animation) } : {}),
    ...(etat.reecoute && etat.reecoute.statut !== "en-cours" ? { reecoute: sansPremiere(etat.reecoute) } : {}),
    ...(etat.controleRaccords ? { controleRaccords: true as const } : {}),
    ...(etat.habillage && !etat.habillage.abandonne && etat.habillage.motsImportants ? { motsImportants: { source: etat.habillage.motsImportants.source, emphase: etat.habillage.motsImportants.emphase ?? [] } } : {}),
    cartes: [...(etat.cartesReprises ?? []), ...cartes].filter((c, i, l) => l.findIndex((x) => x.empreinte === c.empreinte) === i).slice(-60),
    dureeSec,
  };
}

/**
 * Lot I : effets spéciaux des passages en vigueur (le monteur n'est pas rappelé) ; ils sont rendus de nouveau par
 * l'habillage, seul refait quand seul un effet change (son empreinte est dans `habillage`).
 */
export function effetsDesEntrees(entrees: Record<string, unknown> | undefined): { effets?: EntreesFacecam["passages"] } {
  const effets = lireEntreesFacecam(entrees ?? {}).passages.filter((p) => !!passageEffetSpecial(p));
  return effets.length ? { effets } : {};
}

/**
 * État de départ de la chaîne pour une retouche : ce qui reste valable est repris tel quel, ce qui doit être refait est
 * retiré (la chaîne le refait au tour suivant). Le monteur n'est JAMAIS rappelé (ses passages sont déjà dans les
 * entrées) : `monteur` est posé d'office avec les cartes des passages.
 */
export function etatPourRetouche(reprise: RepriseChaine, commande: Pick<CommandeFabrication, "entrees">, parties: Set<PartieRefaite>, cartes: NonNullable<EtatChaine["monteur"]>["cartes"]): EtatChaine {
  const travaux: EtatChaine["travaux"] = structuredClone(reprise.travaux);
  const etat: EtatChaine = {
    version: "chaine-facecam-1",
    travaux,
    ...(reprise.coupes ? { coupes: structuredClone(reprise.coupes) } : {}),
    // C-15b : « image » refaite (le choix de cadence a pu changer) : décidée de nouveau ; sinon, celle de la version.
    ...(parties.has("image") ? { cadenceARevoir: true as const } : reprise.cadence ? { cadence: reprise.cadence } : {}),
    ...(reprise.plans ? { plans: structuredClone(reprise.plans) } : {}),
    ...(reprise.mots ? { mots: { ...reprise.mots } } : {}),
    ...(reprise.decor ? { decor: structuredClone(reprise.decor) } : {}),
    ...(reprise.declinaisons ? { declinaisons: declinaisonsSansHabillage(structuredClone(reprise.declinaisons)) } : {}),
    // Mission H : la piste multicaméra suit la piste montée ; refaite seulement si celle-ci l'est (voir plus bas).
    ...(reprise.multicamera && !parties.has("assemblage") && !parties.has("image") && !parties.has("son") ? { multicamera: structuredClone(reprise.multicamera) } : {}),
    monteur: { statut: "fait", cartes, ...effetsDesEntrees(commande.entrees) },
    ...(reprise.motsImportants ? { emphaseValidee: [...reprise.motsImportants.emphase] } : {}),
    sauts: [],
    cartesReprises: reprise.cartes,
    ...(reprise.controleRaccords && !parties.has("son") ? { controleRaccords: true as const } : {}),
    ...(reprise.reecoute && !parties.has("son") && !parties.has("assemblage") ? { reecoute: structuredClone(reprise.reecoute) } : {}),
  };
  const entrees = (commande.entrees ?? {}) as Record<string, unknown>;
  // A-10a : le bloc gardé repart, sans jamais rappeler Claude. Commande sans marque : rien.
  if (marqueAnimation(entrees)) {
    // X-37 : sans choix gardé par la version, celui que le témoin a montré ; en témoin, rien n'est repris tel quel.
    const montre = (entrees.facecamChoixTemoin ?? null) as RepriseChaine["animation"] | null;
    const { formats: formatsGardes, ...deLaReprise } = structuredClone(reprise.animation?.bloc || !montre ? (reprise.animation ?? {}) : montre);
    const temoin = temoinDe(commande) !== null;
    const formats = temoin ? undefined : formatsGardes;
    const gardee = temoin ? { ...deLaReprise, sortie: undefined } : deLaReprise;
    // Les formats repartent aussi ; une sortie identique est reprise telle quelle.
    const aRendre = Object.fromEntries(Object.entries(formats ?? {}).map(([r, f]) => [r, { statut: "a-rendre" as const, essais: {}, ...(f.sortie ? { sortie: f.sortie } : {}) }]));
    if (!parties.has("animation") && gardee.sortie) etat.animation = { ...gardee, ...(formats ? { formats } : {}), statut: "fait", essais: {}, sansAppel: true };
    else etat.animation = { ...gardee, ...(formats ? { formats: aRendre } : {}), statut: "a-rendre", essais: {}, sansAppel: true };
    // Bloc gardé illisible : refait par les règles, sans frais.
    if (etat.animation.bloc && !lireBlocAnimation(etat.animation.bloc)) {
      delete etat.animation.bloc;
      etat.animation.statut = "a-rendre";
      etat.animation.phrase = "Les animations d'avant n'ont pas pu être relues : elles sont refaites simplement, sans frais.";
    }
  }
  const controles = (travaux.cadrage?.resultat as { controles?: { version?: number } } | undefined)?.controles;
  if (travaux.cadrage && (controles?.version ?? 1) < VERSION_CONTROLES) delete travaux.cadrage;
  if (parties.has("assemblage")) {
    // Les coupes du studio sont reprises (mêmes identifiants) ; seuls les passages gardés changent.
    const facecam = lireEntreesFacecam(entrees);
    const reglages = lireReglagesMonteur(entrees);
    const duree = reprise.coupes?.dureeSourceSec ?? Math.max(0, ...facecam.coupes.auto.map((c) => c.finSec));
    // GV2-33 : les coupes demandées sont recalées sur les blancs avant de calculer les gardes (`coupesActives` seule entre dans la signature).
    const motsPrise = (reprise.coupes?.motsPrise ?? (reprise.travaux.transcrire?.resultat as { mots?: MotHorodate[] } | undefined)?.mots ?? []) as MotHorodate[];
    const actives = coupesActives(facecam, recalerCoupesDemandees(reglages.coupesDemandees, appliquerRecalages(motsPrise, reprise.coupes?.recalages)));
    if (etat.coupes) {
      const gardes = gardesDepuisCoupes(actives, etat.coupes.dureeSourceSec);
      etat.coupes = {
        ...etat.coupes,
        gardes,
        dureeSortieSec: +gardes.reduce((s, g) => s + g.finSec - g.debutSec, 0).toFixed(3),
        resume: resumerCoupes(facecam, duree, reglages.coupesDemandees).phrase,
      };
      // GV2-14 : le texte des sous-titres suit les passages gardés (les mots sont recalés dessus juste après).
      if (etat.coupes.mode === "texte") etat.coupes.texteMonte = texteMonteDesGardes(etat.coupes, gardes);
    }
    delete etat.plans;
    delete etat.mots;
    delete travaux.son;
    delete travaux.cadrage;
    // La passe image est gardée si sa bande couvre encore les nouveaux cadres (vérifié une fois les plans refaits).
    etat.verifierBande = true;
    // Formats (lot F1) : refaits depuis les nouveaux plans du 9:16.
    delete etat.declinaisons;
  }
  // A-11c : les anciennes coupes restent jusqu'au résultat (repli gratuit si le recalcul n'aboutit pas).
  if (parties.has("coupes")) {
    const empreinteAvant = reprise.signature.style?.coupes;
    etat.recalcul = { statut: "a-faire", ...(empreinteAvant ? { empreinteAvant } : {}) };
  }
  if (parties.has("image")) {
    delete travaux.passe;
    delete travaux.cadrage;
    // Le décor appliqué partait de l'ancienne image : il est refait (option toujours décidée au lancement).
    if (etat.decor?.statut === "applique") delete etat.decor;
  }
  if (parties.has("son")) {
    delete travaux.son;
    delete travaux.cadrage;
  }
  // V6 : un zoom ajouté ou retiré : les plans sont refaits, puis la piste montée (la passe est gardée si sa bande
  // couvre encore les cadres).
  if (parties.has("plans") && !parties.has("assemblage")) {
    delete etat.plans;
    delete travaux.cadrage;
    etat.verifierBande = true;
    delete etat.declinaisons;
  }
  // Lot K : un effet réaliste ajouté, déplacé ou retiré : la piste montée est refaite (ses morceaux changent).
  if (parties.has("effets")) delete travaux.cadrage;
  // Formats (lot F1) : leurs pistes pré-cadrées repartent dès que l'image ou le son change (les plans restent).
  if ((parties.has("image") || parties.has("son")) && etat.declinaisons) {
    etat.declinaisons.cadrages = {};
    delete etat.declinaisons.passeLarge;
    delete etat.declinaisons.bandeLarge;
  }
  return etat;
}

/**
 * Étapes montrées pendant la retouche, avec un temps estimé réaliste (mesures du lot B et C : passe image ≈ 9 fois la
 * durée, son ≈ 0,5 fois, piste montée ≈ 1 fois, une carte ≈ 3,5 min, composition finale ≈ 1,5 fois + 1 min) : il
 * donne « Prête vers 14 h 35 ».
 */
export function etapesRetouche(parties: Set<PartieRefaite>, dureeSec: number, cartesARendre: number, reecoute = false): DefinitionEtapeMoteur[] {
  const d = Math.max(10, dureeSec);
  const e: DefinitionEtapeMoteur[] = [];
  const precedentes = () => e.map((x) => x.cle);
  if (parties.has("assemblage")) e.push({ cle: "coupes", nom: "Les coupes", icone: "ciseaux", dependDe: [], dureeEstimeeSec: 2 });
  if (parties.has("assemblage") || parties.has("son")) e.push({ cle: "son", nom: "Le son", icone: "son", dependDe: precedentes(), dureeEstimeeSec: Math.round(0.5 * d + 20) });
  if (parties.has("image")) e.push({ cle: "etalonnage", nom: "L'image", icone: "contraste", dependDe: [], dureeEstimeeSec: Math.round(9 * d + 30) });
  if (parties.has("assemblage") || parties.has("image") || parties.has("son") || parties.has("effets") || parties.has("plans")) e.push({ cle: "montage", nom: "Le montage", icone: "ciseaux", dependDe: precedentes(), dureeEstimeeSec: Math.round(1 * d + 20) });
  // A-11b : durée provisoire (aucune mesure) : deux fois la vidéo, plus une minute.
  if (parties.has("animation")) e.push({ cle: "animations", nom: "Les animations", icone: "image", dependDe: precedentes(), dureeEstimeeSec: Math.round(2 * d + 60) });
  e.push({ cle: "sous-titres", nom: "Les sous-titres et cartes", icone: "sous-titres", dependDe: precedentes(), dureeEstimeeSec: 15 + 210 * Math.max(0, cartesARendre) });
  e.push({ cle: "export", nom: "La vidéo finale", icone: "telecharger", dependDe: ["sous-titres"], dureeEstimeeSec: Math.round(1.5 * d + 60) });
  if (reecoute && (parties.has("assemblage") || parties.has("son"))) e.push({ cle: "reecoute", nom: "La réécoute", icone: "oeil", dependDe: ["export"], dureeEstimeeSec: Math.round(0.5 * d + 20) });
  return e;
}

/** Ce qu'une version garde de son animation. */
function animationGardee(a: EtatAnimation): NonNullable<RepriseChaine["animation"]> {
  const { bloc, reserve, pisteCle, sortie, posees, gardes, motsCle, demandees, formats, rejouees, retirees, phrasesCaptures } = a;
  return { bloc, ...(reserve ? { reserve } : {}), ...(pisteCle ? { pisteCle } : {}), ...(sortie ? { sortie } : {}), ...(posees ? { posees } : {}), ...(gardes ? { gardes } : {}), ...(motsCle ? { motsCle } : {}), ...(demandees !== undefined ? { demandees } : {}), ...(formats ? { formats } : {}), ...(rejouees ? { rejouees } : {}), ...(retirees ? { retirees } : {}), ...(phrasesCaptures ? { phrasesCaptures } : {}) };
}

function sansPremiere(r: NonNullable<EtatChaine["reecoute"]>): NonNullable<EtatChaine["reecoute"]> {
  const { premiere: _premiere, ...reste } = r;
  void _premiere;
  return reste;
}

/** Les formats sans leur habillage (toujours refait par une retouche) ni leurs échecs. */
function declinaisonsSansHabillage(d: NonNullable<EtatChaine["declinaisons"]>): NonNullable<EtatChaine["declinaisons"]> {
  const { habillages: _h, cartes: _c, entreeHabillage: _e, repriseHabillage: _r, rates: _x, ...reste } = d;
  void _h;
  void _c;
  void _e;
  void _r;
  void _x;
  return reste;
}

/**
 * GV2-14 : le texte des sous-titres d'après les passages gardés COURANTS, quand l'état garde les phrases et les mots de
 * la prise ; sinon (ancien état) le `texteMonte` figé, comme avant.
 */
export function texteMonteDesGardes(coupes: NonNullable<EtatChaine["coupes"]>, gardes: Intervalle[]): string | undefined {
  if (coupes.mode !== "texte" || !coupes.phrases || !coupes.motsPrise) return coupes.texteMonte;
  return texteSousTitresGardes({ phrases: coupes.phrases, gardes, consignes: coupes.consignes, recalages: coupes.recalages }, coupes.motsPrise, gardes);
}
