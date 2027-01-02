/**
 * LES ANIMATIONS DANS LA VIDÉO VERTICALE (fiche A-10a) : le plan est fait UNE fois, écrit dans l'état avant tout rendu,
 * puis rendu sur la piste montée. Tout suit la marque `entrees.facecamAnimation` figée dans la commande : absente, rien
 * d'ici ne s'exécute. Une animation ratée n'arrête jamais la vidéo.
 */
import { MODELE_SCENE } from "@/domaine/scene-inventee";
import type { BlocAnimation, MotMonte, PlaquetteAncree } from "@/domaine/facecam-animation";
import { recaler, versTemps } from "@/domaine/facecam-animation";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { Intervalle } from "@/briques/coupes";
import { nombrePermis } from "@/briques/dosage-motion/budgets";
import type { RatioDeclinaison, RatioFacecam } from "@/briques/formats-facecam/ratios";
import { ficheV4 } from "../montage-facecam-animee/realisateur/catalogue-v4";
import { aAplat, geometrieAnimation } from "./geometrie-animation";
import type { OutilsMontage } from "@/briques/composition/montage";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { niveauDeLaCommande } from "@/domaine/facecam-style/niveau-animation";
import type { CommandeFabrication, MotHorodate, SegmentSousTitres } from "@/domaine/types";
import { ErreurRendu } from "@/fournisseurs/rendu/client";
import type { VeilleRendu } from "@/fournisseurs/rendu/garde";
import type { DemandeRendu, EtatRendu } from "@/fournisseurs/types";
import type { DependancesRealisateur, ReponseRealisateur } from "../montage-facecam-animee/realisateur";
import { entreeRealisateurDepuis } from "../montage-facecam-animee/realisateur/entree-depuis";
import type { HistoriqueVideo } from "../montage-facecam-animee/realisateur/regles";
import { lignesSousPlaquettes, motsAvecPrise } from "./animation-pure";
import { MARGE_TEMOIN_SEC, plaquetteTemoin, remplacerModele } from "./animation-temoin";
import { temoinDe } from "./qualite-rendu";
import { positionSousTitresFormat } from "@/briques/formats-facecam/sous-titres";
import { appliquerRetouches, lireRetouches, RESERVE_MAX } from "./animation-retouches";
import { choisirRepli, PHRASES_REPLI, type CauseRepli, type NiveauAnime } from "./animation-replis";
import { choisirAnimations } from "./choix-animations";
import { cadreCapture, MODELE_CAPTURE, phrasesBilanCaptures, plaquettesCaptures } from "./captures-animation";
import type { CaptureFacecam } from "@/domaine/captures-facecam";
import { demandeAnimation } from "./demande-animation";
import type { phraseBruitages } from "./effets-chaine";
import { pisteAnimable, sourceDeLaPasse } from "./piste-animable";
import { lireCarteGardee } from "./reprise";
import type { ContexteChaine, DependancesChaine, EtatChaine } from "./chaine";

export interface MarqueAnimation {
  etape: 1;
  mouvementUni?: 1;
  /** D-08. */
  incrustation?: 1;
  /** D-10. */
  captures?: 1;
}

export interface EtatAnimation {
  statut: "a-rendre" | "soumis" | "attente" | "fait" | "sans";
  bloc?: BlocAnimation;
  /** D-06 : la première réponse payée, rangée avant le second appel ; ôtée dès que le bloc est écrit. */
  premiere?: ReponseRealisateur;
  /** Plaquettes acceptées mais hors budget : « plus d'animations » y puise sans rien payer. */
  reserve?: PlaquetteAncree[];
  pisteCle?: string;
  essais: Partial<Record<CauseRepli, number>>;
  /** ISO : fin de l'attente (A-10c). */
  repriseLe?: string;
  idRendu?: string;
  demande?: DemandeRendu;
  veille?: VeilleRendu;
  /** `empreinte` : ce qui a été demandé au rendu ; identique sur la même piste = sortie reprise telle quelle. */
  sortie?: { fichierCle: string; sonDeLaPiste: boolean; mesures?: Record<string, number>; empreinte?: string };
  /** Instants des plaquettes demandées au rendu (temps du montage) : ligne des sous-titres et contrôle des couleurs. */
  posees?: Pick<ElementV4Plan, "id" | "debut" | "fin">[];
  /** Nombre de retouches de la commande déjà jouées sur le bloc : jamais rejouées (leurs numéros de mots vieillissent). */
  rejouees?: number;
  /** Les plaquettes retirées par la personne : « remets-la » les retrouve. */
  retirees?: PlaquetteAncree[];
  /** Passages gardés et mots du montage pour lequel le bloc est accroché : s'ils changent, le bloc est recalé. */
  gardes?: Intervalle[];
  motsCle?: string;
  /** Retouche : Claude n'est jamais rappelé (un plan qui manque est fait par les règles). */
  sansAppel?: true;
  /** A-10b : le 4:5, le carré et le 16:9, chacun son rendu et sa panne. */
  formats?: Partial<Record<RatioDeclinaison, AnimationDuFormat>>;
  /** Nombre de plaquettes que le plan demandait, avant budget (journal). */
  demandees?: number;
  cause?: CauseRepli;
  phrase?: string;
  /** D-10 : les lignes du bilan des captures, écrites au plan. */
  phrasesCaptures?: string[];
  /** D-11 : les sons posés au mixage du 9:16, pour le bilan. */
  bruitages?: Parameters<typeof phraseBruitages>[0];
}

export interface AnimationDuFormat {
  statut: "a-rendre" | "soumis" | "attente" | "fait" | "sans";
  idRendu?: string;
  repriseLe?: string;
  essais: Partial<Record<CauseRepli, number>>;
  demande?: DemandeRendu;
  veille?: VeilleRendu;
  /** D-08 : les fenêtres et pleins cadres y sont admis. */
  pleinEcran?: 1;
  /** Plaquettes posées dans ce format, et celles retirées parce qu'il ne les montre pas. */
  gardees?: number;
  retirees?: number;
  posees?: EtatAnimation["posees"];
  sortie?: EtatAnimation["sortie"];
  cause?: CauseRepli;
  phrase?: string;
}

