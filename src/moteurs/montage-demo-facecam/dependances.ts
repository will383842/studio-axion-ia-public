/**
 * DÉPENDANCES RÉELLES DE LA DÉMO FACECAM (lot J) : les mêmes que la face caméra (`montage-facecam/dependances.ts`) —
 * `studio-aligneur` (transcription, alignement), `studio-rendu` (composition), adresses signées R2.
 * Le réel ne se prend que s'il est DEMANDÉ par la commande (`entrees.facecamAligneurReel`, comme la face caméra) ET
 * que `STUDIO_ALIGNEUR_URL` et `STUDIO_RENDU_URL` existent ; sinon `null` : la fabrication reste en pause claire.
 * Le LLM du plan de scènes est un RACCORD posé par les services (`brancherServicesDemoFacecam`) ; absent : plan simple.
 * Aucune variable d'environnement nouvelle.
 */
import type { CommandeFabrication } from "@/domaine/types";
import { resoudreFournisseur } from "@/fournisseurs";
import { fournisseurFacecam } from "@/fournisseurs/facecam";
import { obtenirServiceRendu, renduSimule } from "@/fournisseurs/rendu/client";
import type { AppelClaude } from "@/briques/plan-scenes/generateur";
import { aligneurReelDemande } from "../montage-facecam/dependances";
import { EnCoursChaineV4 } from "../montage-facecam-animee/chaine-v4";
import { cleDemo, type DependancesDemo } from "./chaine";

const DUREE_LECTURE_SEC = 24 * 3600;
const DUREE_DEPOT_SEC = 6 * 3600;

export interface ServicesDemoFacecam {
  /** Fournisseur Claude du plan de scènes, passé par `executerRole` (pré-vol et réservation des crédits). */
  appelerPlan?: (c: CommandeFabrication, travailId: string) => AppelClaude | undefined;
  /** G3-10-v20e : le plan par Claude n'est appelé que si ceci rend `true` (réglage éteint par défaut) ; absent : comme avant. */
  planClaudeActif?: () => Promise<boolean>;
  /** X1-01 : mot qui grossit (`sousTitres.poidsVariable.demo-facecam`, éteint par défaut). Absent : comme avant. */
  poidsVariable?: () => Promise<boolean>;
}

const cleServices = Symbol.for("studio-axion-ia.demo-facecam-services");
type AvecServices = typeof globalThis & { [cleServices]?: ServicesDemoFacecam };

export function brancherServicesDemoFacecam(s: ServicesDemoFacecam): void {
  (globalThis as AvecServices)[cleServices] = { ...((globalThis as AvecServices)[cleServices] ?? {}), ...s };
}

export function servicesDemoFacecam(): ServicesDemoFacecam {
  return (globalThis as AvecServices)[cleServices] ?? {};
}

export function dependancesDemoParDefaut(c: CommandeFabrication, env: Record<string, string | undefined> = process.env, travailId = ""): DependancesDemo | null {
  if (!aligneurReelDemande(c) || renduSimule(env)) return null;
  const facecam = fournisseurFacecam({ reel: true }, env);
  if (facecam.mode !== "reel") return null;
  const stockage = resoudreFournisseur("stockage");
  const appelerPlan = servicesDemoFacecam().appelerPlan?.(c, travailId);
  const urlLecture = async (cle: string) => (stockage.urlLectureDuree ? stockage.urlLectureDuree(cle, DUREE_LECTURE_SEC) : stockage.urlLecture(cle));
  const urlDepot = async (cle: string, mime: string) => {
    if (!stockage.urlDepotDuree) throw new Error("Stockage sans dépôt signé : la démo facecam exige R2.");
    return stockage.urlDepotDuree(cle, DUREE_DEPOT_SEC, mime);
  };
  return {
    facecam,
    alignement: resoudreFournisseur("alignement", "studio-aligneur"),
    rendu: obtenirServiceRendu(env),
    ...(appelerPlan ? { appelerPlan } : {}),
    ...(appelerPlan && servicesDemoFacecam().planClaudeActif ? { planClaudeActif: servicesDemoFacecam().planClaudeActif } : {}),
    ...(servicesDemoFacecam().poidsVariable ? { poidsVariable: servicesDemoFacecam().poidsVariable } : {}),
    urlLecture,
    urlDepot,
    // P-05b : retouche d'image de la prise (route `image` du conteneur), même chemin que la face caméra animée.
    // Appelée par la chaîne seulement quand l'option de la commande est vraie ; aucun interrupteur global.
    async ameliorer({ priseCle, appelId }) {
      const cleImage = cleDemo(c, appelId, "image.mp4");
      let e = await facecam.suivre("image", appelId);
      if (e.statut === "echec" && e.erreur.travailInconnu) {
        e = await facecam.soumettre("image", {
          idTravail: appelId,
          source: await urlLecture(priseCle),
          depots: { image: await urlDepot(cleImage, "video/mp4") },
          imagesParSec: 30,
          parametres: { cles: { image: cleImage } },
        });
      }
      // GV2-04 : « injoignable » est compté par la chaîne ; la file normale ne l'est jamais.
      if (e.statut === "echec" && e.erreur.injoignable) throw new EnCoursChaineV4("La retouche de la prise", undefined, "injoignable");
      if (e.statut === "en_file" || e.statut === "en_cours") throw new EnCoursChaineV4("La retouche de la prise");
      // Retouche impossible ou ratée : la chaîne rend la prise BRUTE (jamais un échec).
      if (e.statut === "echec") return null;
      return { priseCle: e.resultat.fichierCle };
    },
  };
}
