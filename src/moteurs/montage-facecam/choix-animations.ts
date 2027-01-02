/**
 * CHOISIR LES BONS MOMENTS (fiche D-06) : la forme de la réponse, le nombre demandé, la vérification de chaque choix et
 * les deux appels au plus. PUR : aucun réseau (l'appel est reçu en argument), aucune date, aucun hasard.
 *
 * Claude donne des NUMÉROS DE MOTS, jamais des secondes : les instants sont calculés ici.
 */
import { z } from "zod";
import { BUDGETS_ANIMATION, choisirDansBudget, nombrePermis } from "@/briques/dosage-motion/budgets";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { normaliser } from "@/briques/coupes/texte";
import { depuisElements, type BlocAnimation, type MotMonte, type PlaquetteAncree } from "@/domaine/facecam-animation";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { realiser, type EntreeRealisateur, type ReponseRealisateur, type RequeteRealisateur } from "../montage-facecam-animee/realisateur";
import { catalogueV4Ouvert, ficheV4Ouverte, ID_TITRE_FIXE } from "../montage-facecam-animee/realisateur/catalogue-v4-extensions";
import { controlerSuiteV4, resoudreElementsV4 } from "../montage-facecam-animee/realisateur/regles-v4";
import { plaquettesCandidates, plaquettesPermises } from "./animation-pure";
import { disposer, placeDe } from "./disposition-carte";
import { choisirRepli, type CauseRepli } from "./animation-replis";
import { consigneChoix, messageChoix } from "./choix-animations-consigne";
import { adapterPlaquette, HORS_FACE_CAMERA } from "./plaquettes-face-camera";
import { controlerTitre } from "./regles-titre-fixe";

export const IDEES = ["chiffre", "liste", "comparaison", "outil", "preuve"] as const;
export const RAISON_MAX = 120;
const OPTIONS = { faceCamera: true } as const;

const schemaUnChoix = z.object({
  modele: z.string(),
  mot: z.number(),
  motFin: z.number(),
  mots: z.array(z.string()).optional(),
  lignes: z.array(z.object({ texte: z.string(), mot: z.number() })).optional(),
  nombre: z.number().optional(),
  valeurs: z.array(z.object({ valeur: z.number(), libelle: z.string().optional() })).optional(),
  idee: z.enum(IDEES),
  raison: z.string(),
});
export const schemaChoix: z.ZodType<{ choix: ChoixAnimation[] }> = z.object({ choix: z.array(schemaUnChoix) });
export type ChoixAnimation = z.infer<typeof schemaUnChoix>;

/** Modèles proposés : permis face caméra et sans vidéo d'illustration. */
export const modelesProposes = () => catalogueV4Ouvert(OPTIONS).filter((f) => !HORS_FACE_CAMERA.includes(f.id) && f.videos[0] === 0);

/** Le budget du niveau, et de quoi monter jusqu'au niveau le plus haut sans rappeler Claude. */
export function nombreDemande(niveau: DosageMotion, dureeSec: number): { min: number; max: number; reserve: number } {
  const { min, max } = nombrePermis(niveau, dureeSec);
  const haut = BUDGETS_ANIMATION[niveau].parMinute.max > 0 ? nombrePermis("dynamique", dureeSec).max : max;
  return { min, max, reserve: haut - max };
}

const indiceDe = (x: number, mots: readonly MotMonte[]) => Number.isInteger(x) && x >= 0 && x < mots.length;
const motsDuChoixValides = (c: ChoixAnimation, mots: readonly MotMonte[]) =>
  indiceDe(c.mot, mots) && indiceDe(c.motFin, mots) && c.motFin >= c.mot && (c.lignes ?? []).every((l) => indiceDe(l.mot, mots));

