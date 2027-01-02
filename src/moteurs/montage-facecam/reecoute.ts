/**
 * RÉÉCOUTE de la vidéo finie (B-16, `coupes.reecoute`, éteint) : comparaison à la prise et décision (pures), puis le
 * travail de la chaîne (`reecouter`) et le repli sur la première vidéo (`repliReecoute`).
 *
 * On compare deux mises en texte de la même machine : les mots attendus sont ceux de la PRISE, recalés et remis au temps
 * du montage ; jamais le texte écrit. Dans le doute, aucune faute, et rien n'est refait.
 */
import { estHesitation, memeMot, normaliser, tokens } from "@/briques/coupes/texte";
import type { CoupeFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";
import { appliquerRecalages, motsDuMontage } from "@/briques/coupes";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { Accroche, ContexteAccroche } from "./accroches";
import type { EtatChaine } from "./chaine";
import type { PassageMonteur } from "./monteur/appliquer";
import { cartesDesPassages } from "./raccords";
import { entreesRejouees } from "./recalcul-coupes";
import { lireReglagesCoupesSon } from "./reglages-coupes-son";
import { apresSoumission, aSoumettre, prochaineSoumission } from "./reprise";
import { etatPourRetouche, partiesARefaire, repriseDeLaChaine, signatureMontage } from "./retouche";
import { tempsParEtape } from "./temps-calcul";

/** Les temps sont ceux de la vidéo montée. */
export interface FauteReecoute {
  type: "manquant" | "double" | "euh";
  mot: string;
  instantSec: number;
  /** Seule une faute sûre peut faire refaire la vidéo. */
  sure: boolean;
  coupeId?: string;
}

const PROBA_MIN = 0.5;
const EUH_ATTENDU_SEC = 0.3;
const RACCORD_SUR_SEC = 1.5;
const LETTRES_MIN = 3;
const MOTS_DOUBLE_MIN = 2;
/** Une coupe « touche » un raccord à moins d'une image près. */
const COUPE_AU_RACCORD_SEC = 0.05;
const EPS = 1e-9;

interface Jeton {
  forme: string;
  mot: number;
}

const jetons = (mots: readonly MotHorodate[]): Jeton[] => mots.flatMap((m, i) => (estHesitation(m.mot) ? [] : tokens(m.mot).map((forme) => ({ forme, mot: i }))));

/** Blocs communs : le plus long d'un seul tenant, puis de même à sa gauche et à sa droite (une redite reste entière). */
function aligner(a: Jeton[], b: Jeton[]): [number, number][] {
  const paires: [number, number][] = [];
  const zones: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (zones.length) {
    const [a0, a1, b0, b1] = zones.pop()!;
    if (a0 >= a1 || b0 >= b1) continue;
    let taille = 0;
    let finA = 0;
    let finB = 0;
    let prec = new Array<number>(b1 - b0 + 1).fill(0);
    for (let i = a0; i < a1; i++) {
      const cour = new Array<number>(b1 - b0 + 1).fill(0);
      for (let j = b0; j < b1; j++) {
        if (!memeMot(a[i].forme, b[j].forme)) continue;
        const n = (cour[j - b0 + 1] = prec[j - b0] + 1);
        if (n > taille) [taille, finA, finB] = [n, i + 1, j + 1];
      }
      prec = cour;
    }
    if (!taille) continue;
    for (let k = 0; k < taille; k++) paires.push([finA - taille + k, finB - taille + k]);
    zones.push([a0, finA - taille, b0, finB - taille], [finA, a1, finB, b1]);
  }
  return paires.sort((x, y) => x[0] - y[0]);
}

/**
 * Dans la suite non alignée [s, f) des jetons entendus, la plus longue fenêtre d'au moins 2 mots qui répète ce qui la
 * précède ou la suit immédiatement.
 */
function redite(dits: Jeton[], s: number, f: number): [number, number] | null {
  for (let n = f - s; n >= MOTS_DOUBLE_MIN; n--) {
    for (let d = s; d + n <= f; d++) {
      if (new Set(dits.slice(d, d + n).map((j) => j.mot)).size < MOTS_DOUBLE_MIN) continue;
      const egale = (x: number) => x >= 0 && x + n <= dits.length && dits.slice(d, d + n).every((j, k) => memeMot(j.forme, dits[x + k].forme));
      if (egale(d - n) || egale(d + n)) return [d, d + n];
    }
  }
  return null;
}

export function comparerReecoute(o: { attendus: readonly (MotHorodate & { proba?: number })[]; entendus: readonly MotHorodate[]; raccordsSec: readonly number[] }): FauteReecoute[] {
  const { attendus, entendus } = o;
  const a = jetons(attendus);
  const b = jetons(entendus);
  const paires = aligner(a, b);
  const alignes = new Set(paires.map(([i]) => a[i].mot));
  const fautes: FauteReecoute[] = [];

  const auRaccord = (m: MotHorodate) => o.raccordsSec.some((r) => Math.max(m.debutSec - r, r - m.finSec, 0) <= RACCORD_SUR_SEC + EPS);
  const bornes: [number, number][] = [[-1, -1], ...paires, [a.length, b.length]];
  for (let k = 0; k + 1 < bornes.length; k++) {
    const [i0, j0] = bornes[k];
    const [i1, j1] = bornes[k + 1];
    let inconnus = j1 - j0 - 1;
    const r = redite(b, j0 + 1, j1);
    if (r) {
      const m = entendus[b[r[0]].mot];
      fautes.push({ type: "double", mot: m.mot, instantSec: m.debutSec, sure: false });
      inconnus -= r[1] - r[0];
    }
    // Un mot inconnu entendu à la place : la machine a mal entendu, rien n'est dit manquant.
    if (inconnus > 0) continue;
    for (const i of new Set(a.slice(i0 + 1, i1).map((j) => j.mot))) {
      const m = attendus[i];
      if (alignes.has(i) || !((m.proba ?? 0) >= PROBA_MIN)) continue;
      fautes.push({ type: "manquant", mot: m.mot, instantSec: m.debutSec, sure: normaliser(m.mot).length >= LETTRES_MIN && auRaccord(m) });
    }
  }

  const euhAttendus = attendus.filter((m) => estHesitation(m.mot));
  for (const m of entendus) {
    if (!estHesitation(m.mot) || euhAttendus.some((x) => Math.abs(x.debutSec - m.debutSec) < EUH_ATTENDU_SEC)) continue;
    fautes.push({ type: "euh", mot: m.mot, instantSec: m.debutSec, sure: false });
  }
  return fautes.sort((x, y) => x.instantSec - y.instantSec);
}

/** Les raccords de la vidéo montée, début et fin compris, avec la zone retirée de la prise à cet endroit. */
function raccords(gardes: readonly { debutSec: number; finSec: number }[]): { monteSec: number; debutSec: number; finSec: number; saut: boolean }[] {
  let monte = 0;
  // Un saut : les deux passages ne se suivent pas dans la prise (phrase déplacée) ; aucune coupe à rétablir là.
  const parPrise = [...gardes].sort((a, b) => a.debutSec - b.debutSec);
  const rang = (g?: { debutSec: number; finSec: number }) => (g ? parPrise.indexOf(g) : -1);
  const liste = [{ monteSec: 0, debutSec: 0, finSec: gardes[0]?.debutSec ?? 0, saut: rang(gardes[0]) > 0 }];
  gardes.forEach((g, k) => {
    monte += g.finSec - g.debutSec;
    liste.push({ monteSec: monte, debutSec: g.finSec, finSec: gardes[k + 1]?.debutSec ?? Number.POSITIVE_INFINITY, saut: k + 1 < gardes.length ? rang(gardes[k + 1]) !== rang(g) + 1 : rang(g) !== gardes.length - 1 });
  });
  return liste;
}

/**
 * Ce qu'on répare, une seule fois : pour chaque faute sûre, la coupe du studio qui touche le raccord le plus proche, du
 * côté du mot, si c'est un blanc ou une hésitation. Les coupes demandées par la personne ne sont pas dans `liste` : de
 * leur côté, rien n'est rétabli.
 */
export function decider(o: { fautes: readonly FauteReecoute[]; liste: readonly CoupeFacecam[]; retablies: readonly string[]; gardes: readonly { debutSec: number; finSec: number }[]; tour: 0 | 1; tempsTropLong: boolean }): { retablir: string[] } {
  const retablir = new Set<string>();
  if (o.tour !== 0 || o.tempsTropLong) return { retablir: [] };
  const points = raccords(o.gardes);
  const actives = o.liste.filter((c) => !o.retablies.includes(c.id));
  for (const f of o.fautes) {
    if (!f.sure) continue;
    const p = points.reduce((m, x) => (Math.abs(x.monteSec - f.instantSec) < Math.abs(m.monteSec - f.instantSec) ? x : m));
    if (p.saut) continue;
    const avant = f.instantSec < p.monteSec - EPS;
    const coupe = actives.find((c) => Math.abs(avant ? c.debutSec - p.debutSec : c.finSec - p.finSec) <= COUPE_AU_RACCORD_SEC);
    if (coupe && (coupe.type === "silence" || coupe.type === "hesitation")) retablir.add(coupe.id);
  }
  return { retablir: [...retablir] };
}

/* ------------------------------------------------------------------ */
/* Dans la chaîne                                                      */
/* ------------------------------------------------------------------ */

export interface EtatReecoute {
  statut: "en-cours" | "faite" | "non-faite";
  /** 1 : le second montage est lancé. Écrit avant de relancer quoi que ce soit : il n'y en a jamais un troisième. */
  tour: 0 | 1;
  /** Clé de la vidéo finie réécoutée. */
  fichierLu?: string;
  fautes: FauteReecoute[];
  /** L'état de la première vidéo finie, gardé le temps du second tour. */
  premiere?: EtatChaine;
  debutTour1?: string;
  /** Tours passés à attendre un fichier de mots illisible. */
  attente?: number;
}

const LECTURE_TOURS_MAX = 6;
const SECOND_TOUR_MAX_MS = 60 * 60_000;
/** Calcul par seconde de prise au-delà duquel on ne refait pas la vidéo (20 min par minute de prise). */
const CALCUL_PAR_SEC_MAX = 20;

/** Les mots d'un résultat de transcription : en ligne (sans `proba`), sinon ceux du fichier complet. `null` : illisible. */
async function motsDe(resultat: Record<string, unknown> | undefined, deps: ContexteAccroche["deps"]): Promise<MotHorodate[] | null> {
  const r = resultat as { mots?: MotHorodate[]; transcriptionCle?: string; fichierCle?: string } | undefined;
  const cle = r?.transcriptionCle ?? r?.fichierCle;
  const lu = cle && deps.lireJsonGz ? ((await deps.lireJsonGz(cle).catch(() => null)) as { mots?: MotHorodate[] } | null) : null;
  if (Array.isArray(lu?.mots)) return lu.mots;
  return Array.isArray(r?.mots) ? r.mots : null;
}

/** Instants du montage où deux passages gardés se touchent, début et fin compris. */
const raccordsDuMontage = (gardes: readonly { debutSec: number; finSec: number }[]) => raccords(gardes).map((r) => +r.monteSec.toFixed(3));

/**
 * Accroche `avantControle`, avant le contrôle de fin : la vidéo finie est relue par la machine. Éteint : rien. Jamais un
 * échec : sans réponse exploitable, la vidéo sort et la réécoute est « non faite ».
 */
export const reecouter: Accroche = async (x) => {
  const { etat, commande, deps, ctx } = x;
  if (!lireReglagesCoupesSon(commande.styles?.styleVerrouille).coupes.reecoute) return "continuer";
  const r = etat.reecoute;
  if (r && r.statut !== "en-cours") return "continuer";
  const coupes = etat.coupes;
  const montage = etat.travaux.cadrage?.resultat as { fichierCle?: string } | undefined;
  const fichier = etat.habillage?.sortie?.fichierCle ?? montage?.fichierCle;
  if (!coupes || !fichier) return "continuer";
  // La seconde vidéo est là (habillage non abandonné) : la première n'est plus gardée.
  if (r?.premiere && !etat.habillage?.abandonne) delete r.premiere;
  const suivi = etat.travaux.reecoute;
  // Import à l'appel : `chaine.ts` importe les accroches, un import statique ferait une boucle.
  const { cleResultat, ESSAIS_MAX, identifiant, priseDe } = await import("./chaine");
  const fini = (statut: "faite" | "non-faite", fautes: FauteReecoute[] = []) => {
    etat.reecoute = { ...etat.reecoute, statut, tour: r?.tour ?? 0, fichierLu: fichier, fautes };
    return "continuer" as const;
  };

  if (aSoumettre(suivi, ESSAIS_MAX)) {
    const simule = deps.facecam.mode === "simulation";
    const cleMots = cleResultat(commande, ctx.versionId, `reecoute${etat.tour ? `-t${etat.tour}` : ""}.json.gz`);
    const source = simule || !deps.urlLecture ? `https://simulation.invalid/${fichier}` : await deps.urlLecture(fichier);
    const depot = simule || !deps.urlDepot ? `https://simulation.invalid/${cleMots}` : await deps.urlDepot(cleMots, "application/gzip");
    const s = prochaineSoumission(suivi, (essais) => identifiant(ctx.travailId, "reecoute", essais, etat.tour ?? 0));
    const rendu = await deps.facecam.soumettre("transcrire", {
      idTravail: s.id,
      source,
      depots: { transcription: depot },
      parametres: { glossaire: deps.glossaire ?? [], cles: { transcription: cleMots }, reecoute: true, ...(simule ? { texte: commande.script.texteComplet } : {}) },
    });
    etat.travaux.reecoute = apresSoumission(s, suivi, rendu, deps.maintenant?.() ?? Date.now());
    etat.reecoute = { ...r, statut: "en-cours", tour: r?.tour ?? 0, fichierLu: fichier, fautes: r?.fautes ?? [] };
    return "attendre";
  }
  if (suivi?.statut === "echec") return fini("non-faite");
  if (suivi?.statut !== "termine") return "attendre";

  const prise = etat.travaux.transcrire?.resultat;
  const entendus = await motsDe(suivi.resultat, deps);
  const dits = await motsDe(prise, deps);
  if (!entendus || !dits) {
    const attente = (r?.attente ?? 0) + 1;
    if (attente > LECTURE_TOURS_MAX || !priseDe(commande)) return fini("non-faite");
    etat.reecoute = { ...r, statut: "en-cours", tour: r?.tour ?? 0, fichierLu: fichier, fautes: r?.fautes ?? [], attente };
    return "attendre";
  }
  const attendus = motsDuMontage(appliquerRecalages(dits, coupes.recalages), coupes.gardes);
  const fautes = comparerReecoute({ attendus, entendus, raccordsSec: raccordsDuMontage(coupes.gardes) });
  const dureeSec = coupes.dureeSourceSec;
  const calcul = tempsParEtape(etat.travaux, dureeSec).reduce((s, t) => s + t.calculSec, 0);
  const avant = lireEntreesFacecam(commande.entrees).coupes.retablies;
  const { retablir } = decider({ fautes, liste: coupes.liste, retablies: avant, gardes: coupes.gardes, tour: r?.tour ?? 0, tempsTropLong: calcul > CALCUL_PAR_SEC_MAX * dureeSec });
  if (!retablir.length) return fini("faite", fautes);
  secondTour(x, [...new Set([...avant, ...retablir])], fautes, fichier);
  return "attendre";
};

/** Le même chemin que la correction de la relecture : seuls le son, le cadrage et l'habillage sont refaits. */
function secondTour({ etat, commande, deps }: ContexteAccroche, retablies: string[], fautes: FauteReecoute[], fichierLu: string): void {
  const premiere = structuredClone(etat);
  delete premiere.reecoute;
  const style = commande.styles?.styleVerrouille;
  const rejouees = entreesRejouees(commande.entrees ?? {}, etat.coupes!.liste, retablies);
  const entrees = { ...commande.entrees, ...rejouees };
  const avant = signatureMontage(commande.entrees, style);
  const duree = Number(etat.travaux.cadrage?.resultat?.dureeSec) || etat.coupes!.dureeSortieSec;
  const cartes = cartesDesPassages(lireEntreesFacecam(entrees).passages as PassageMonteur[]);
  const suite = etatPourRetouche(repriseDeLaChaine(etat, avant, duree), { entrees }, partiesARefaire(avant, signatureMontage(entrees, style)), cartes);
  const { sauts, recalcul, memoireCartes, relecture, avisReprises } = etat;
  const monteurEntrees = { ...etat.monteur?.entrees, ...rejouees };
  const tour = (etat.tour ?? 0) + 1;
  for (const k of Object.keys(etat) as (keyof EtatChaine)[]) delete etat[k];
  Object.assign(etat, suite, {
    sauts,
    tour,
    monteur: { ...suite.monteur!, entrees: monteurEntrees },
    ...(recalcul ? { recalcul } : {}),
    // Les reprises ne sont pas relues au second montage : leur ligne (payée à Claude) reste au bilan.
    ...(avisReprises ? { avisReprises } : {}),
    ...(memoireCartes ? { memoireCartes } : {}),
    // La correction d'une relecture passe après les entrées du monteur : les coupes rétablies doivent y être aussi.
    ...(relecture ? { relecture: relecture.entrees ? { ...relecture, entrees: { ...relecture.entrees, ...rejouees } } : relecture } : {}),
    reecoute: { statut: "en-cours", tour: 1, fichierLu, fautes, premiere, debutTour1: new Date(deps.maintenant?.() ?? Date.now()).toISOString() },
  } satisfies Partial<EtatChaine>);
}

/**
 * Second tour en échec, habillage abandonné ou plus de 60 min : on rend la première vidéo. Rend le MÊME objet quand il
 * n'y a rien à faire. Le numéro de tour reste celui du second : ses identifiants de travail ne resservent pas.
 */
export function repliReecoute(etat: EtatChaine, maintenantMs: number): EtatChaine {
  const r = etat.reecoute;
  if (!r?.premiere) return etat;
  const tropLong = !!r.debutTour1 && maintenantMs - Date.parse(r.debutTour1) > SECOND_TOUR_MAX_MS;
  const perdu = !!etat.echec || (!!etat.habillage?.abandonne && !r.premiere.habillage?.abandonne);
  if (!tropLong && !perdu) return etat;
  return { ...r.premiere, ...(etat.tour ? { tour: etat.tour } : {}), reecoute: { statut: "faite", tour: 1, fautes: r.fautes, ...(r.fichierLu ? { fichierLu: r.fichierLu } : {}) } };
}
