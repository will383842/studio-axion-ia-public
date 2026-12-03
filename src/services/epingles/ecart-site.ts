/**
 * St-3 · COMPARAISON QUOTIDIENNE avec le site et « Tout renvoyer » (plan § 2.5). ÉTEINTS PAR DÉFAUT (`epingles.surSite`).
 * La comparaison lit la liste signée des images actives du site (GET), la confronte aux épingles éligibles du Studio, remet un `publier`
 * ou un `retirer` en file pour chaque écart, et ALERTE (cloche du Studio ; e-mail « technique » au-delà de 5 écarts). Elle n'envoie
 * rien elle-même : seul le tour de la file parle au site. Une épingle dont le texte est refusé (prix, mot interdit) n'est pas remise en
 * file : l'émetteur alerte avec la raison. Site illisible : aucune file touchée.
 * « Tout renvoyer » remet toutes les épingles éligibles en file (reconstruction du volume du site depuis le Studio).
 */
import "server-only";
import { calculerEcart, type ImageEligible } from "@/domaine/epingles/ecart";
import { epinglesSiteDepuisEnv, type ClientEtatEpingles } from "@/fournisseurs/site/epingles";
import { depots } from "../_commun";
import { alerter, lireEnvoiEpingle, mettreRetraitEnFile, type OptionsTourEpingles } from "../envois-epingles-site";
import { brancherChangement, evaluerEpingleSite, interrupteurAllume } from "./branchements-site";

export const SEUIL_ALERTE_TECHNIQUE = 5;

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

export type ResultatEcart = { saute: "eteint" | "non-relie" | "site-illisible" } | { saute?: undefined; aPublier: number; aRetirer: number };

export async function comparerAvecLeSite(o: OptionsEcart = {}): Promise<ResultatEcart> {
  if (!(await interrupteurAllume())) return { saute: "eteint" };
  const client = o.client !== undefined ? o.client : epinglesSiteDepuisEnv(o.env ?? process.env);
  if (!client) return { saute: "non-relie" };
  const liste = await client.etat();
  if (!liste.ok) {
    await alerter(o, { titre: "Épingles : comparaison avec le site impossible", message: liste.motif });
    return { saute: "site-illisible" };
  }
  const { aPublier, aRetirer } = calculerEcart(liste.images, await eligiblesDuStudio());
  for (const e of aPublier) await brancherChangement(e.visuelId, { notifier: o.notifier, maintenantMs: o.maintenantMs, forcer: true });
  for (const e of aRetirer) {
    const ligne = await lireEnvoiEpingle(e.visuelId, e.index);
    if (!(ligne?.action === "retirer" && ligne.etat === "a_envoyer")) await mettreRetraitEnFile(e.visuelId, e.index, o.maintenantMs);
  }
  const total = aPublier.length + aRetirer.length;
  if (total > 0) {
    await alerter(o, {
      titre: "Épingles : écart avec le site",
      message: `${total} écart${total > 1 ? "s" : ""} entre le Studio et le site (${aPublier.length} image${aPublier.length > 1 ? "s" : ""} à renvoyer, ${aRetirer.length} à retirer) : remis en file.`,
      ...(total > SEUIL_ALERTE_TECHNIQUE ? { email: true } : {}),
    });
  }
  return { aPublier: aPublier.length, aRetirer: aRetirer.length };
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