/** Les instants internes d'un modèle : les mots affichés retrouvés dans le passage, sinon les mots qui suivent le premier. */
function instantsDe(c: ChoixAnimation, mots: readonly MotMonte[], combien: number): number[] {
  const passage = mots.slice(c.mot, c.motFin + 1);
  const dits = (c.mots ?? []).map((t) => passage.find((m) => normaliser(m.mot) === normaliser(t.split(/\s+/)[0]))?.debutSec);
  const sortie = dits.length >= combien && dits.slice(0, combien).every((t) => t !== undefined) ? (dits.slice(0, combien) as number[]) : passage.slice(0, combien).map((m) => m.debutSec);
  return sortie.sort((a, b) => a - b);
}

/** Le choix sous la forme d'un élément de plan ; `null` : modèle inconnu ou mot hors de la liste. */
export function elementDuChoix(c: ChoixAnimation, mots: readonly MotMonte[]): ElementV4Plan | null {
  const fiche = ficheV4Ouverte(c.modele, OPTIONS);
  if (!fiche || !fiche.actif || !motsDuChoixValides(c, mots)) return null;
  const debut = mots[c.mot].debutSec;
  const [min, max] = fiche.dureeSec;
  const fin = Math.min(mots.at(-1)!.finSec, Math.max(debut + min, Math.min(debut + max, mots[c.motFin].finSec)));
  return {
    id: c.modele,
    debut,
    fin,
    motIndex: c.mot,
    illustre: mots.slice(c.mot, c.motFin + 1).map((m) => m.mot).join(" "),
    ...(c.mots?.length ? { mots: c.mots } : {}),
    ...(c.lignes?.length ? { lignes: c.lignes.map((l) => ({ texte: l.texte, a: mots[l.mot].debutSec })) } : {}),
    ...(c.nombre !== undefined ? { nombre: c.nombre } : {}),
    ...(c.valeurs?.length ? { valeurs: c.valeurs } : {}),
    ...(fiche.instants[0] > 0 ? { instants: instantsDe(c, mots, fiche.instants[0]) } : {}),
  };
}

/** Les familles de contrôle gardées : la personne et la vérité. Les règles qui obligent à remplir la vidéo sont écartées. */
const FAUTE_GARDEE = /^(D0|V1|V2|V3[ab]|V5|V8|D15)/;

interface Faute {
  code: string;
  message: string;
}

function fautesDUnChoix(c: ChoixAnimation, mots: readonly MotMonte[], dureeSec: number, occupes: readonly { debutSec: number; finSec: number }[], nomsInterdits: readonly string[], mouvementUni: boolean): { fautes: Faute[]; element?: ElementV4Plan } {
  if (!motsDuChoixValides(c, mots)) return { fautes: [{ code: "C3", message: `mot hors de la liste (les mots vont de 0 à ${mots.length - 1})` }] };
  const fautes: Faute[] = [];
  const raison = c.raison?.trim() ?? "";
  if (!raison || raison.length > RAISON_MAX) fautes.push({ code: "C2", message: `raison absente ou de plus de ${RAISON_MAX} caractères` });
  const element = elementDuChoix(c, mots);
  if (!element) return { fautes: [...fautes, { code: "D0", message: `modèle « ${c.modele} » inconnu` }] };
  const adapte = adapterPlaquette(element, dureeSec, mouvementUni);
  const fiche = ficheV4Ouverte(c.modele, OPTIONS)!;
  if (HORS_FACE_CAMERA.includes(c.modele) || (fiche.actif && fiche.videos[0] > 0)) fautes.push({ code: "C4", message: `le modèle « ${c.modele} » n'est pas permis ici` });
  else if ("ecartee" in adapte) fautes.push({ code: "C4", message: `le modèle « ${c.modele} » est écarté : ${adapte.ecartee}` });
  const e = "element" in adapte ? adapte.element : element;
  if (occupes.some((o) => e.debut < o.finSec && e.fin > o.debutSec)) fautes.push({ code: "C5", message: "ce passage est déjà pris" });
  if (c.modele === ID_TITRE_FIXE && controlerTitre((c.mots ?? []).join(" "), nomsInterdits) !== null) fautes.push({ code: "C6", message: "titre fixe refusé" });
  const resolus = resoudreElementsV4([e], dureeSec, OPTIONS);
  const transcription = mots.map((m) => ({ w: m.mot, a: m.debutSec, f: m.finSec }));
  const controles = resolus.elements.length ? controlerSuiteV4(resolus.elements, { duree: dureeSec, finDebut: dureeSec, valeursDitesExigees: true }, transcription).erreurs : [];
  for (const message of [...resolus.erreurs, ...controles]) {
    const code = /^[A-Z]\d+[a-z]?/.exec(message)?.[0] ?? "";
    if (FAUTE_GARDEE.test(code)) fautes.push({ code, message });
  }
  return { fautes, element: e };
}

