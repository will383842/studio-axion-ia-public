/**
 * LES RETOUCHES DE L'ANIMATION (fiche A-11b, partie pure) : changer le niveau, retirer, déplacer, modifier ou ajouter une
 * plaquette, sans aucun appel payant. PUR : aucun réseau, aucune date, aucun hasard. Personne ne l'appelle encore.
 *
 * `reserve` : les plaquettes acceptées mais hors budget. Monter le niveau y puise ; le baisser y range, devant.
 */
import { z } from "zod";
import { choisirDansBudget, nombrePermis, type CandidatAnimation } from "@/briques/dosage-motion/budgets";
import { DOSAGES, type DosageMotion } from "@/briques/dosage-motion/types";
import { lireBlocAnimation, versTemps, type BlocAnimation, type MotMonte, type PlaquetteAncree } from "@/domaine/facecam-animation";
import { schemaElementV4 } from "@/domaine/facecam-animee/plan";
import { ficheV4 } from "../montage-facecam-animee/realisateur/catalogue-v4";

export type RetoucheAnimation =
  | { type: "niveau"; niveau: DosageMotion }
  | { type: "retirer"; id: string }
  /** `mot` : indice dans les mots montés. */
  | { type: "deplacer"; id: string; mot: number }
  | { type: "modifier"; id: string; contenu: Partial<PlaquetteAncree["contenu"]> }
  | { type: "ajouter"; plaquette: PlaquetteAncree };

export interface RetoucheIgnoree {
  type: string;
  raison: "introuvable" | "mot-absent" | "invalide";
}

export const RESERVE_MAX = 60;

const schemaContenu = schemaElementV4.omit({ id: true, debut: true, fin: true, motIndex: true });

/** La plaquette relue par le contrat ; `null` si elle n'en a pas la forme. */
const plaquetteLue = (p: unknown): PlaquetteAncree | null =>
  lireBlocAnimation({ version: 1, moteur: "plaquettes-v4", niveau: "aucun", numeroStyle: 0, plaquettes: [p] })?.plaquettes[0] ?? null;

const schemaRetouche = z.discriminatedUnion("type", [
  z.object({ type: z.literal("niveau"), niveau: z.enum(DOSAGES) }),
  z.object({ type: z.literal("retirer"), id: z.string().min(1) }),
  z.object({ type: z.literal("deplacer"), id: z.string().min(1), mot: z.number().int() }),
  z.object({ type: z.literal("modifier"), id: z.string().min(1), contenu: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal("ajouter"), plaquette: z.unknown() }),
]);

/** `entrees.facecamAnimationRetouches` ; ce qui est illisible est ignoré. */
export function lireRetouches(entrees: Record<string, unknown> | undefined): RetoucheAnimation[] {
  const brut = entrees?.facecamAnimationRetouches;
  if (!Array.isArray(brut)) return [];
  return brut.flatMap((x): RetoucheAnimation[] => {
    const lu = schemaRetouche.safeParse(x);
    if (!lu.success) return [];
    if (lu.data.type !== "ajouter") return [lu.data as RetoucheAnimation];
    const plaquette = plaquetteLue(lu.data.plaquette);
    return plaquette ? [{ type: "ajouter", plaquette }] : [];
  });
}

const motsPresents = (p: PlaquetteAncree, mots: readonly MotMonte[]) => !!mots[p.motDebut] && !!mots[p.motFin] && p.ancres.every((a) => !!mots[a.ancre.mot]);

/** Même animation, à l'identifiant près. */
const empreinte = (p: PlaquetteAncree) => JSON.stringify([p.modele, p.motDebut, p.motFin, p.contenu.mots, p.contenu.lignes?.map((l) => l.texte), p.contenu.nombre]);

function idLibre(pris: readonly PlaquetteAncree[]): string {
  const ids = new Set(pris.map((p) => p.id));
  let n = 1;
  while (ids.has(`p${n}`)) n++;
  return `p${n}`;
}