declare module "./chaine" {
  interface EtatChaine {
    animation?: EtatAnimation;
  }
}

/** Ce que le service branche (`services/animation-facecam.ts`). Absent : l'étape est sautée. */
export interface ServicesAnimation {
  appeler?: DependancesRealisateur["appeler"];
  historique?: () => Promise<HistoriqueVideo[]>;
  /** D-06 : les noms des personnages du studio, qu'un titre n'affiche pas. */
  nomsInterdits?: () => Promise<string[]>;
  /** D-10 : les captures validées de la vidéo ; vide si le rendu ne sait pas les recevoir. */
  captures?: () => Promise<(CaptureFacecam & { cle: string })[]>;
  /** A-10b : le conteneur de rendu sait-il les autres formats ? Absent : oui. */
  formats?: () => Promise<boolean>;
  /** D-08 : sait-il poser les plaquettes qui cachent la personne hors 9:16 ? Absent : non. */
  pleinEcran?: () => Promise<boolean>;
}

export function marqueAnimation(entrees: Record<string, unknown> | undefined): MarqueAnimation | null {
  const m = entrees?.facecamAnimation as Partial<Record<keyof MarqueAnimation, unknown>> | undefined;
  if (m?.etape !== 1) return null;
  return { etape: 1, ...(m.mouvementUni === 1 ? { mouvementUni: 1 as const } : {}), ...(m.incrustation === 1 ? { incrustation: 1 as const } : {}), ...(m.captures === 1 ? { captures: 1 as const } : {}) };
}

const DUREE_MIN_SEC = 5;
const arrondi = (x: number) => Math.round(x * 1000) / 1000;
const identifiantRendu = (x: string) => x.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 200);

/** Passages où aucune plaquette ne se pose : cartes demandées au monteur et effets. */
export function passagesOccupes(etat: EtatChaine): Intervalle[] {
  return [...(etat.monteur?.cartes ?? []), ...(etat.monteur?.effets ?? [])].filter((p) => p.finSec > p.debutSec).map((p) => ({ debutSec: p.debutSec, finSec: p.finSec }));
}

export interface AppelAnimation {
  etat: EtatChaine;
  commande: CommandeFabrication;
  ctx: ContexteChaine;
  deps: DependancesChaine;
  mots: () => Promise<MotHorodate[]>;
  cle: (nom: string) => string;
  /** Mots du montage d'AVANT (retouche des coupes). Absent ou vide : le bloc n'est pas recalé. */
  motsAvant?: (motsCle: string | undefined, gardes: Intervalle[]) => Promise<MotHorodate[]>;
}

const clore = (a: EtatAnimation, cause: CauseRepli | undefined, phrase: string | undefined): EtatAnimation => {
  const { demande: _d, veille: _v, idRendu: _i, repriseLe: _r, sortie: _s, posees: _p, ...reste } = a;
  void _d;
  void _v;
  void _i;
  void _r;
  void _s;
  void _p;
  return { ...reste, statut: "sans", ...(cause ? { cause } : {}), ...(phrase ? { phrase } : {}) };
};

/** Le rendu a raté : on attend, ou la vidéo sort sans animation (A-10c). `null` n'est jamais rendu. */
function apresEchec(a: EtatAnimation, cause: CauseRepli, niveau: NiveauAnime, maintenant: number): { a: EtatAnimation; suite: "continuer" | "attendre" } {
  const faits = a.essais[cause] ?? 0;
  const repli = choisirRepli(cause, niveau, faits);
  const essais = { ...a.essais, [cause]: faits + 1 };
  const { demande: _d, veille: _v, idRendu: _i, ...reste } = a;
  void _d;
  void _v;
  void _i;
  if (repli.suite === "attendre") return { a: { ...reste, essais, statut: "attente", cause, phrase: repli.phrase, repriseLe: new Date(maintenant + repli.delaiSec * 1000).toISOString() }, suite: "attendre" };
  return { a: clore({ ...a, essais }, cause, repli.phrase), suite: "continuer" };
}

interface Rendu {
  statut: "a-rendre" | "soumis" | "attente" | "fait" | "sans";
  idRendu?: string;
  demande?: DemandeRendu;
  veille?: VeilleRendu;
}

/** Suivi d'un rendu d'animation ; un service muet est une panne réessayable. */
async function suivreAnimation(rendu: Rendu, outils: OutilsMontage): Promise<EtatRendu> {
  try {
    const carte = { demande: rendu.demande!, ...(rendu.veille ? { veille: rendu.veille } : {}) };
    const lu = await lireCarteGardee(outils.rendu(), carte, outils.garde);
    rendu.demande = carte.demande;
    if (carte.veille) rendu.veille = carte.veille;
    else delete rendu.veille;
    return lu as EtatRendu;
  } catch (e) {
    if (!(e instanceof ErreurRendu)) throw e;
    return { statut: "echec", erreur: e.erreur };
  }
}

const niveauAnime = (n: DosageMotion): NiveauAnime => (n === "aucun" ? "equilibre" : n);

/** La piste de cette prise peut-elle recevoir des animations (A-12) ? `null` : oui. */
function refusDeLaPiste(etat: EtatChaine): "couleurs-inconnues" | "sens" | null {
  const montage = etat.travaux.cadrage?.resultat as { largeur?: number; hauteur?: number } | undefined;
  const juge = pisteAnimable({ source: sourceDeLaPasse(etat.travaux.passe?.resultat), piste: { largeur: montage?.largeur, hauteur: montage?.hauteur }, ratio: "9:16" });
  return juge.ok ? null : juge.raison;
}