/** Chaque choix est jugé SEUL : un mauvais n'en condamne pas un bon. `rang` : place dans la réponse, à partir de 1. */
export function verifierChoix(x: {
  choix: readonly ChoixAnimation[];
  mots: readonly MotMonte[];
  niveau: DosageMotion;
  dureeSec: number;
  occupes: readonly { debutSec: number; finSec: number }[];
  nomsInterdits?: readonly string[];
  /** Le réglage `facecam.mouvementUni` (D-02), lu par l'appelant. */
  mouvementUni?: boolean;
}): { bons: ChoixAnimation[]; fautes: { rang: number; code: string; message: string }[] } {
  const { max, reserve } = nombreDemande(x.niveau, x.dureeSec);
  const bons: ChoixAnimation[] = [];
  /** Les éléments des bons choix, dans le même ordre : la réponse est classée par utilité, le premier garde le passage. */
  const pris: ElementV4Plan[] = [];
  const fautes: { rang: number; code: string; message: string }[] = [];
  x.choix.forEach((c, i) => {
    const { fautes: trouvees, element } = fautesDUnChoix(c, x.mots, x.dureeSec, x.occupes, x.nomsInterdits ?? [], x.mouvementUni === true);
    if (!trouvees.length && pris.some((p) => element!.debut < p.fin && element!.fin > p.debut)) trouvees.push({ code: "C5", message: "ce passage est déjà pris par un choix plus utile" });
    if (!trouvees.length && bons.length >= max + reserve) trouvees.push({ code: "C1", message: `trop d'animations : ${max + reserve} au plus` });
    if (trouvees.length) fautes.push(...trouvees.map((f) => ({ rang: i + 1, ...f })));
    else {
      bons.push(c);
      pris.push(element!);
    }
  });
  return { bons, fautes };
}

/** La raison des plaquettes posées sans Claude. */
export const RAISON_MAISON = "Posée par les règles de la maison.";
/** En dessous, aucune animation et aucun appel. */
export const DUREE_MIN_CHOIX_SEC = 5;

export interface ResultatChoix {
  bloc: BlocAnimation;
  /** Bons choix hors budget, le plus utile d'abord : « plus d'animations » y puise sans rappeler Claude. */
  reserve: PlaquetteAncree[];
  cause?: CauseRepli;
  /** Phrase à montrer avec `cause`. */
  phrase?: string;
  /** Appels payés pour cette vidéo, celui d'avant un redémarrage compris. */
  appels: number;
  retirees: number;
  /** Codes seuls, pour le journal : ni mot dit ni raison. */
  fautes: string[];
  /** Renvoi différé : rien n'est conclu, cette première réponse est à ranger puis à rendre en `premiere`. */
  aRanger?: ReponseRealisateur;
}

