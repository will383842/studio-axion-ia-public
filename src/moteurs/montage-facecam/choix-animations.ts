/**
 * CHOISIR LES BONS MOMENTS (fiche D-06, partie pure) : la forme de la réponse, le nombre demandé et la vérification de
 * chaque choix. PUR : aucun réseau, aucune date, aucun hasard. Personne ne l'appelle encore.
 *
 * Claude donne des NUMÉROS DE MOTS, jamais des secondes : les instants sont calculés ici.
 */
import { z } from "zod";
import { BUDGETS_ANIMATION, nombrePermis } from "@/briques/dosage-motion/budgets";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { normaliser } from "@/briques/coupes/texte";
import type { MotMonte } from "@/domaine/facecam-animation";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { catalogueV4Ouvert, ficheV4Ouverte, ID_TITRE_FIXE } from "../montage-facecam-animee/realisateur/catalogue-v4-extensions";
import { controlerSuiteV4, resoudreElementsV4 } from "../montage-facecam-animee/realisateur/regles-v4";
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

function fautesDUnChoix(c: ChoixAnimation, mots: readonly MotMonte[], dureeSec: number, occupes: readonly { debutSec: number; finSec: number }[], nomsInterdits: readonly string[], mouvementUni: boolean): Faute[] {
  if (!motsDuChoixValides(c, mots)) return [{ code: "C3", message: `mot hors de la liste (les mots vont de 0 à ${mots.length - 1})` }];
  const fautes: Faute[] = [];
  const raison = c.raison?.trim() ?? "";
  if (!raison || raison.length > RAISON_MAX) fautes.push({ code: "C2", message: `raison absente ou de plus de ${RAISON_MAX} caractères` });
  const element = elementDuChoix(c, mots);
  if (!element) return [...fautes, { code: "D0", message: `modèle « ${c.modele} » inconnu` }];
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
  return fautes;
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
  const fautes: { rang: number; code: string; message: string }[] = [];
  x.choix.forEach((c, i) => {
    const trouvees = fautesDUnChoix(c, x.mots, x.dureeSec, x.occupes, x.nomsInterdits ?? [], x.mouvementUni === true);
    if (!trouvees.length && bons.length >= max + reserve) trouvees.push({ code: "C1", message: `trop d'animations : ${max + reserve} au plus` });
    if (trouvees.length) fautes.push(...trouvees.map((f) => ({ rang: i + 1, ...f })));
    else bons.push(c);
  });
  return { bons, fautes };
}
