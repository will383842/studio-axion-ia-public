/** D-15 : les défauts que le CODE mesure sans lire de pixels. PUR. */
import { visageDuPlan, visagePx, type PlanFormat } from "@/briques/formats-facecam/cadrage";
import { controlerFormat, type ControleFormat, type TypeDefautFormat } from "@/briques/formats-facecam/controle";
import { rectanglesEcranPartage, versImageFinale } from "@/briques/formats-facecam/ecran-partage";
import { seRecouvrent } from "@/briques/formats-facecam/zones";
import { echantillonsEntre, type PisteVisage } from "@/briques/realisation";
import type { EtatChaine } from "./chaine";
import type { ElementRelu } from "./relecture-deux-passes";

export type DefautMesure = "visage-couvert" | "sous-titres-sur-visage" | "hors-cadre" | "lecture-trop-courte" | "clignote" | "noir" | "peu-lisible";

/** Temps de lecture voulu par mot affiché. */
export const LECTURE_SEC_PAR_MOT = 0.3;

/** Défauts du contrôle de format (relu, jamais recalculé) qui nous concernent ; `carte` : ils visent l'élément posé. */
const DU_FORMAT: Partial<Record<TypeDefautFormat, { defaut: DefautMesure; carte: boolean }>> = {
  "carte-sur-visage": { defaut: "visage-couvert", carte: true },
  "carte-hors-image": { defaut: "hors-cadre", carte: true },
  "sous-titres-sur-visage": { defaut: "sous-titres-sur-visage", carte: false },
  "sous-titres-hors-zone": { defaut: "hors-cadre", carte: false },
  "sous-titres-hors-colonne": { defaut: "hors-cadre", carte: false },
};

const nombreDeMots = (textes: string[]) => textes.join(" ").split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;
const milieu = (x: { debutSec: number; finSec: number }) => +((x.debutSec + x.finSec) / 2).toFixed(3);

/** D-15b : les sous-titres sont ivoire. Contraste voulu, et part de fonds trop clairs tolérée. Chiffres provisoires. */
const LUMINANCE_IVOIRE = 0.94;
const CONTRASTE_MIN = 3;
const PART_PEU_LISIBLE = 0.25;

/** La mesure rend une « clarté » (gris de 0 à 1) : le contraste se calcule en luminance. */
const contraste = (clarte: number) => (LUMINANCE_IVOIRE + 0.05) / ((clarte <= 0.04045 ? clarte / 12.92 : ((clarte + 0.055) / 1.055) ** 2.4) + 0.05);

/** D-15b : les défauts lus dans les mesures de l'export (`finie`). Mesure absente : aucun défaut. */
function defautsDeLImage(finie: Record<string, number>, elements: readonly ElementRelu[]): { elementId: string | null; defaut: DefautMesure; instantSec: number }[] {
  const r: { elementId: string | null; defaut: DefautMesure; instantSec: number }[] = [];
  for (const [nom, defaut] of [["clignotement", "clignote"], ["noir", "noir"]] as const) {
    for (let i = 1; i <= (finie[`${nom}s`] ?? 0); i++) {
      const debutSec = finie[`${nom}${i}Debut`];
      const finSec = finie[`${nom}${i}Fin`];
      if (debutSec === undefined || finSec === undefined) continue;
      const commun = (e: ElementRelu) => Math.min(e.finSec, finSec) - Math.max(e.debutSec, debutSec);
      const e = [...elements].sort((a, b) => commun(b) - commun(a))[0];
      r.push({ elementId: e && commun(e) > 1e-3 ? e.id : null, defaut, instantSec: milieu({ debutSec, finSec }) });
    }
  }
  const fonds = Object.entries(finie).flatMap(([cle, v]) => (/^fondTexte\d+$/.test(cle) ? [v] : []));
  if (fonds.filter((v) => contraste(v) < CONTRASTE_MIN).length > PART_PEU_LISIBLE * fonds.length) r.push({ elementId: null, defaut: "peu-lisible", instantSec: 0 });
  return r;
}

export function mesurer(x: { elements: readonly ElementRelu[]; visageCache: readonly { elementId: string }[]; format: ControleFormat | null; finie?: Record<string, number> }): { elementId: string | null; defaut: DefautMesure; instantSec: number }[] {
  const r: { elementId: string | null; defaut: DefautMesure; instantSec: number }[] = [];
  for (const id of new Set(x.visageCache.map((v) => v.elementId))) {
    const e = x.elements.find((y) => y.id === id);
    r.push({ elementId: id, defaut: "visage-couvert", instantSec: e ? milieu(e) : 0 });
  }
  for (const d of x.format?.defauts ?? []) {
    const regle = DU_FORMAT[d.type];
    if (!regle) continue;
    const e = regle.carte ? x.elements.find((y) => y.sorte !== "animation" && Math.min(y.finSec, d.finSec) - Math.max(y.debutSec, d.debutSec) > 1e-3) : undefined;
    r.push({ elementId: e?.id ?? null, defaut: regle.defaut, instantSec: milieu(d) });
  }
  for (const e of x.elements) {
    if (e.finSec - e.debutSec + 1e-3 < LECTURE_SEC_PAR_MOT * nombreDeMots(e.textes)) r.push({ elementId: e.id, defaut: "lecture-trop-courte", instantSec: milieu(e) });
  }
  r.push(...defautsDeLImage(x.finie ?? {}, x.elements));
  return r;
}