export function appliquerRetouches(x: {
  bloc: BlocAnimation;
  reserve: readonly PlaquetteAncree[];
  retouches: readonly RetoucheAnimation[];
  mots: readonly MotMonte[];
}): { bloc: BlocAnimation; reserve: PlaquetteAncree[]; ignorees: RetoucheIgnoree[]; phrase?: string } {
  const { mots } = x;
  const dureeSec = mots.at(-1)?.finSec ?? 0;
  let plaquettes = [...x.bloc.plaquettes];
  let reserve = [...x.reserve];
  let niveau = x.bloc.niveau;
  let phrase: string | undefined;
  const ignorees: RetoucheIgnoree[] = [];
  /** Demandées par la personne : le budget ne les retire jamais. */
  const ajoutees = new Set<string>();

  const candidat = (p: PlaquetteAncree): CandidatAnimation => {
    const [e] = versTemps({ ...x.bloc, plaquettes: [p] }, mots);
    const fiche = ficheV4(p.modele);
    // Un mot absent : instants illisibles, le budget l'écarte.
    return { id: p.id, debutSec: e?.debut ?? NaN, finSec: e?.fin ?? NaN, pleinEcran: fiche?.actif === true && fiche.couvreVisage };
  };
  const dansLOrdre = (l: PlaquetteAncree[]) => l.sort((a, b) => a.motDebut - b.motDebut);

  const changerNiveau = (cible: DosageMotion) => {
    const avant = niveau;
    niveau = cible;
    phrase = undefined;
    // « Aucune » : rien n'est déplacé, pour pouvoir revenir.
    if (cible === "aucun" || cible === avant) return;
    const monte = avant === "aucun" || DOSAGES.indexOf(cible) > DOSAGES.indexOf(avant);
    if (avant === "aucun" || !monte) {
      const libres = plaquettes.filter((p) => !ajoutees.has(p.id));
      const { gardes } = choisirDansBudget(libres.map(candidat), cible, dureeSec, plaquettes.filter((p) => ajoutees.has(p.id)).map(candidat));
      const ids = new Set(gardes.map((c) => c.id));
      const rangees = libres.filter((p) => !ids.has(p.id));
      plaquettes = plaquettes.filter((p) => !rangees.includes(p));
      reserve = [...rangees, ...reserve];
    }
    if (!monte) return;
    // Dans l'ordre de la réserve : ce qui vient d'être rangé revient d'abord.
    const restantes: PlaquetteAncree[] = [];
    for (const p of reserve) {
      if (choisirDansBudget([candidat(p)], cible, dureeSec, plaquettes.map(candidat)).gardes.length) plaquettes.push(p);
      else restantes.push(p);
    }
    reserve = restantes;
    dansLOrdre(plaquettes);
    const n = plaquettes.length;
    if (n < nombrePermis(cible, dureeSec).max) {
      phrase = n === 0 ? "Aucune animation n'est possible dans cette vidéo." : n === 1 ? "J'ai mis la seule animation possible dans cette vidéo." : `J'ai mis les ${n} animations possibles dans cette vidéo.`;
    }
  };

  for (const r of x.retouches) {
    const ignorer = (raison: RetoucheIgnoree["raison"]) => void ignorees.push({ type: r.type, raison });
    if (r.type === "niveau") {
      if (DOSAGES.includes(r.niveau)) changerNiveau(r.niveau);
      else ignorer("invalide");
    } else if (r.type === "ajouter") {
      const p = plaquetteLue(r.plaquette);
      if (!p) ignorer("invalide");
      else if (!motsPresents(p, mots)) ignorer("mot-absent");
      else {
        const deja = [...plaquettes, ...reserve].find((q) => empreinte(q) === empreinte(p));
        const posee = deja ?? { ...p, id: idLibre([...plaquettes, ...reserve]) };
        ajoutees.add(posee.id);
        reserve = reserve.filter((q) => q !== deja);
        if (!deja || !plaquettes.includes(deja)) dansLOrdre((plaquettes = [...plaquettes, posee]));
      }
    } else if (r.type === "retirer") {
      const reste = plaquettes.filter((p) => p.id !== r.id);
      const resteReserve = reserve.filter((p) => p.id !== r.id);
      if (reste.length === plaquettes.length && resteReserve.length === reserve.length) ignorer("introuvable");
      [plaquettes, reserve] = [reste, resteReserve];
    } else {
      const i = plaquettes.findIndex((p) => p.id === r.id);
      const p = plaquettes[i];
      if (!p) ignorer("introuvable");
      else if (r.type === "deplacer") {
        const saut = r.mot - p.motDebut;
        const portee: PlaquetteAncree = {
          ...p,
          motDebut: r.mot,
          motFin: Math.min(mots.length - 1, p.motFin + saut),
          ancres: p.ancres.map((a) => ({ ...a, ancre: { ...a.ancre, mot: a.ancre.mot + saut } })),
        };
        delete portee.reportDebutSec;
        if (!motsPresents(portee, mots)) ignorer("mot-absent");
        else plaquettes[i] = portee;
      } else {
        // Un instant déjà accroché à un mot le reste : seule son écriture change.
        const contenu = schemaContenu.safeParse({ ...p.contenu, ...r.contenu });
        if (!contenu.success) ignorer("invalide");
        else plaquettes[i] = { ...p, contenu: contenu.data };
      }
    }
  }
  return { bloc: { ...x.bloc, niveau, plaquettes }, reserve: reserve.slice(0, RESERVE_MAX), ignorees, ...(phrase ? { phrase } : {}) };
}