/** Le plan de la vidéo, une fois : les captures d'abord (D-10), puis Claude ou les règles (D-06). */
async function planifier(x: AppelAnimation, a: EtatAnimation, mots: MotHorodate[], dureeSec: number, niveau: NiveauAnime): Promise<EtatAnimation> {
  const { etat, commande, deps } = x;
  const style = commande.styles?.styleVerrouille ?? STYLE_NEUTRE;
  const marque = marqueAnimation(commande.entrees)!;
  const historique = await deps.animation?.historique?.().catch(() => []);
  const entree = entreeRealisateurDepuis(commande, mots, style, { dureeSec, piste: { src: a.pisteCle! }, ...(historique?.length ? { historique } : {}) });
  const credit = commande.plafondClaudeAtteint === true;
  const montes = motsAvecPrise(mots, etat.coupes!.gardes);
  const captures = marque.captures ? ((await deps.animation?.captures?.().catch(() => [])) ?? []) : [];
  const posees = captures.length ? plaquettesCaptures({ captures, mots: montes, dureeSec, occupes: passagesOccupes(etat) }) : null;
  const prises = posees ? versTemps({ version: 1, moteur: "plaquettes-v4", niveau, numeroStyle: style.numero, plaquettes: posees.plaquettes }, montes) : [];
  const depart = Date.now();
  const choix = await choisirAnimations({
    entree: { ...entree, ...(credit ? { plafondAtteint: true } : {}) },
    mots: montes,
    niveau,
    numeroStyle: style.numero,
    occupes: [...passagesOccupes(etat), ...prises.map((e) => ({ debutSec: e.debut, finSec: e.fin }))],
    // Une retouche ne rappelle jamais Claude.
    appeler: a.sansAppel ? undefined : deps.animation?.appeler,
    nomsInterdits: (await deps.animation?.nomsInterdits?.().catch(() => [])) ?? [],
    mouvementUni: marque.mouvementUni === 1,
    incrustation: marque.incrustation === 1,
    historique: historique?.map((h) => h.types),
    premiere: a.premiere,
    differerRenvoi: true,
  });
  // Le tour s'arrête là : l'état est écrit avec la réponse, un redémarrage ne repaie pas.
  if (choix.aRanger) return { ...a, premiere: choix.aRanger };
  // Jamais un mot dit ni une raison : des nombres et des codes.
  console.info(`[facecam] choix des animations ${commande.videoId} : niveau ${niveau}, ${choix.appels} appel(s), ${choix.bloc.plaquettes.length} posée(s), ${choix.reserve.length} en réserve, ${choix.retirees} retirée(s), fautes ${choix.fautes.join(" ") || "aucune"}, ${Date.now() - depart} ms`);
  const plaquettes = [...choix.bloc.plaquettes, ...(posees?.plaquettes ?? [])].sort((p, q) => p.motDebut - q.motDebut);
  const phrases = posees
    ? phrasesBilanCaptures({
        montrees: posees.plaquettes.length,
        absentes: posees.absentes,
        illisibles: captures.filter((c) => posees.lectures[`capture/${c.id}`] && cadreCapture(c).texteLisible === false).map((c) => c.id),
        noms: Object.fromEntries(captures.map((c) => [c.id, c.nom])),
      })
    : [];
  const { premiere: _premiere, ...rangee } = a;
  void _premiere;
  return {
    ...rangee,
    rejouees: 0,
    bloc: { ...choix.bloc, moteur: plaquettes.length ? "plaquettes-v4" : choix.bloc.moteur, plaquettes },
    reserve: choix.reserve.slice(0, RESERVE_MAX),
    demandees: plaquettes.length + choix.reserve.length + choix.retirees,
    gardes: etat.coupes!.gardes,
    ...(etat.mots?.cle ? { motsCle: etat.mots.cle } : {}),
    ...(phrases.length ? { phrasesCaptures: phrases } : {}),
    // Une retouche garde sa propre phrase : « Claude indisponible » n'y aurait pas de sens.
    ...(a.sansAppel || !choix.phrase ? {} : { cause: choix.cause, phrase: choix.phrase }),
  };
}

/**
 * D-10 : une capture retirée depuis le plan sort du bloc, et le bilan est recompté. Lecture en panne : bloc gardé (rien
 * ne part au rendu, et les places posées ne la comptent pas).
 */