/**
 * Le contrôle de format du 9:16 habillé : les plans avec le visage mesuré, découpés aux bords des cartes pour qu'un
 * écart vise la bonne. Habillage absent, multicaméra ou piste illisible : rien (aucune preuve). Les mises en page
 * (côté, vignette) déplacent le visage exprès : leurs moments sont exclus.
 */
export function controleVertical(etat: EtatChaine, piste: PisteVisage | null | undefined, o: { sousTitres: boolean }): ControleFormat | null {
  const hab = etat.habillage;
  if (!hab || hab.abandonne || etat.multicamera?.piste || !piste?.largeurSource || !piste.hauteurSource) return null;
  const source = { largeur: piste.largeurSource, hauteur: piste.hauteurSource };
  const sup = hab.base.supplements;
  const partages = sup?.ecransPartages ?? [];
  const pleins = sup?.cartesPleinEcran ?? [];
  const enPage = hab.base.supplementsMiseEnPage?.misesEnPage ?? [];
  const bords = [...partages, ...pleins, ...enPage].flatMap((x) => [x.debutSec, x.finSec]);
  const plans = (etat.plans ?? []).flatMap((p): PlanFormat[] => {
    if (!echantillonsEntre(piste, p.priseDebutSec, p.priseFinSec).length) return [];
    const { boite, yeuxX, yeuxY } = visageDuPlan(p, source, piste);
    const [gauche, haut, largeur, hauteur] = boite;
    const { cadre } = p;
    const x = (v: number) => (v * source.largeur - cadre.x) / cadre.largeur;
    const y = (v: number) => (v * source.hauteur - cadre.y) / cadre.hauteur;
    const format: PlanFormat = {
      ...p,
      ratio: "9:16",
      yeuxLargeur: x(yeuxX),
      yeuxHauteur: y(yeuxY),
      visage: [x(gauche), y(haut), (largeur * source.largeur) / cadre.largeur, (hauteur * source.hauteur) / cadre.hauteur],
      agrandissement: 1,
    };
    const instants = [p.debutSec, ...bords.filter((t) => t > p.debutSec + 1e-3 && t < p.finSec - 1e-3).sort((a, b) => a - b), p.finSec];
    return instants.slice(1).map((finSec, i) => ({ ...format, debutSec: instants[i]!, finSec }));
  });
  const visibles = plans.filter((p) => !enPage.some((m) => p.debutSec >= m.debutSec - 1e-3 && p.finSec <= m.finSec + 1e-3));
  if (!visibles.length) return null;
  const controle = controlerFormat({
    ratio: "9:16",
    plans: visibles,
    ...(o.sousTitres && sup?.positionSousTitresPct !== undefined
      ? { sousTitres: { centrePct: sup.positionSousTitresPct, jonctions: partages.flatMap((x) => (x.ligne ? [{ debutSec: x.debutSec, finSec: x.finSec, centrePct: x.ligne.centrePct }] : [])) } }
      : {}),
    ecransPartages: partages.map((x) => ({ debutSec: x.debutSec, finSec: x.finSec, placement: { sourceY: "sourceY" in x ? x.sourceY : 0 } })),
    cartesPleinEcran: pleins,
  });
  // « Carte sur le visage » : le contrôle compte la marge des cheveux ; ici seul le visage lui-même fait retirer.
  const { carte } = rectanglesEcranPartage("9:16");
  const chevauche = (a: { debutSec: number; finSec: number }, b: { debutSec: number; finSec: number }) => Math.min(a.finSec, b.finSec) - Math.max(a.debutSec, b.debutSec) > 1e-3;
  const surLeVisage = (d: { debutSec: number; finSec: number }) =>
    visibles.some((p) => {
      const partage = partages.find((x) => chevauche(x, p));
      if (!partage || Math.abs(p.debutSec - d.debutSec) > 1e-3 || Math.abs(p.finSec - d.finSec) > 1e-3) return false;
      const v = visagePx(p);
      const coin = versImageFinale("9:16", { sourceY: "sourceY" in partage ? partage.sourceY : 0 }, v);
      return seRecouvrent({ ...coin, largeur: v.largeur, hauteur: v.hauteur }, carte);
    });
  return { ...controle, defauts: controle.defauts.filter((d) => d.type !== "carte-sur-visage" || surLeVisage(d)) };
}