export interface EntreeChoix {
  entree: EntreeRealisateur;
  mots: readonly MotMonte[];
  niveau: DosageMotion;
  numeroStyle: number;
  occupes: readonly { debutSec: number; finSec: number }[];
  appeler?: (r: RequeteRealisateur) => Promise<ReponseRealisateur>;
  nomsInterdits?: readonly string[];
  mouvementUni?: boolean;
  /** D-08 (marque) : les pleins écrans en trop changent de place AVANT le partage posées / réserve. */
  incrustation?: boolean;
  /** Modèles des dernières vidéos : un conseil pour varier. */
  historique?: readonly (readonly string[])[];
  /** La première réponse déjà payée, rangée par `garderPremiere` avant un redémarrage. */
  premiere?: ReponseRealisateur;
  garderPremiere?: (r: ReponseRealisateur) => void | Promise<void>;
  /** Le renvoi attend le tour suivant : l'état est écrit entre les deux appels. */
  differerRenvoi?: boolean;
}

type Lue = { choix: ChoixAnimation[] } | { illisible: string } | { panne: true };

function lire(r: ReponseRealisateur): Lue {
  if (!r.ok) return { panne: true };
  if (r.erreur) return { illisible: r.erreur };
  const lu = schemaChoix.safeParse(r.donnees);
  return lu.success ? { choix: lu.data.choix } : { illisible: "réponse illisible : le JSON demandé n'y est pas" };
}

