/**
 * D-23 : les ordres d'habillage dits au chat. PUR : aucun appel, aucun dépôt. Une demande simple est comprise ici, sans
 * Claude ; une phrase avec autre chose dedans rend `null`. Les animations et les bruitages sont lus, pas encore appliqués.
 */
import { TAILLE, type EtatMonteur, type OrdresSousTitres } from "./appliquer";
import type { OperationHabillage } from "./operations";
import { horloge, type MotMonteur } from "./temps";

export { TAILLE };

const normaliser = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, " ").replace(/(?<=[a-z])-(?=[a-z])/g, " ").replace(/[.!?]+\s*$/g, "").replace(/\s+/g, " ").trim();

const SUJET = "(?:(?:mets |je veux )?(?:les |des )?sous titres )?";
const dit = (motif: string) => new RegExp(`^${SUJET}(?:${motif})$`);
const REFUS_COULEUR = "Les sous-titres peuvent garder le corail sur le mot dit, ou rester sans couleur.";
export const PHRASE_COUT = "Le coût est dans le compte rendu de la vidéo.";
/** La question de coût, sur TOUT le message : une demande qui parle d'un prix reste une demande. */
const VIDEO = "(?:ca|cette video|la video)";
const QUESTION_COUT = new RegExp(
  `^(?:combien (?:${VIDEO} )?(?:m )?(?:a )?(?:coute|cout)(?: ${VIDEO})?|combien (?:est ce que )?j ai (?:paye|depense)(?: pour ${VIDEO})?|${VIDEO} (?:m )?(?:a )?coute combien|(?:(?:quel est|c est quoi) )?(?:le )?(?:cout|prix) de ${VIDEO})$`,
);
const FINIT_LA_PHRASE = /[.!?…]["»”)]*$/;

/** La phrase dite à cet instant de la vidéo montée (indices des mots) ; aucune : null. */
function phraseA(mots: readonly MotMonteur[], sec: number): { debutMot: number; finMot: number } | null {
  const vus = mots.filter((m) => m.monteeSec !== null);
  const vise = [...vus].reverse().find((m) => m.monteeSec! <= sec + 0.5) ?? vus[0];
  if (!vise || sec > vus[vus.length - 1].monteeSec! + 5) return null;
  let debut = vise.index;
  while (debut > 0 && !FINIT_LA_PHRASE.test(mots[debut - 1].mot)) debut--;
  let fin = vise.index;
  while (fin < mots.length - 1 && !FINIT_LA_PHRASE.test(mots[fin].mot)) fin++;
  return { debutMot: debut, finMot: fin };
}

function lirePartie(p: string, mots: readonly MotMonteur[], instantSec?: number): OperationHabillage | null {
  let m: RegExpExecArray | null;
  if (dit("(?:plus (?:gros|grands?)|enormes?)").test(p)) return { type: "styleSousTitres", taille: "plus" };
  if (dit("plus petits?").test(p)) return { type: "styleSousTitres", taille: "moins" };
  if ((m = /^(?:mets )?(?:les )?sous titres (?:a |en taille )?(-?\d+) ?%$/.exec(p))) return { type: "styleSousTitres", taille: Number(m[1]) };
  if ((m = dit("plus (haut|bas)").exec(p))) return { type: "styleSousTitres", hauteur: `plus-${m[1] as "haut" | "bas"}` };
  if (dit("sans couleur").test(p)) return { type: "styleSousTitres", couleur: "sans" };
  if (dit("(?:en|avec la) (?:couleur|corail)").test(p)) return { type: "styleSousTitres", couleur: "corail" };
  if (/^remets (?:les|les sous titres)$/.test(p)) return { type: "styleSousTitres", remettre: true };
  if ((m = /^(?:retire|enleve|supprime) les( sous titres)?(?: (partout|ici|a (\d+):([0-5]\d)))?$/.exec(p)) && (m[1] || m[2]) && mots.length) {
    const vise = m[3] ? Number(m[3]) * 60 + Number(m[4]) : m[2] === "ici" ? instantSec : null;
    if (vise === undefined) return null;
    const passage = vise === null ? { debutMot: 0, finMot: mots.length - 1 } : phraseA(mots, vise);
    return passage && { type: "styleSousTitres", retirer: passage };
  }
  if ((m = /^(moins|plus) d animations?$/.exec(p))) return { type: "niveauAnimation", sens: m[1] as "moins" | "plus" };
  if (/^(?:aucune|sans|pas d) animations?$/.test(p)) return { type: "niveauAnimation", niveau: "aucun" };
  if ((m = /^(?:les )?bruitages (moins|plus) forts?$/.exec(p))) return { type: "volumeBruitages", sens: m[1] as "moins" | "plus" };
  if (/^(?:(?:coupe|retire|enleve) les|sans) bruitages$/.test(p)) return { type: "volumeBruitages", sens: "couper" };
  if (/^remets les bruitages$/.test(p)) return { type: "volumeBruitages", sens: "remettre" };
  return null;
}

/** `null` : Claude décide. `mots` : ceux de la prise, pour « à 0:12 » et « partout ». `instantSec` : la lecture en cours, pour « ici ». */
export function ordresSimples(demande: string, x: { mots?: readonly MotMonteur[]; instantSec?: number } = {}): OperationHabillage[] | null {
  const parties = normaliser(demande).split(" et ");
  const ops = parties.map((p) => lirePartie(p, x.mots ?? [], x.instantSec));
  return ops.every((o): o is OperationHabillage => o !== null) ? ops : null;
}

/** Une couleur ou une police qui n'existent pas, ou une question de coût : la réponse toute faite ; sinon `null`. */
export function reponseDirecte(demande: string): string | null {
  const t = normaliser(demande).replace(/ \?$/, "");
  if (QUESTION_COUT.test(t)) return PHRASE_COUT;
  if (new RegExp(`^${SUJET}(?:en (?:vert|rouge|bleu|jaune|rose|violet|noir|orange|arial|helvetica|times)|(?:avec )?(?:la |une )?(?:police|couleur) [a-z]+)$`).test(t) && /\bsous titres\b/.test(t)) return REFUS_COULEUR;
  return null;
}

export interface ContexteHabillage {
  /** Mots de la prise, avec leur instant monté. */
  mots: readonly MotMonteur[];
  /** La vidéo porte les sous-titres maison (D-03) : eux seuls changent de taille et de couleur. */
  maison: boolean;
}

type Issue = { etat: EtatMonteur; phrase: string } | { refus: string };

function avec(etat: EtatMonteur, sousTitres: OrdresSousTitres, phrase: string): Issue {
  const { sousTitres: _avant, ...reglages } = etat.reglages;
  void _avant;
  const propre = Object.fromEntries(Object.entries(sousTitres).filter(([, v]) => v !== undefined && (!Array.isArray(v) || v.length))) as OrdresSousTitres;
  return { etat: { ...etat, reglages: { ...reglages, ...(Object.keys(propre).length ? { sousTitres: propre } : {}) } }, phrase };
}

function taille(etat: EtatMonteur, voulue: "plus" | "moins" | number, x: ContexteHabillage): Issue {
  if (!x.maison) return { refus: "Pas encore possible : la taille se règle avec les nouveaux sous-titres." };
  const st = etat.reglages.sousTitres ?? {};
  const avant = st.taillePct ?? TAILLE.defaut;
  const demandee = voulue === "plus" ? avant + TAILLE.pas : voulue === "moins" ? avant - TAILLE.pas : Math.round(voulue);
  const retenue = Math.min(TAILLE.max, Math.max(TAILLE.min, demandee));
  const bout = retenue === TAILLE.max ? "maximale" : retenue === TAILLE.min ? "minimale" : null;
  if (retenue === avant) return { refus: bout ? `C'est déjà la taille ${bout}.` : `C'est déjà la taille : ${avant} %.` };
  const borne = typeof voulue === "number" && retenue !== demandee && bout;
  return avec(etat, { ...st, taillePct: retenue === TAILLE.defaut ? undefined : retenue }, borne ? `J'ai mis la taille ${bout}, ${retenue} %.` : `Sous-titres à ${retenue} %.`);
}

/** Une opération d'habillage sur l'état : le nouvel état et la phrase, ou le refus (aucune version). */
export function appliquerHabillage(etat: EtatMonteur, op: OperationHabillage, x: ContexteHabillage): Issue {
  if (op.type !== "styleSousTitres") return { refus: "Pas encore possible : ce réglage n'est pas encore branché au chat." };
  const st = etat.reglages.sousTitres ?? {};
  if (op.taille !== undefined) return taille(etat, op.taille, x);
  if (op.couleur !== undefined) {
    if (op.couleur !== "corail" && op.couleur !== "sans") return { refus: REFUS_COULEUR };
    if (!x.maison) return { refus: "Pas encore possible : la couleur se règle avec les nouveaux sous-titres." };
    const sans = op.couleur === "sans";
    if (sans === (st.accent === "aucun")) return { refus: sans ? "Les sous-titres sont déjà sans couleur." : "Le mot dit est déjà en corail." };
    return avec(etat, { ...st, accent: sans ? "aucun" : undefined }, sans ? "Sous-titres sans couleur." : "Le mot dit revient en corail.");
  }
  if (op.retirer) {
    const debut = x.mots[op.retirer.debutMot];
    const fin = x.mots[op.retirer.finMot];
    if (!debut || !fin || fin.finPriseSec <= debut.debutPriseSec) return { refus: "Je n'ai pas trouvé ce passage." };
    const passage = { debutSec: debut.debutPriseSec, finSec: fin.finPriseSec };
    const retires = st.retires ?? [];
    if (retires.some((r) => r.debutSec <= passage.debutSec && r.finSec >= passage.finSec)) return { refus: "Les sous-titres sont déjà retirés ici." };
    const ou = debut.monteeSec !== null && fin.monteeSec !== null ? ` de ${horloge(debut.monteeSec)} à ${horloge(fin.monteeSec)}` : "";
    const autres = retires.filter((r) => r.debutSec < passage.debutSec || r.finSec > passage.finSec);
    return avec(etat, { ...st, retires: [...autres, passage].sort((a, b) => a.debutSec - b.debutSec) }, `Sous-titres retirés${ou}.`);
  }
  if (op.remettre) return st.retires?.length ? avec(etat, { ...st, retires: undefined }, "J'ai remis les sous-titres.") : { refus: "Aucun sous-titre n'est retiré." };
  return { refus: "Pas encore possible : la place se règle bientôt depuis le chat." };
}
