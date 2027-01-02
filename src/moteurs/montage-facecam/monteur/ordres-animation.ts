/**
 * D-23b, étapes 1 à 3 : les ordres d'animation dits au chat. PUR : aucun appel, aucun dépôt, aucun réglage. La phrase
 * ENTIÈRE est comprise, ou `null` (Claude décide). Rien n'est appliqué ici : des retouches sont préparées (A-11b).
 * Personne ne l'appelle encore. Les instants sont ceux de la vidéo MONTÉE.
 */
import { normaliser as forme } from "@/briques/coupes/texte";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { MODELE_SCENE } from "@/domaine/scene-inventee";
import { depuisElements, versTemps, type BlocAnimation, type MotMonte, type PlaquetteAncree } from "@/domaine/facecam-animation";
import { CATALOGUE_V4 } from "../../montage-facecam-animee/realisateur/catalogue-v4";
import type { RetoucheAnimation } from "../animation-retouches";
import { elementDuChoix, verifierChoix, type ChoixAnimation } from "../choix-animations";
import { adapterPlaquette } from "../plaquettes-face-camera";
import { horloge } from "./temps";

/** Ce qui est à l'écran, temps du montage. */
export interface AnimationVue {
  id: string;
  nom: string;
  debutSec: number;
  finSec: number;
  texte?: string;
  raison?: string;
}
export type LectureAnimation =
  | { retouches: RetoucheAnimation[]; phrase: string }
  /** Question, ambiguïté ou refus : rien ne change. */
  | { dire: string }
  | null;

export interface ContexteOrdreAnimation {
  vues: readonly AnimationVue[];
  mots: readonly MotMonte[];
  /** La lecture en cours, pour « cette animation ». */
  instantSec?: number;
  niveau: DosageMotion;
  dureeSec: number;
  occupes: readonly { debutSec: number; finSec: number }[];
  /** La marque de la commande : la durée d'une plaquette ajoutée suit le mouvement rendu. */
  mouvementUni?: boolean;
  /** Les plaquettes retirées par le chat, la dernière à la fin : « remets-la ». */
  retirees?: readonly PlaquetteAncree[];
}

const nomDe = (modele: string): string => modele === MODELE_SCENE ? "scène inventée" : CATALOGUE_V4.find((f) => f.id === modele)?.nom ?? modele;
/** La famille d'un nom français du catalogue. */
const familleDe = (nom: string): string => CATALOGUE_V4.find((f) => f.nom === nom)?.famille ?? "";

export function animationsVues(bloc: BlocAnimation, mots: readonly MotMonte[]): AnimationVue[] {
  return bloc.plaquettes
    .flatMap((p) => {
      const [e] = versTemps({ ...bloc, plaquettes: [p] }, mots);
      if (!e) return [];
      const texte = [e.nombre, ...(e.mots ?? []), ...(e.lignes ?? []).map((l) => l.texte)].filter((t) => t !== undefined && t !== "").join(" ");
      return [{ id: p.id, nom: nomDe(p.modele), debutSec: e.debut, finSec: e.fin, ...(texte ? { texte } : {}), ...(p.raison ? { raison: p.raison } : {}) }];
    })
    .sort((a, b) => a.debutSec - b.debutSec);
}

