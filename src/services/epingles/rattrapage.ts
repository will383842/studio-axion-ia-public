/**
 * St-4 · RATTRAPAGE DES ÉPINGLES DÉJÀ FAITES sur le site (plan § 0.6, § 8, D10, D11). MODE ESSAI PAR DÉFAUT : aucune écriture, aucun appel
 * réseau, même interrupteur allumé ; la fonction rend des listes pour que le propriétaire du projet décide.
 *
 * Listes : éligibles (maison, sans personne : « partent telles quelles »), photo de Williams, fond de tiers avec crédit (« partent après crédit
 * du photographe »), fond de tiers sans crédit ni source, sujet faible « lien à vérifier d'abord », sujet faible « gardée » (recommandation
 * « Pinterest seulement »), sans emplacement (page hors liste), sans image (rapatriée de Zernio : « exclue : pas d'image »), autres.
 *
 * Envoi RÉEL : seulement avec `reel: true` (action explicite du propriétaire) ET l'interrupteur `epingles.surSite` allumé. Il ne met en
 * file QUE la liste « éligibles » (maison) ; photo de Williams et fonds de tiers attendent D3 / D10, le sujet faible attend la vérification
 * du lien. Retour arrière : `brancherRetrait` (DELETE par `visuelId`) ; l'interrupteur éteint arrête le tour.
 * Les listes de sujet faible viennent du réglage `epingles.sujetFaible` (liste tenue hors dépôt) : `{ aVerifier: string[], gardees: string[] }`.
 */
import "server-only";
import { depots, lireParametre } from "../_commun";
import { brancherChangement, declarationDuSite, evaluerEpingleSite, interrupteurAllume, type OptionsBranchement } from "./branchements-site";

export const PARAM_SUJET_FAIBLE = "epingles.sujetFaible";

export interface LigneRattrapage {
  visuelId: string;
  titre: string;
  lien: string;
  motifs: string[];
}

export interface ListesRattrapage {
  eligibles: LigneRattrapage[];
  photoWilliams: LigneRattrapage[];
  tiersAvecCredit: LigneRattrapage[];
  tiersSansCredit: LigneRattrapage[];
  sujetFaibleAVerifier: LigneRattrapage[];
  sujetFaibleGardee: LigneRattrapage[];
  sansEmplacement: LigneRattrapage[];
  sansImage: LigneRattrapage[];
  autres: LigneRattrapage[];
}

export type ResultatRattrapage = ListesRattrapage & { mode: "essai" | "reel"; misEnFile: number; saute?: "eteint" };

export interface OptionsRattrapage extends Pick<OptionsBranchement, "notifier" | "maintenantMs"> {
  /** Action explicite du propriétaire : envoi réel. Sans elle, c'est un essai. */
  reel?: boolean;
}

const vide = (): ListesRattrapage => ({ eligibles: [], photoWilliams: [], tiersAvecCredit: [], tiersSansCredit: [], sujetFaibleAVerifier: [], sujetFaibleGardee: [], sansEmplacement: [], sansImage: [], autres: [] });

/** Pas de `.catch` : si la lecture du réglage échoue, l'erreur remonte et rien ne part (sinon « à vérifier » et « gardées » partiraient comme éligibles). */
async function sujetFaible(): Promise<{ aVerifier: Set<string>; gardees: Set<string> }> {
  const v = await lireParametre<{ aVerifier?: unknown; gardees?: unknown } | null>(PARAM_SUJET_FAIBLE, null);
  const liste = (x: unknown) => new Set(Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : []);
  return { aVerifier: liste(v?.aVerifier), gardees: liste(v?.gardees) };
}

export async function rattraperEpinglesSurSite(o: OptionsRattrapage = {}): Promise<ResultatRattrapage> {
  const listes = vide();
  const faibles = await sujetFaible();
  const visuels = await depots().visuels.lister((v) => v.famille === "epingle" && !!v.epingle && !v.corbeilleLe);
  for (const v of visuels) {
    const ligne = (motifs: string[]): LigneRattrapage => ({ visuelId: v.id, titre: v.epingle!.titre, lien: v.epingle!.lien, motifs });
    if (faibles.gardees.has(v.id)) { listes.sujetFaibleGardee.push(ligne(["sujet faible, gardée faute de meilleure page : Pinterest seulement"])); continue; }
    if (faibles.aVerifier.has(v.id)) { listes.sujetFaibleAVerifier.push(ligne(["sujet faible : lien à vérifier d'abord"])); continue; }
    const r = await evaluerEpingleSite(v.id);
    if (!r.vu) continue;
    if (r.eligible) {
      const { source, personne } = r.entree;
      if (personne === "williams" || source === "photo-williams") listes.photoWilliams.push(ligne([]));
      else if (typeof source === "object") listes.tiersAvecCredit.push(ligne([]));
      else listes.eligibles.push(ligne([]));
      continue;
    }
    const motifs = r.motifs;
    const declaration = await declarationDuSite(v.id);
    const source = declaration?.sourceImage;
    if (motifs.some((m) => m.startsWith("exclue : pas d'image"))) listes.sansImage.push(ligne(motifs));
    else if (motifs.some((m) => m.startsWith("page sans emplacement") || m.startsWith("lien hors du site"))) listes.sansEmplacement.push(ligne(motifs));
    else if (declaration && (source === undefined || (typeof source === "object" && motifs.some((m) => m.startsWith("source Unsplash"))))) listes.tiersSansCredit.push(ligne(motifs));
    else listes.autres.push(ligne(motifs));
  }

  if (!o.reel) return { mode: "essai", misEnFile: 0, ...listes };
  if (!(await interrupteurAllume())) return { mode: "reel", saute: "eteint", misEnFile: 0, ...listes };
  let misEnFile = 0;
  for (const e of listes.eligibles) {
    const r = await brancherChangement(e.visuelId, { notifier: o.notifier, maintenantMs: o.maintenantMs });
    if (r.action === "mis-en-file") misEnFile++;
  }
  return { mode: "reel", misEnFile, ...listes };
}