async function sansCapturesRetirees(x: AppelAnimation, a: EtatAnimation): Promise<EtatAnimation> {
  const deCapture = (p: PlaquetteAncree) => (p.modele === MODELE_CAPTURE ? p.contenu.medias?.[0]?.replace(/^capture\//, "") : undefined);
  if (!marqueAnimation(x.commande.entrees)!.captures || !a.bloc!.plaquettes.some(deCapture)) return a;
  const captures = await x.deps.animation?.captures?.().catch(() => undefined);
  if (!captures) return a;
  const gardees = a.bloc!.plaquettes.filter((p) => !deCapture(p) || captures.some((c) => c.id === deCapture(p)));
  if (gardees.length === a.bloc!.plaquettes.length) return a;
  const montrees = gardees.flatMap((p) => captures.filter((c) => c.id === deCapture(p)));
  const phrases = [
    ...phrasesBilanCaptures({ montrees: montrees.length, absentes: [], illisibles: montrees.filter((c) => cadreCapture(c).texteLisible === false).map((c) => c.id), noms: Object.fromEntries(captures.map((c) => [c.id, c.nom])) }),
    // Les absentes du plan, telles quelles : seules les lignes des captures montrées sont recomptées.
    ...(a.phrasesCaptures ?? []).filter((l) => /retrouvé la phrase|pas de place/.test(l)),
  ];
  const { phrasesCaptures: _p, ...reste } = a;
  void _p;
  return { ...reste, bloc: { ...a.bloc!, plaquettes: gardees }, ...(phrases.length ? { phrasesCaptures: phrases } : {}) };
}

/** D-10 : les captures à joindre à la demande de rendu ; commande sans marque : rien. */
const capturesJointes = async (x: AppelAnimation) =>
  marqueAnimation(x.commande.entrees)!.captures ? { captures: (await x.deps.animation?.captures?.().catch(() => [])) ?? [] } : {};

/** D-10 : au niveau « Aucune », les captures de la personne ne sont pas montrées, et le bilan le dit. Sans marque ou sans capture : rien. */
async function phraseCapturesTues(x: AppelAnimation): Promise<string | undefined> {
  if (!marqueAnimation(x.commande.entrees)!.captures) return undefined;
  const n = (await x.deps.animation?.captures?.().catch(() => []))?.length ?? 0;
  return n ? `${n} capture${n > 1 ? "s non montrées" : " non montrée"} : les animations sont réglées sur « Aucune ».` : undefined;
}

/** A-10b : les plaquettes que ce format sait montrer. */
export function blocDuFormat(bloc: BlocAnimation, ratio: RatioDeclinaison, pleinEcran = false): BlocAnimation {
  const slots = geometrieAnimation(ratio, pleinEcran).slots;
  return {
    ...bloc,
    plaquettes: bloc.plaquettes.filter((p) => {
      const fiche = ficheV4(p.modele);
      return !!fiche && "slot" in fiche && slots.includes(fiche.slot) && ((fiche.slot !== "fenetre" && fiche.slot !== "plein-cadre") || aAplat(p.modele));
    }),
  };
}

/** Les mots sur lesquels le bloc est accroché : ceux d'avant si les coupes ont changé depuis, sinon ceux du montage. */
async function motsDuBloc(x: AppelAnimation, a: EtatAnimation, montes: MotMonte[]): Promise<MotMonte[]> {
  if (!a.gardes || JSON.stringify(a.gardes) === JSON.stringify(x.etat.coupes!.gardes)) return montes;
  const avant = (await x.motsAvant?.(a.motsCle, a.gardes).catch(() => [])) ?? [];
  return avant.length ? motsAvecPrise(avant, a.gardes) : montes;
}

/**
 * Les retouches neuves de la commande, jouées AVANT le recalage : elles ont été dites sur la version d'avant.
 * Un niveau demandé par une retouche l'emporte sur celui de la commande.
 */
function rejouer(a: EtatAnimation, mots: MotMonte[], commande: CommandeFabrication, niveauDemande: DosageMotion): EtatAnimation {
  const toutes = lireRetouches(commande.entrees);
  const neuves = toutes.slice(a.rejouees ?? 0);
  const retouches = toutes.some((r) => r.type === "niveau") ? neuves : [{ type: "niveau" as const, niveau: niveauDemande }, ...neuves];
  const r = appliquerRetouches({ bloc: a.bloc!, reserve: a.reserve ?? [], retouches, mots });
  if (r.ignorees.length) console.warn(`[facecam] animation ${commande.videoId} : retouches ignorées ${r.ignorees.map((i) => `${i.type}:${i.raison}`).join(", ")}`);
  const retirees = [...(a.retirees ?? []), ...a.bloc!.plaquettes.filter((p) => neuves.some((n) => n.type === "retirer" && n.id === p.id))];
  return { ...a, bloc: r.bloc, reserve: r.reserve, rejouees: toutes.length, ...(retirees.length ? { retirees: retirees.slice(-RESERVE_MAX) } : {}), ...(r.phrase ? { phrase: r.phrase } : {}) };
}

/** X-37 : les modèles refusés après un témoin (`entrees.facecamAnimationEcartes`) sont remplacés par la réserve, ou retirés. */
function sansEcartes(a: EtatAnimation, commande: CommandeFabrication): EtatAnimation {
  const lus = (commande.entrees as { facecamAnimationEcartes?: unknown } | undefined)?.facecamAnimationEcartes;
  const ecartes = Array.isArray(lus) ? lus.filter((x): x is string => typeof x === "string") : [];
  if (!a.bloc?.plaquettes.some((p) => ecartes.includes(p.modele))) return a;
  const bloc = remplacerModele(a.bloc, { ecartes, reserve: a.reserve ?? [] });
  // Une animation sortie de la réserve n'y reste pas : elle ne serait pas proposée deux fois.
  const posee = (r: PlaquetteAncree) => bloc.plaquettes.some((p) => p.modele === r.modele && p.motDebut === r.motDebut && p.motFin === r.motFin);
  return { ...a, bloc, reserve: (a.reserve ?? []).filter((r) => !posee(r)) };
}

/** Coupes changées depuis le plan : chaque plaquette suit son mot, celles dont le mot n'existe plus partent. */
async function recalerSurLeMontage(x: AppelAnimation, a: EtatAnimation, montes: MotMonte[]): Promise<EtatAnimation> {
  const gardes = x.etat.coupes!.gardes;
  if (!a.bloc || !a.gardes || JSON.stringify(a.gardes) === JSON.stringify(gardes)) return a;
  const avant = (await x.motsAvant?.(a.motsCle, a.gardes).catch(() => [])) ?? [];
  if (!avant.length) return a;
  const anciens = motsAvecPrise(avant, a.gardes);
  return {
    ...a,
    bloc: recaler(a.bloc, anciens, montes).bloc,
    reserve: recaler({ ...a.bloc, plaquettes: a.reserve ?? [] }, anciens, montes).bloc.plaquettes,
    gardes,
    ...(x.etat.mots?.cle ? { motsCle: x.etat.mots.cle } : {}),
  };
}

/** Le rendu d'animation demande au moins cette durée de piste : le témoin est élargi d'autant. */
const TEMOIN_MIN_SEC = 5;

/**
 * X-37 : avant tout cadrage, le choix des animations (une fois, écrit dans l'état) puis le passage, sur la vidéo montée,
 * de celle que le témoin montrera. `null` : rien à montrer. « attendre » : le tour s'arrête là.
 */
export async function preparerTemoin(x: AppelAnimation): Promise<"attendre" | { debutSec: number; finSec: number } | null> {
  const { etat, commande } = x;
  const temoin = temoinDe(commande);
  const niveauDemande = niveauDeLaCommande(commande);
  if (!temoin || !marqueAnimation(commande.entrees) || !etat.coupes || etat.cadence !== 30 || niveauDemande === "aucun") return null;
  const mots = await x.mots();
  const dureeSec = etat.coupes.dureeSortieSec;
  if (!mots.length || dureeSec < DUREE_MIN_SEC) return null;
  let a: EtatAnimation = etat.animation ?? { statut: "a-rendre", essais: {} };
  if (!a.bloc) {
    a = await planifier(x, { ...a, statut: "a-rendre", pisteCle: x.cle("montage.mov") }, mots, dureeSec, niveauAnime(niveauDemande));
    etat.animation = a;
    return "attendre";
  }
  const montes = motsAvecPrise(mots, etat.coupes.gardes);
  const joue = await recalerSurLeMontage(x, rejouer(a, await motsDuBloc(x, a, montes), commande, niveauDemande), montes);
  if (joue.bloc!.niveau === "aucun") return null;
  const seule = plaquetteTemoin(joue.bloc!, joue.reserve ?? [], temoin.modelesEcartes);
  const posee = seule ? versTemps({ ...joue.bloc!, plaquettes: [seule] }, montes)[0] : undefined;
  if (!posee) return null;
  const debut = Math.max(0, posee.debut - MARGE_TEMOIN_SEC);
  return { debutSec: posee.debut, finSec: Math.max(posee.fin, debut + TEMOIN_MIN_SEC - MARGE_TEMOIN_SEC) };
}

/**
 * Un tour de l'étape « Les animations ». « attendre » : le tour de la chaîne s'arrête là. Écrit `etat.animation`.
 */
export async function avancerAnimation(x: AppelAnimation): Promise<"continuer" | "attendre"> {
  const { etat, commande, deps } = x;
  if (!marqueAnimation(commande.entrees) || !etat.coupes) return "continuer";
  let a: EtatAnimation = etat.animation ?? { statut: "a-rendre", essais: {} };
  if (a.statut === "fait" || a.statut === "sans") return "continuer";
  const maintenant = deps.maintenant?.() ?? Date.now();
  if (a.statut === "attente" && a.repriseLe && maintenant < Date.parse(a.repriseLe)) return "attendre";
  const finir = (suite: EtatAnimation, rendu: "continuer" | "attendre" = "continuer") => ((etat.animation = suite), rendu);
  const niveauDemande = niveauDeLaCommande(commande);
  const niveau = niveauAnime(niveauDemande);

  if (a.statut === "soumis") {
    const outils = deps.habillage;
    if (!outils) return finir(clore(a, "rendu-impossible", PHRASES_REPLI.renduImpossible));
    const lu = await suivreAnimation(a, outils);
    if (lu.statut === "termine") {
      const fichierCle = lu.sortieCle;
      const empreinte = JSON.stringify(a.demande!.parametres);
      const { demande: _d, veille: _v, repriseLe: _r, ...reste } = a;
      void _d;
      void _v;
      void _r;
      console.info(`[facecam] animation ${commande.videoId} : ${a.posees?.length ?? 0} plaquettes sur ${a.demandees ?? 0} demandées`);
      return finir({ ...reste, statut: "fait", sortie: { fichierCle, sonDeLaPiste: lu.mesures?.sonDeLaPiste !== 0, ...(lu.mesures ? { mesures: lu.mesures } : {}), empreinte } });
    }
    if (lu.statut === "echec") {
      const suite = apresEchec(a, lu.erreur.reessayable ? "service-en-panne" : "rendu-impossible", niveau, maintenant);
      console.warn(`[facecam] animation ${commande.videoId} : rendu en échec (${suite.a.cause})`);
      return finir(suite.a, suite.suite);
    }
    if (lu.statut === "inconnu") {
      // Conteneur redémarré : la même demande, sans consommer d'essai.
      try {
        await outils.rendu().soumettre(a.demande!);
      } catch (e) {
        if (!(e instanceof ErreurRendu)) throw e;
        const suite = apresEchec(a, e.erreur.reessayable ? "service-en-panne" : "rendu-impossible", niveau, maintenant);
        return finir(suite.a, suite.suite);
      }
    }
    return finir(a, "attendre");
  }

  // Quand ne rien faire : décidé une fois, une seule phrase, aucun appel.
  if (niveauDemande === "aucun") return finir(clore(a, undefined, await phraseCapturesTues(x)));
  if (etat.cadence !== 30) return finir(clore(a, "cadence", PHRASES_REPLI.cadence));
  const refus = refusDeLaPiste(etat);
  if (refus) return finir(clore(a, refus, choisirRepli(refus, niveau, 0).phrase));
  if ((commande.entrees as { facecamMulticamera?: unknown } | undefined)?.facecamMulticamera === true) return finir(clore(a, "rendu-impossible", PHRASES_REPLI.renduImpossible));
  const outils = deps.habillage;
  if (!outils || !deps.animation) return finir(clore(a, "rendu-impossible", PHRASES_REPLI.renduImpossible));
  const montage = etat.travaux.cadrage?.resultat as { fichierCle?: string; dureeSec?: number } | undefined;
  const pisteCle = montage?.fichierCle ?? x.cle("montage.mov");
  const dureeSec = Number(montage?.dureeSec) || etat.coupes.dureeSortieSec;
  const mots = await x.mots();
  if (!mots.length || dureeSec < DUREE_MIN_SEC) return finir(clore(a, "sans-plaquette", PHRASES_REPLI.sansPlaquette));

  if (!a.bloc) {
    // Le bloc est écrit dans l'état AVANT tout rendu : un redémarrage ne repaie pas.
    a = await planifier(x, { ...a, statut: "a-rendre", pisteCle }, mots, dureeSec, niveau);
    if (!a.bloc) return finir(a, "attendre");
    return finir(a.bloc!.plaquettes.length ? a : clore(a, "sans-plaquette", PHRASES_REPLI.sansPlaquette), a.bloc!.plaquettes.length ? "attendre" : "continuer");
  }

  const montes = motsAvecPrise(mots, etat.coupes.gardes);
  a = rejouer(a, await motsDuBloc(x, a, montes), commande, niveauDemande);
  a = await recalerSurLeMontage(x, a, montes);
  a = await sansCapturesRetirees(x, a);
  const temoin = temoinDe(commande);
  if (!temoin) a = sansEcartes(a, commande);
  // « Aucune » : sans animation, bloc et réserve gardés pour pouvoir revenir.
  if (a.bloc!.niveau === "aucun") return finir(clore(a, undefined, await phraseCapturesTues(x)));
  if (nombrePermis(niveauAnime(a.bloc!.niveau), dureeSec).max === 0 || !a.bloc!.plaquettes.length) return finir(clore(a, "sans-plaquette", PHRASES_REPLI.sansPlaquette));

  // X-37 : en témoin, UNE plaquette est rendue ; le choix complet reste dans l'état (la vraie vidéo le reprendra).
  const seule = temoin ? plaquetteTemoin(a.bloc!, a.reserve ?? [], temoin.modelesEcartes) : null;
  if (temoin && !seule) return finir(clore(a, "sans-plaquette", PHRASES_REPLI.sansPlaquette));
  const aRendre = seule ? { ...a.bloc!, plaquettes: [seule] } : a.bloc!;

  // X-37 : la piste du témoin commence à `decalageSec` de la vidéo ; les mots gardent leur rang, leurs temps reculent.
  const decalage = temoin ? (etat.temoin?.decalageSec ?? 0) : 0;
  const dits = decalage ? montes.map((m) => ({ ...m, debutSec: m.debutSec - decalage, finSec: m.finSec - decalage })) : montes;

  const demande = demandeAnimation({ allume: true, bloc: aRendre, mots: dits, pisteCle, dureeSec, cadence: 30, ratio: "9:16", ...(await capturesJointes(x)) });
  if (!("demande" in demande)) return finir(clore(a, "sans-plaquette", PHRASES_REPLI.sansPlaquette));
  const parametres = demande.demande.parametres as { plan: Record<string, unknown> };
  if (marqueAnimation(commande.entrees)!.mouvementUni) parametres.plan.mouvementUni = true;
  // D-16b : une scène restée à la porte du rendu n'est pas posée : les sous-titres ne descendent pas pour elle.
  const parties = parametres.plan.elementsV4 as ElementV4Plan[];
  const posees = versTemps(aRendre, dits)
    .filter((e) => (e.id !== MODELE_SCENE && e.id !== MODELE_CAPTURE) || parties.some((p) => p.id === e.id && p.debut === e.debut))
    .map((e) => ({ id: e.id, debut: arrondi(e.debut), fin: arrondi(e.fin) }));

  // Même piste et même demande qu'un rendu déjà fait : rien n'est refait.
  if (a.sortie && a.pisteCle === pisteCle && a.sortie.empreinte === JSON.stringify(parametres)) return finir({ ...a, posees, statut: "fait" });

  const essai = a.essais["service-en-panne"] ?? 0;
  const tour = etat.tour ?? 0;
  const sortieCle = x.cle(`animation${tour ? `-t${tour}` : ""}${essai ? `-e${essai}` : ""}.mp4`);
  const idRendu = identifiantRendu(`${x.ctx.travailId}-animation${tour ? `-t${tour}` : ""}${essai ? `-e${essai}` : ""}`);
  const { sortie: _ancienne, repriseLe: _r, ...reste } = a;
  void _ancienne;
  void _r;
  try {
    const signe = await outils.signer(demande.demande.lectures, [{ cle: sortieCle, mime: "video/mp4" }]);
    const envoi: DemandeRendu = { idRendu, operation: "facecam-animation", file: demande.demande.file, entrees: signe.lectures, sortie: { urlDepot: signe.depots[sortieCle] ?? "", cle: sortieCle }, parametres };
    await outils.rendu().soumettre(envoi);
    return finir({ ...reste, statut: "soumis", pisteCle, idRendu, demande: envoi, posees }, "attendre");
  } catch (e) {
    if (!(e instanceof ErreurRendu)) throw e;
    const suite = apresEchec({ ...reste, pisteCle }, e.erreur.reessayable ? "service-en-panne" : "rendu-impossible", niveau, maintenant);
    return finir(suite.a, suite.suite);
  }
}

/* ------------------------------------------------------------------ */
/* Ce que l'habillage lit d'une animation faite                        */
/* ------------------------------------------------------------------ */

/** L'animation posée sur le 9:16 ; une piste multicaméra l'écarte. */
export const animationFaite = (etat: EtatChaine): EtatAnimation | null => (etat.animation?.statut === "fait" && etat.animation.sortie && !etat.multicamera?.piste ? etat.animation : null);

/** Passages couverts par une plaquette : le contrôle des couleurs n'y compare rien. */
export const couvertsParAnimation = (posees: readonly Pick<ElementV4Plan, "debut" | "fin">[] | undefined): Intervalle[] => (posees ?? []).map((p) => ({ debutSec: p.debut, finSec: p.fin }));

type Ligne = { debutSec: number; finSec: number; centrePct: number };

/** Les lignes d'avant, moins ce que les plaquettes recouvrent, plus les leurs. */
export function fondreLignes(avant: readonly Ligne[] | undefined, plaquettes: readonly Ligne[]): Ligne[] {
  let restes = [...(avant ?? [])];
  for (const p of plaquettes) {
    restes = restes.flatMap((l) => [
      ...(l.debutSec < p.debutSec ? [{ ...l, finSec: Math.min(l.finSec, p.debutSec) }] : []),
      ...(l.finSec > p.finSec ? [{ ...l, debutSec: Math.max(l.debutSec, p.finSec) }] : []),
    ]);
  }
  return [...restes, ...plaquettes].filter((l) => l.finSec > l.debutSec).sort((x, y) => x.debutSec - y.debutSec);
}

/** Les sous-titres qui tiennent entièrement sous une plaquette masquante sont retirés. */
export function horsMasques(segments: SegmentSousTitres[], masques: readonly Intervalle[]): SegmentSousTitres[] {
  return segments.filter((s) => !masques.some((m) => s.debutSec >= m.debutSec && s.finSec <= m.finSec));
}


/** Ce que l'habillage du 9:16 change quand l'animation est faite ; sinon l'entrée reçue, la MÊME. */
export function poserAnimation<E extends { segments: SegmentSousTitres[]; audioCle?: string; pistesDouble?: Partial<Record<"face", string>>; source10bits?: boolean; positionSousTitresPct?: number; lignesSousTitres?: Ligne[] }>(a: EtatAnimation | null, e: E, ratio: RatioFacecam = "9:16"): { entree: E; couverts: Intervalle[] } {
  if (!a?.sortie) return { entree: e, couverts: [] };
  const { lignes, masques } = lignesSousPlaquettes((a.posees ?? []) as ElementV4Plan[], e.positionSousTitresPct ?? positionSousTitresFormat(ratio), ratio);
  const lignesSousTitres = fondreLignes(e.lignesSousTitres, lignes);
  return {
    entree: {
      ...e,
      // L'image vient de l'animation ; le son reste celui de la piste montée, sauf si les bruitages y ont été mêlés.
      pistesDouble: { ...e.pistesDouble, face: a.sortie.fichierCle },
      ...(a.sortie.sonDeLaPiste ? {} : { audioCle: a.sortie.fichierCle }),
      source10bits: false,
      segments: horsMasques(e.segments, masques),
      ...(lignesSousTitres.length ? { lignesSousTitres } : {}),
    },
    couverts: couvertsParAnimation(a.posees),
  };
}

/* ------------------------------------------------------------------ */
/* Les autres formats (A-10b) : le MÊME bloc, sans aucun appel payant  */
/* ------------------------------------------------------------------ */

const NOM_FORMAT: Record<RatioDeclinaison, string> = { "4:5": "4x5", "1:1": "1x1", "16:9": "16x9" };

const pisteDuFormat = (etat: EtatChaine, ratio: RatioDeclinaison) => {
  const c = etat.declinaisons?.cadrages[ratio];
  return c?.statut === "termine" ? (c.resultat as { fichierCle?: string; largeur?: number; hauteur?: number } | undefined) : undefined;
};

/** La piste à habiller pour ce format : l'animée quand elle est faite, la sienne sinon ; « attendre » tant qu'elle se rend. */
export function pisteAHabiller(etat: EtatChaine, ratio: RatioDeclinaison, montageCle: string): string | "attendre" {
  const a = etat.animation;
  if (!a || etat.multicamera?.piste) return montageCle;
  const f = a.formats?.[ratio];
  if (f?.statut === "fait" && f.sortie) return f.sortie.fichierCle;
  return f && f.statut !== "sans" ? "attendre" : montageCle;
}

/** L'animation posée dans ce format, sous la forme que lit `poserAnimation`. */
export function animationDuFormat(etat: EtatChaine, ratio: RatioDeclinaison): EtatAnimation | null {
  const f = etat.animation?.formats?.[ratio];
  return f?.statut === "fait" && f.sortie && !etat.multicamera?.piste ? { statut: "fait", essais: {}, sortie: f.sortie, posees: f.posees ?? [] } : null;
}

const formatSans = (f: AnimationDuFormat, cause: CauseRepli, phrase: string): AnimationDuFormat => {
  const { demande: _d, veille: _v, idRendu: _i, repriseLe: _r, sortie: _s, ...reste } = f;
  void _d;
  void _v;
  void _i;
  void _r;
  void _s;
  return { ...reste, statut: "sans", cause, phrase };
};

/** Un format attend, ou sort sans animation ; les autres ne sont pas touchés. */
function echecDuFormat(f: AnimationDuFormat, cause: CauseRepli, niveau: NiveauAnime, maintenant: number): AnimationDuFormat {
  const faits = f.essais[cause] ?? 0;
  const repli = choisirRepli(cause, niveau, faits);
  const suite = { ...f, essais: { ...f.essais, [cause]: faits + 1 } };
  if (repli.suite !== "attendre") return formatSans(suite, cause, repli.phrase);
  const { demande: _d, veille: _v, idRendu: _i, ...reste } = suite;
  void _d;
  void _v;
  void _i;
  return { ...reste, statut: "attente", cause, phrase: repli.phrase, repriseLe: new Date(maintenant + repli.delaiSec * 1000).toISOString() };
}

/**
 * Un tour des animations des autres formats, un rendu à la fois (la file longue n'a qu'une place), après le 9:16.
 * Écrit `etat.animation.formats`. Ne lève jamais : un format qui rate sort sans animation.
 */
export async function avancerAnimationsFormats(x: AppelAnimation): Promise<void> {
  const { etat, commande, deps } = x;
  const a = etat.animation;
  const ratios = etat.declinaisons?.ratios ?? [];
  if (!marqueAnimation(commande.entrees) || !a || !ratios.length || (a.statut !== "fait" && a.statut !== "sans")) return;
  const maintenant = deps.maintenant?.() ?? Date.now();
  const niveauDemande = niveauDeLaCommande(commande);
  const niveau = niveauAnime(niveauDemande);
  const formats = (a.formats ??= {});
  // Tous annoncés d'abord : aucun n'est habillé avant que son tour de rendu soit passé.
  for (const ratio of ratios) formats[ratio] ??= { statut: "a-rendre", essais: {} };
  for (const ratio of ratios) {
    let f: AnimationDuFormat = formats[ratio]!;
    if (f.statut === "fait" || f.statut === "sans") continue;
    try {
      // Rien à poser nulle part : la même raison que le 9:16, sans rendu.
      if (niveauDemande === "aucun" || !a.bloc?.plaquettes.length || (a.statut === "sans" && a.cause !== "rendu-impossible" && a.cause !== "service-en-panne")) {
        formats[ratio] = formatSans(f, a.cause ?? "sans-plaquette", a.phrase ?? PHRASES_REPLI.sansPlaquette);
        continue;
      }
      const piste = pisteDuFormat(etat, ratio);
      if (!piste?.fichierCle) continue;
      const outils = deps.habillage;
      if (!outils) {
        formats[ratio] = formatSans(f, "rendu-impossible", PHRASES_REPLI.renduImpossible);
        continue;
      }
      if (f.statut === "soumis") {
        const lu = await suivreAnimation(f, outils);
        if (lu.statut === "termine") {
          const empreinte = JSON.stringify(f.demande!.parametres);
          const { demande: _d, veille: _v, repriseLe: _r, ...reste } = f;
          void _d;
          void _v;
          void _r;
          f = { ...reste, statut: "fait", sortie: { fichierCle: lu.sortieCle, sonDeLaPiste: lu.mesures?.sonDeLaPiste !== 0, ...(lu.mesures ? { mesures: lu.mesures } : {}), empreinte } };
          console.info(`[facecam] animation ${commande.videoId} ${ratio} : ${f.gardees ?? 0} plaquettes, ${f.retirees ?? 0} retirées`);
        } else if (lu.statut === "echec") f = echecDuFormat(f, lu.erreur.reessayable ? "service-en-panne" : "rendu-impossible", niveau, maintenant);
        else if (lu.statut === "inconnu") await outils.rendu().soumettre(f.demande!);
        formats[ratio] = f;
        if (f.statut === "soumis") return;
        continue;
      }
      if (f.statut === "attente" && f.repriseLe && maintenant < Date.parse(f.repriseLe)) return;
      const juge = pisteAnimable({ source: sourceDeLaPasse(etat.travaux.passe?.resultat), piste: { largeur: piste.largeur, hauteur: piste.hauteur }, ratio });
      if (!juge.ok) {
        formats[ratio] = formatSans(f, juge.raison, `${ratio} : ${choisirRepli(juge.raison, niveau, 0).phrase}`);
        continue;
      }
      if ((await deps.animation?.formats?.().catch(() => false)) === false) {
        formats[ratio] = formatSans(f, "format-non-anime", PHRASES_REPLI.formatNonAnime);
        continue;
      }
      const montes = await x.mots();
      const pleinEcran = marqueAnimation(commande.entrees)!.incrustation === 1 && (await deps.animation?.pleinEcran?.().catch(() => false)) === true;
      const bloc = blocDuFormat(a.bloc, ratio, pleinEcran);
      const plaquettes = bloc.plaquettes;
      const posees = versTemps(bloc, montes).map((e) => ({ id: e.id, debut: arrondi(e.debut), fin: arrondi(e.fin) }));
      f = { ...f, ...(pleinEcran ? { pleinEcran: 1 as const } : {}), gardees: posees.length, retirees: a.bloc.plaquettes.length - plaquettes.length };
      const dureeSec = Number((etat.travaux.cadrage?.resultat as { dureeSec?: number } | undefined)?.dureeSec) || etat.coupes?.dureeSortieSec || 0;
      const demande = demandeAnimation({ allume: true, bloc, mots: montes, pisteCle: piste.fichierCle, dureeSec, cadence: 30, ratio, ...(await capturesJointes(x)) });
      if (!("demande" in demande) || !posees.length) {
        formats[ratio] = formatSans(f, "sans-plaquette", PHRASES_REPLI.sansPlaquette);
        continue;
      }
      const parametres = demande.demande.parametres as { plan: Record<string, unknown> };
      if (marqueAnimation(commande.entrees)!.mouvementUni) parametres.plan.mouvementUni = true;
      if (f.sortie && f.sortie.empreinte === JSON.stringify(parametres)) {
        formats[ratio] = { ...f, posees, statut: "fait" };
        continue;
      }
      const essai = f.essais["service-en-panne"] ?? 0;
      const suffixe = `${etat.tour ? `-t${etat.tour}` : ""}${essai ? `-e${essai}` : ""}`;
      const sortieCle = x.cle(`animation-${NOM_FORMAT[ratio]}${suffixe}.mp4`);
      const idRendu = identifiantRendu(`${x.ctx.travailId}-animation-${NOM_FORMAT[ratio]}${suffixe}`);
      const signe = await outils.signer(demande.demande.lectures, [{ cle: sortieCle, mime: "video/mp4" }]);
      const envoi: DemandeRendu = { idRendu, operation: "facecam-animation", file: demande.demande.file, entrees: signe.lectures, sortie: { urlDepot: signe.depots[sortieCle] ?? "", cle: sortieCle }, parametres };
      await outils.rendu().soumettre(envoi);
      const { sortie: _s, repriseLe: _r, ...reste } = f;
      void _s;
      void _r;
      formats[ratio] = { ...reste, statut: "soumis", idRendu, demande: envoi, posees };
      return;
    } catch (e) {
      console.warn(`[facecam] animation ${commande.videoId} ${ratio} :`, e instanceof Error ? e.message : e);
      const passagere = e instanceof ErreurRendu && e.erreur.reessayable;
      formats[ratio] = echecDuFormat(f, passagere ? "service-en-panne" : "rendu-impossible", niveau, maintenant);
      if (formats[ratio]!.statut === "attente") return;
    }
  }
}
