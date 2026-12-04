/**
 * St-3 · COMPARAISON QUOTIDIENNE avec le site et « Tout renvoyer » (plan § 2.5). ÉTEINTS PAR DÉFAUT (`epingles.surSite`).
 * La comparaison lit la liste signée des images actives du site (GET), la confronte aux épingles éligibles du Studio, remet un `publier`
 * ou un `retirer` en file pour chaque écart, et ALERTE (cloche du Studio ; e-mail « technique » au-delà de 5 écarts). Elle n'envoie
 * rien elle-même : seul le tour de la file parle au site. Une épingle dont le texte est refusé (prix, mot interdit) n'est pas remise en
 * file : l'émetteur alerte avec la raison. Site illisible : aucune file touchée.
 * Les épingles du réglage `epingles.sujetFaible` ne sont pas remises en file par la comparaison (retraits inchangés).
 * « Tout renvoyer » remet toutes les épingles éligibles en file (reconstruction du volume du site depuis le Studio).
 */
import "server-only";
import { calculerEcart, type ImageEligible } from "@/domaine/epingles/ecart";
import { epinglesSiteDepuisEnv, type ClientEtatEpingles } from "@/fournisseurs/site/epingles";
import { depots } from "../_commun";
import { alerter, lireEnvoiEpingle, mettreRetraitEnFile, type OptionsTourEpingles } from "../envois-epingles-site";
import { brancherChangement, evaluerEpingleSite, interrupteurAllume } from "./branchements-site";
import { lireSujetFaible } from "./sujet-faible";

export const SEUIL_ALERTE_TECHNIQUE = 5;
/** Plafond de sécurité : au-delà de ce nombre de retraits, ou de cette part de la liste du site, aucun retrait n'est mis en file. */
export const PLAFOND_RETRAITS = 5;
export const PLAFOND_RETRAITS_PART = 0.2;

export interface OptionsEcart extends Pick<OptionsTourEpingles, "notifier"> {
  client?: ClientEtatEpingles | null;
  env?: Record<string, string | undefined>;
  maintenantMs?: number;
}

/** Les épingles éligibles du Studio, sous la forme comparée au site. */
async function eligiblesDuStudio(): Promise<Array<ImageEligible & { visuelId: string }>> {
  const visuels = await depots().visuels.lister((v) => v.famille === "epingle" && !!v.epingle && !v.corbeilleLe);
  const sortie: ImageEligible[] = [];
  for (const v of visuels) {
    const r = await evaluerEpingleSite(v.id);
    if (r.vu && r.eligible) sortie.push({ visuelId: v.id, index: 0, sha256: r.entree.image.sha256, chemin: r.chemin });
  }
  return sortie;
}

export type ResultatEcart = { saute: "eteint" | "non-relie" | "site-illisible" } | { saute?: undefined; aPublier: number; aRetirer: number; retraitsBloques?: number };

export async function comparerAvecLeSite(o: OptionsEcart = {}): Promise<ResultatEcart> {
  if (!(await interrupteurAllume())) return { saute: "eteint" };
  const client = o.client !== undefined ? o.client : epinglesSiteDepuisEnv(o.env ?? process.env);
  if (!client) return { saute: "non-relie" };
  const liste = await client.etat();
  if (!liste.ok) {
    await alerter(o, { titre: "Épingles : comparaison avec le site impossible", message: liste.motif });
    return { saute: "site-illisible" };
  }
  const ecart = calculerEcart(liste.images, await eligiblesDuStudio());
  const aRetirer = ecart.aRetirer;
  // Sujet faible (comme le rattrapage) : seul l'ajout en file est filtré ; rien de ce qui est en ligne ou déclaré n'est touché.
  const faibles = await lireSujetFaible();
  const aPublier = ecart.aPublier.filter((e) => !faibles.aVerifier.has(e.visuelId) && !faibles.gardees.has(e.visuelId));
  for (const e of aPublier) await brancherChangement(e.visuelId, { notifier: o.notifier, maintenantMs: o.maintenantMs, forcer: true });
  const retraitsBloques = aRetirer.length > PLAFOND_RETRAITS || aRetirer.length > liste.images.length * PLAFOND_RETRAITS_PART;
  if (retraitsBloques) {
    await alerter(o, {
      titre: "Épingles : retraits en masse bloqués",
      message: `${aRetirer.length} retrait${aRetirer.length > 1 ? "s" : ""} sur ${liste.images.length} image${liste.images.length > 1 ? "s" : ""} du site dépasse${aRetirer.length > 1 ? "nt" : ""} le plafond (${PLAFOND_RETRAITS} ou ${PLAFOND_RETRAITS_PART * 100} %) : aucun retrait mis en file, à vérifier à la main. Les ajouts continuent.`,
      email: true,
    });
  }
  for (const e of retraitsBloques ? [] : aRetirer) {
    const ligne = await lireEnvoiEpingle(e.visuelId, e.index);
    if (!(ligne?.action === "retirer" && ligne.etat === "a_envoyer")) await mettreRetraitEnFile(e.visuelId, e.index, o.maintenantMs);
  }
  const nbRetraits = retraitsBloques ? 0 : aRetirer.length;
  const total = aPublier.length + nbRetraits;
  if (total > 0) {
    await alerter(o, {
      titre: "Épingles : écart avec le site",
      message: `${total} écart${total > 1 ? "s" : ""} entre le Studio et le site (${aPublier.length} image${aPublier.length > 1 ? "s" : ""} à renvoyer, ${nbRetraits} à retirer) : remis en file.`,
      ...(total > SEUIL_ALERTE_TECHNIQUE ? { email: true } : {}),
    });
  }
  return { aPublier: aPublier.length, aRetirer: nbRetraits, ...(retraitsBloques ? { retraitsBloques: aRetirer.length } : {}) };
}

export type ResultatToutRenvoyer = { saute: "eteint" } | { saute?: undefined; remis: number };

/** Remet en file toutes les épingles éligibles, même déjà envoyées : le site répond `deja-recu`, presque sans coût. */
export async function toutRenvoyer(o: Pick<OptionsEcart, "notifier" | "maintenantMs"> = {}): Promise<ResultatToutRenvoyer> {
  if (!(await interrupteurAllume())) return { saute: "eteint" };
  const visuels = await depots().visuels.lister((v) => v.famille === "epingle" && !!v.epingle && !v.corbeilleLe);
  let remis = 0;
  for (const v of visuels) {
    const r = await brancherChangement(v.id, { notifier: o.notifier, maintenantMs: o.maintenantMs, forcer: true });
    if (r.action === "mis-en-file") remis++;
  }
  return { remis };
}
