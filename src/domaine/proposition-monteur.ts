/**
 * D-25 : « VOICI CE QUE J'AI COMPRIS ». PUR : aucun appel, aucun dépôt. Les trois listes d'un message au monteur, le
 * retrait d'une ligne et ce qu'il reste à lancer. Aucun appelant tant que le chat n'est pas branché.
 */
import type { RatioFacecam } from "@/briques/formats-facecam/ratios";
import { phraseReglages, type ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import type { RemarqueFacecam } from "@/domaine/remarques-facecam";
import type { Id } from "@/domaine/types";
import type { OuvertureFacecam } from "@/domaine/facecam";
import type { RetoucheAnimation } from "@/moteurs/montage-facecam/animation-retouches";
import { annulerConsigne, type EtatMonteur, type ReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";

/** Ce qui change les entrées de la version sans passer par l'état du montage (D-24c, D-23b, X-33b). */
export type ChangementEntrees = { entrees: "sans-logos" | "avec-logos" | "relire" } | { animations: RetoucheAnimation[] } | { ouverture: OuvertureFacecam | "origine" }
  | { bruitages: "couper"; niveauAvant: string }
  | { bruitages: "remettre" };

export interface LigneProposition {
  id: string;
  sorte: "fait" | "impossible" | "preciser";
  texte: string;
  retiree?: true;
  source: { consigneId: string } | { reglages: ReglagesEcran } | { formats: RatioFacecam[] } | { sousTitres: true } | { montage: true } | { couverture: true } | ChangementEntrees | null;
}

export interface Proposition {
  id: Id;
  versionDepart: Id;
  message: string;
  lignes: LigneProposition[];
  etat: "prete" | "lancee" | "remplacee" | "perimee";
  versionId?: Id;
}

/** Ce qu'il faut pour lancer, jamais envoyé à l'écran. */
export interface SuiteProposition {
  etatApres?: EtatMonteur;
  aDeposer: { cle: string; contenu: unknown }[];
  garderPourLesProchaines: boolean;
  /** Corrections de sous-titres d'avant ce message : rendues si leur ligne est retirée. */
  correctionsAvant?: ReglagesMonteur["correctionsSousTitres"];
  /** Titre de couverture demandé : changé au lancement seulement. */
  titreCouverture?: string;
  /** X-19b : les remarques de cette proposition, relues telles quelles si la vidéo a changé. */
  remarques?: RemarqueFacecam[];
}

export function lignesDe(x: {
  dits: readonly string[];
  resumes: readonly { consigneId: string; resume: string; comprise: boolean }[];
  refus: readonly string[];
  demandes: readonly string[];
  reglages?: ReglagesEcran;
  formats?: RatioFacecam[];
  /** La phrase des corrections de sous-titres faites sans Claude. */
  sousTitres?: string;
  /** Ce qui change l'état sans consigne (coupes, habillage, carte expliquée) : UNE ligne, retirée d'un bloc. */
  montage?: readonly string[];
  /** Nouveau titre de couverture. */
  couverture?: string;
  changement?: { texte: string; source: ChangementEntrees };
}): LigneProposition[] {
  const fait = (texte: string, source: LigneProposition["source"]) => ({ sorte: "fait" as const, texte, source });
  const autre = (sorte: "impossible" | "preciser") => (texte: string) => ({ sorte, texte, source: null });
  const reglages = Object.keys(x.reglages ?? {}).map((cle) => {
    const un = { [cle]: x.reglages![cle as keyof ReglagesEcran] } as ReglagesEcran;
    return fait(phraseReglages(un), { reglages: un });
  });
  return [
    ...x.resumes.filter((r) => r.comprise).map((r) => fait(r.resume, { consigneId: r.consigneId })),
    ...reglages,
    ...(x.formats ?? []).map((f) => fait(`Ajouter le format ${f}.`, { formats: [f] })),
    ...(x.sousTitres ? [fait(x.sousTitres, { sousTitres: true })] : []),
    // L'état proposé ne se découpe pas changement par changement : une seule ligne, sinon « Retirer » ne retirerait rien.
    ...(x.montage?.length ? [fait(x.montage.join(" "), { montage: true })] : []),
    ...(x.couverture ? [fait(`Titre de la couverture : « ${x.couverture} ».`, { couverture: true })] : []),
    ...(x.changement ? [fait(x.changement.texte, x.changement.source)] : []),
    ...[...x.dits, ...x.refus].map(autre("impossible")),
    ...[...x.resumes.filter((r) => !r.comprise).map((r) => r.resume), ...x.demandes].map(autre("preciser")),
  ].map((l, i) => ({ id: `l${i + 1}`, ...l }));
}

/** Seule une ligne « Je fais » se retire. Rien n'est modifié en place. */
export function retirerLigne(p: Proposition, ligneId: string): Proposition {
  return { ...p, lignes: p.lignes.map((l) => (l.id === ligneId && l.sorte === "fait" ? { ...l, retiree: true } : l)) };
}

/**
 * Ce que « Lancer » fabrique ; `null` : plus rien à faire. Les consignes retirées sont annulées de la DERNIÈRE à la
 * première : deux consignes sur le même réglage rendent bien la valeur de départ.
 */
export function aLancer(p: Proposition, s: SuiteProposition): { etat?: EtatMonteur; reglages?: ReglagesEcran; formats?: RatioFacecam[]; couverture?: true; changements?: ChangementEntrees[] } | null {
  const gardees = p.lignes.filter((l) => l.sorte === "fait" && !l.retiree);
  if (!gardees.length) return null;
  const retirees = p.lignes.filter((l) => l.retiree).reverse();

  let etat: EtatMonteur | undefined;
  if (s.etatApres && gardees.some((l) => l.source && ("consigneId" in l.source || "sousTitres" in l.source || "montage" in l.source))) {
    etat = s.etatApres;
    for (const { source } of retirees) {
      if (source && "consigneId" in source) etat = annulerConsigne(etat, source.consigneId);
      if (source && "sousTitres" in source) etat = { ...etat, reglages: { ...etat.reglages, correctionsSousTitres: s.correctionsAvant ?? [] } };
    }
  }
  const reglages: ReglagesEcran = Object.assign({}, ...gardees.map((l) => (l.source && "reglages" in l.source ? l.source.reglages : {})));
  const formats = gardees.flatMap((l) => (l.source && "formats" in l.source ? l.source.formats : []));
  const changements = gardees.flatMap((l) => (l.source && ("entrees" in l.source || "animations" in l.source || "ouverture" in l.source || "bruitages" in l.source) ? [l.source] : []));
  return {
    ...(changements.length ? { changements } : {}),
    ...(etat ? { etat } : {}),
    ...(Object.keys(reglages).length ? { reglages } : {}),
    ...(formats.length ? { formats } : {}),
    ...(gardees.some((l) => l.source && "couverture" in l.source) ? { couverture: true as const } : {}),
  };
}