/** Deux appels au plus. Ne lève jamais pour une panne de Claude : la vidéo sort. */
export async function choisirAnimations(x: EntreeChoix): Promise<ResultatChoix> {
  const { mots, niveau, numeroStyle, occupes } = x;
  const { dureeSec } = x.entree;
  const vide = (): BlocAnimation => ({ version: 1, moteur: "aucun", niveau, numeroStyle, plaquettes: [] });
  const rien: ResultatChoix = { bloc: vide(), reserve: [], appels: 0, retirees: 0, fautes: [] };
  if (niveau === "aucun" || dureeSec < DUREE_MIN_CHOIX_SEC || !mots.length) return rien;

  /** Le plan des règles de la maison, dans les mêmes limites (budget, passages pris, plaquettes permises). */
  const parLesRegles = async (cause: CauseRepli, appels: number): Promise<ResultatChoix> => {
    const r = await realiser(x.entree, {});
    const candidates = plaquettesCandidates({ elements: r.plan.elementsV4 ?? [], occupes, dureeSec }).flatMap((e) => {
      const a = adapterPlaquette(e, dureeSec, x.mouvementUni === true);
      return "element" in a ? [a.element] : [];
    });
    const tous = x.incrustation ? disposer(candidates, { niveau, dureeSec, mouvementUni: x.mouvementUni }).elements : candidates;
    const posees = new Set(plaquettesPermises({ elements: tous, occupes, niveau, dureeSec }));
    const complet = depuisElements(tous, mots, { moteur: "plaquettes-v4", niveau, numeroStyle });
    for (const p of complet.plaquettes) p.raison = RAISON_MAISON;
    const bloc = { ...complet, plaquettes: complet.plaquettes.filter((_p, k) => posees.has(tous[k])) };
    const reserve = complet.plaquettes.filter((_p, k) => !posees.has(tous[k]));
    const suite = choisirRepli(cause, niveau, 0);
    return { ...rien, bloc, reserve, cause, phrase: suite.phrase, appels };
  };
  // Une réponse déjà payée sert même si le plafond est atteint depuis ; aucun nouvel appel.
  if (x.entree.plafondAtteint && !x.premiere) return parLesRegles("credit-epuise", 0);

  const demandeClaude = { systeme: consigneChoix(), message: messageChoix({ niveau, mots, dureeSec, occupes, historique: x.historique }), schema: z.toJSONSchema(schemaChoix) as Record<string, unknown> };
  const appeler = async (message: string): Promise<ReponseRealisateur> => {
    try {
      return await x.appeler!({ ...demandeClaude, message });
    } catch {
      return { ok: false, message: "Claude n'a pas répondu." };
    }
  };
  if (!x.premiere && !x.appeler) return parLesRegles("claude-indisponible", 0);

  const premiere = x.premiere ?? (await appeler(demandeClaude.message));
  let appels = 1;
  if (!x.premiere && premiere.ok) await x.garderPremiere?.(premiere);
  const juger = (choix: readonly ChoixAnimation[]) => verifierChoix({ choix, mots, niveau, dureeSec, occupes, nomsInterdits: x.nomsInterdits, mouvementUni: x.mouvementUni });

  const un = lire(premiere);
  if ("panne" in un) return parLesRegles("claude-indisponible", appels);
  const jugeUn = "choix" in un ? juger(un.choix) : undefined;
  let bons = jugeUn?.bons ?? [];
  let refus = jugeUn?.fautes ?? [];
  let illisible = !jugeUn;

  const renvoi = (illisible || refus.length > 0) && !!x.appeler && !x.entree.plafondAtteint;
  if (renvoi && x.differerRenvoi && !x.premiere) return { ...rien, appels, aRanger: premiere };
  if (renvoi) {
    const fautes = "illisible" in un ? [`- ${un.illisible}`] : refus.map((f) => `- choix ${f.rang} : ${f.code} ${f.message.slice(0, 300)}`);
    const message = [
      demandeClaude.message,
      "Ta réponse précédente a ces fautes :",
      ...fautes.slice(0, 20),
      ...(bons.length ? ["À garder tels quels, dans ta réponse :", JSON.stringify(bons)] : []),
      "Rends la liste complète corrigée, en JSON seul.",
    ].join("\n");
    const deux = lire(await appeler(message));
    appels++;
    if ("choix" in deux) {
      // Les choix déjà bons ne se perdent pas si Claude ne rend que les corrigés.
      const rendus = new Set(deux.choix.map((c) => JSON.stringify(c)));
      const j = juger([...deux.choix, ...bons.filter((c) => !rendus.has(JSON.stringify(c)))]);
      [bons, refus, illisible] = [j.bons, j.fautes, false];
    }
  }
  if (illisible) return parLesRegles("plan-refuse", appels);

  let retenus = bons;
  let elements = bons.map((c) => {
    const e = elementDuChoix(c, mots)!;
    const a = adapterPlaquette(e, dureeSec, x.mouvementUni === true);
    return "element" in a ? a.element : e;
  });
  if (x.incrustation) {
    // L'ordre de Claude est l'ordre d'utilité ; chaque élément gardé reste lié à son choix (raison).
    const rangs: number[] = [];
    elements = disposer(elements, { niveau, dureeSec, mouvementUni: x.mouvementUni, suivre: (k) => rangs.push(k) }).elements;
    retenus = rangs.map((k) => bons[k]);
  }
  const tous = depuisElements(elements, mots, { moteur: "plaquettes-v4", niveau, numeroStyle }).plaquettes.map((p, k) => ({ ...p, raison: retenus[k].raison.trim() }));
  // Le budget garde les premiers de la liste de Claude : chacun est essayé à son tour contre ceux déjà posés.
  const candidat = (k: number) => ({
    id: tous[k].id,
    debutSec: elements[k].debut,
    finSec: elements[k].fin,
    pleinEcran: placeDe(elements[k].id) === "plein-ecran",
    titre: elements[k].id === ID_TITRE_FIXE,
  });
  const posees: number[] = [];
  tous.forEach((_p, k) => {
    if (choisirDansBudget([candidat(k)], niveau, dureeSec, posees.map(candidat)).gardes.length) posees.push(k);
  });
  return {
    ...rien,
    bloc: { ...vide(), moteur: "plaquettes-v4", plaquettes: posees.map((k) => tous[k]).sort((a, b) => a.motDebut - b.motDebut) },
    reserve: tous.filter((_p, k) => !posees.includes(k)),
    appels,
    retirees: new Set(refus.map((f) => f.rang)).size,
    fautes: [...new Set([...(jugeUn?.fautes ?? []), ...refus].map((f) => f.code))],
  };
}