const simplifier = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, " ").replace(/[«»"“”]/g, " ").replace(/(?<=[a-z])-(?=[a-z])/g, " ").replace(/\s*[.!?]+\s*$/g, "").replace(/\s+/g, " ").trim();

const TEMPS = "(\\d{1,2}):([0-5]\\d)";
const secondes = (m: string, s: string) => Number(m) * 60 + Number(s);
const COMPTE: Record<string, number> = { deux: 2, trois: 3, quatre: 4, "2": 2, "3": 3, "4": 4 };
/** Les noms courants, par famille du catalogue. */
const FAMILLES: Record<string, string> = { liste: "liste", chiffre: "chiffre", badge: "badge", carte: "carte", etiquette: "etiquette", titre: "etiquette" };

const quand = (v: AnimationVue) => `${v.nom.toLowerCase()} à ${horloge(v.debutSec)}`;
const laquelle = (l: readonly AnimationVue[]) => {
  const texte = l.map(quand).join(", ");
  return { dire: `Laquelle ? ${texte.charAt(0).toUpperCase()}${texte.slice(1)}.` };
};

/** Le nom cité désigne ces animations ; `null` : ce n'est pas un nom d'animation. */
function parNom(nom: string, vues: readonly AnimationVue[]): AnimationVue[] | null {
  const famille = FAMILLES[nom];
  const exactes = vues.filter((v) => simplifier(v.nom) === nom);
  if (exactes.length) return exactes;
  if (famille) return vues.filter((v) => familleDe(v.nom) === famille || simplifier(v.nom).split(" ").includes(nom));
  return null;
}

/**
 * Quelle animation ? Celle de l'instant dit ; sinon celle de l'instant du lecteur ; sinon celle dont le nom est cité ;
 * sinon la seule ; sinon on demande. Jamais au hasard. `null` : la cible n'est pas comprise.
 */
function viser(cible: string, x: ContexteOrdreAnimation): { vue: AnimationVue } | { dire: string } | null {
  const m = new RegExp(`^(.+?)(?: a ${TEMPS})?$`).exec(cible);
  if (!m) return null;
  const nom = m[1].replace(/^(?:l |la |le |cette |ce |cet )/, "");
  const generique = nom === "animation" || nom === "la" || nom === "le";
  let candidates = generique ? [...x.vues] : parNom(nom, x.vues);
  if (!candidates) return null;
  // Rien ne correspond et la phrase ne parle pas d'animation (« enlève le titre ») : Claude décide.
  if (!candidates.length && !/\banimation\b/.test(cible)) return null;
  if (!x.vues.length) return { dire: "Il n'y a aucune animation dans cette vidéo." };
  if (!candidates.length) return { dire: `Je ne vois pas « ${nom} » dans les animations de cette vidéo.` };
  const a = (t: number) => candidates!.filter((v) => t >= Math.floor(v.debutSec) && t <= v.finSec);
  if (m[2] !== undefined) {
    const t = secondes(m[2], m[3]);
    candidates = a(t);
    if (!candidates.length) return { dire: `Je ne vois pas d'animation à ${horloge(t)}.` };
  } else if (x.instantSec !== undefined && /^(?:cette|ce|cet) /.test(m[1])) {
    const ici = a(x.instantSec);
    if (ici.length) candidates = ici;
  }
  return candidates.length === 1 ? { vue: candidates[0] } : laquelle(candidates);
}

/** Les mots qui portent ce texte. */
const motsDits = (texte: string, mots: readonly MotMonte[]) => mots.flatMap((m, i) => (forme(m.mot) === forme(texte) ? [i] : []));

/** Un mot dit une fois, ou précisé par un instant ; sinon la question ou le refus. */
function unMot(texte: string, t: number | undefined, mots: readonly MotMonte[]): { mot: number } | { dire: string } {
  const tous = motsDits(texte, mots);
  const trouves = t === undefined ? tous : tous.filter((i) => Math.abs(mots[i].debutSec - t) <= 2);
  if (!trouves.length) return { dire: `Je n'entends pas « ${texte} » ${t === undefined ? "dans la vidéo" : `à ${horloge(t)}`}.` };
  if (trouves.length > 1) return { dire: `Vous dites « ${texte} » plusieurs fois : à ${trouves.map((i) => horloge(mots[i].debutSec)).join(", ")}. Lequel ? Ajoutez l'instant.` };
  return { mot: trouves[0] };
}

const passagePris = (debutSec: number, finSec: number, x: ContexteOrdreAnimation, sauf?: string): string | null => {
  const pris = [...x.vues.filter((v) => v.id !== sauf), ...x.occupes].find((o) => debutSec < o.finSec && finSec > o.debutSec);
  return pris ? `Ce passage est déjà pris à ${horloge(pris.debutSec)}.` : null;
};

function deplacer(cible: string, mot: { mot: number } | { dire: string }, x: ContexteOrdreAnimation): LectureAnimation {
  const v = viser(cible, x);
  if (!v) return null;
  if ("dire" in v) return v;
  if ("dire" in mot) return mot;
  const debut = x.mots[mot.mot].debutSec;
  const refus = passagePris(debut, debut + (v.vue.finSec - v.vue.debutSec), x, v.vue.id);
  if (refus) return { dire: refus };
  return { retouches: [{ type: "deplacer", id: v.vue.id, mot: mot.mot }], phrase: `J'ai déplacé l'animation « ${v.vue.nom} » à ${horloge(debut)}.` };
}

/** Un chiffre DIT, sur son mot : la même vérification que pour le choix de Claude. */
function ajouterChiffre(texte: string, pourcent: boolean, t: number | undefined, x: ContexteOrdreAnimation): LectureAnimation {
  const ou = unMot(texte, t, x.mots);
  if ("dire" in ou) return ou;
  const nombre = Number(texte.replace(",", "."));
  const suivant = x.mots[ou.mot + 1]?.mot.replace(/[.,;:!?…]+$/g, "");
  const enPourcent = pourcent || /^(%|pour)/i.test(suivant ?? "");
  const choix: ChoixAnimation = {
    modele: enPourcent ? "JaugePourcentage" : "BadgeCompteur",
    mot: ou.mot,
    // La jauge monte par quatre paliers : quatre mots ; le badge en prend trois.
    motFin: Math.min(x.mots.length - 1, ou.mot + (enPourcent ? 3 : 2)),
    mots: [enPourcent ? "%" : suivant || texte],
    nombre,
    idee: "chiffre",
    raison: "Demandée au chat.",
  };
  const instant = horloge(x.mots[ou.mot].debutSec);
  const brut = elementDuChoix(choix, x.mots);
  // La durée face caméra (D-07) AVANT de chercher un passage pris et de poser.
  const adaptee = brut && adapterPlaquette(brut, x.dureeSec, x.mouvementUni === true);
  const element = adaptee && "element" in adaptee ? adaptee.element : null;
  const refus = element && passagePris(element.debut, element.fin, x);
  if (refus) return { dire: `${refus.slice(0, -1)} : je n'ajoute rien à ${instant}.` };
  const juge = verifierChoix({ choix: [choix], mots: x.mots, niveau: x.niveau, dureeSec: x.dureeSec, occupes: x.occupes });
  if (!element || !juge.bons.length) {
    const code = juge.fautes[0]?.code ?? "";
    const pourquoi = /^V3/.test(code) ? "c'est trop tôt, rien ne cache le début" : /^D15/.test(code) ? "ce chiffre n'est pas dit là" : "ce moment ne s'y prête pas";
    return { dire: `Je ne peux pas ajouter ce chiffre à ${instant} : ${pourquoi}.` };
  }
  const [plaquette] = depuisElements([element], x.mots, { moteur: "plaquettes-v4", niveau: x.niveau, numeroStyle: 0 }).plaquettes;
  return { retouches: [{ type: "ajouter", plaquette: { ...plaquette, raison: choix.raison } }], phrase: `J'ai ajouté le chiffre ${texte} à ${instant}.` };
}

/** Reconnaît l'ordre, sans regarder l'état : `null` si la phrase n'est pas, tout entière, un ordre d'animation. */
function reconnaitre(t: string, x: ContexteOrdreAnimation): (() => LectureAnimation) | null {
  let m: RegExpExecArray | null;

  if ((m = /^pourquoi (.+)$/.exec(t))) {
    const cible = m[1];
    if (viser(cible, x) === null) return null;
    return () => {
      const v = viser(cible, x);
      return v && ("dire" in v ? v : { dire: v.vue.raison ?? "Je n'ai pas gardé la raison de celle-ci." });
    };
  }

  if (/^(?:remets|remettre) (?:la|le|l animation|cette animation)$/.test(t)) {
    return () => {
      const derniere = x.retirees?.at(-1);
      if (!derniere) return { dire: "Je n'ai retiré aucune animation." };
      return { retouches: [{ type: "ajouter", plaquette: derniere }], phrase: `J'ai remis l'animation « ${nomDe(derniere.modele)} ».` };
    };
  }

  if ((m = /^(?:enleve|retire|supprime) les (\S+) premieres(?: animations)?$/.exec(t))) {
    const n = COMPTE[m[1]];
    if (!n) return null;
    return () => {
      if (x.vues.length < n) return { dire: `Il n'y a pas ${n} animations dans cette vidéo.` };
      return { retouches: x.vues.slice(0, n).map((v) => ({ type: "retirer", id: v.id })), phrase: `J'ai retiré les ${n} premières animations.` };
    };
  }

  if ((m = /^(?:enleve|retire|supprime) ((?:l |la |le |cette |ce |cet ).+)$/.exec(t))) {
    const cible = m[1];
    // « la liste », « la carte checklist », « cette animation » ; autre chose (« le début ») n'est pas un ordre d'animation.
    if (viser(cible, x) === null) return null;
    return () => {
      const v = viser(cible, x);
      if (!v || "dire" in v) return v;
      return { retouches: [{ type: "retirer", id: v.vue.id }], phrase: `J'ai retiré l'animation « ${v.vue.nom} » à ${horloge(v.vue.debutSec)}.` };
    };
  }

  if ((m = new RegExp(`^deplace (.+?) (?:(?:sur|quand je dis) (\\S+)(?: a ${TEMPS})?|a ${TEMPS})$`).exec(t))) {
    const [, cible, mot, min, sec, versMin, versSec] = m;
    if (viser(cible, x) === null) return null;
    return () => {
      if (mot) return deplacer(cible, unMot(mot, min ? secondes(min, sec) : undefined, x.mots), x);
      const a = secondes(versMin, versSec);
      const i = x.mots.findIndex((w) => w.debutSec >= a - 0.5);
      return deplacer(cible, i < 0 ? { dire: `La vidéo ne dure pas jusqu'à ${horloge(a)}.` } : { mot: i }, x);
    };
  }

  const NOMBRE = "(\\d+(?:[.,]\\d+)?)( ?%| pour cent)?";
  if ((m = new RegExp(`^(?:ajoute|mets) un chiffre quand je dis ${NOMBRE}(?: a ${TEMPS})?$`).exec(t)) || (m = new RegExp(`^ajoute ${NOMBRE}(?: a ${TEMPS})?$`).exec(t))) {
    const [, texte, pourcent, min, sec] = m;
    return () => ajouterChiffre(texte, pourcent !== undefined, min ? secondes(min, sec) : undefined, x);
  }

  // Une liste ou un chiffre sans valeur dite (« une liste à 0:30 ») : c'est à Claude d'en écrire le contenu.
  return null;
}

export function lireOrdreAnimation(demande: string, x: ContexteOrdreAnimation): LectureAnimation {
  const ordre = reconnaitre(simplifier(demande), x);
  if (!ordre) return null;
  if (x.niveau === "aucun") return { dire: "Les animations sont coupées : dites « plus d'animations » d'abord." };
  return ordre();
}
