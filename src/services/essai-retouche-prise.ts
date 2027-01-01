/**
 * P-12B pièce A — SERVICE « TESTER LA RETOUCHE » SUR UNE PRISE (AVANT / APRÈS). Serveur seulement.
 *
 * Will veut VOIR ce que la retouche d'image de la prise donne sur SA prise avant de l'allumer pour de bon.
 * Ce service interroge le conteneur `studio-aligneur` (route `image`, celle de la face caméra animée : suivre, puis
 * soumettre si le travail est inconnu) sous un identifiant STABLE dérivé de la prise : rappeler ne refait rien, et la
 * PRISE D'ORIGINE n'est jamais écrite ni supprimée — la retouche est déposée à côté, sous
 * `studio/<env>/essai-retouche/<idTravail>.mp4`. Rien n'est écrit en base, aucun réglage n'est touché : le service
 * répond seulement « en cours », « prêt » (l'adresse de la prise, celle de la prise retouchée, HDR ou non) ou « échec ».
 *
 * GRATUIT et JAMAIS LANCÉ TOUT SEUL : aucun appelant dans la chaîne existante, aucun minuteur, aucun réglage allumé.
 * Le service n'appelle QUE la route `image` (la retouche actuelle ne touche pas au son) et ne lève JAMAIS : toute panne
 * devient un état typé, en français simple.
 */
import "server-only";
import { createHash } from "node:crypto";
import { CADENCE_CHAINE_FACECAM, parametresCadence } from "@/domaine/facecam-style/sortie";
import { fournisseurFacecam } from "@/fournisseurs/facecam";
import type { FournisseurFacecam } from "@/fournisseurs/facecam";
import type { StockageFichiers } from "@/fournisseurs/types";

/** Préfixe de l'identifiant de travail : le conteneur n'accepte que lettres, chiffres, `_` et `-`. */
export const PREFIXE_ID_ESSAI_RETOUCHE = "essai-retouche-";
/** Durée de validité des adresses signées (lecture et dépôt) : 6 h, comme la chaîne face caméra animée. */
export const DUREE_ADRESSE_ESSAI_SEC = 6 * 3600;
/** Phrase montrée quand la retouche n'aboutit pas (échec définitif du conteneur). */
export const MESSAGE_ESSAI_RETOUCHE_ECHEC = "La retouche de votre prise n'a pas abouti. Vous pouvez réessayer.";
/** Phrase montrée quand le service lui-même n'a pas pu faire son travail (stockage non relié, panne inattendue). */
export const MESSAGE_ESSAI_RETOUCHE_PANNE = "La retouche de votre prise n'a pas pu être vérifiée. Réessayez dans un instant.";

export interface DependancesEssaiRetouche {
  /** Fournisseur des travaux face caméra (défaut : `fournisseurFacecam({ reel: true })`). */
  facecam?: FournisseurFacecam;
  /** Adresse signée de lecture d'une clé (défaut : le stockage du studio, 6 h). */
  signerLecture?: (cle: string) => Promise<string>;
  /** Adresse signée de dépôt d'une clé (défaut : le stockage du studio, 6 h). */
  signerDepot?: (cle: string, mime: string) => Promise<string>;
  /** Variables d'environnement (défaut : `process.env`) : adresse du conteneur et `prod` / `dev` de la clé de sortie. */
  env?: Record<string, string | undefined>;
}

export type ResultatEssaiRetouche =
  | { etat: "en_cours" }
  | { etat: "pret"; avantUrl: string; apresUrl: string; hdr: boolean }
  | { etat: "echec"; message: string };

/**
 * Identifiant de travail STABLE d'une prise : même prise = même identifiant (rappeler ne refait rien), deux prises
 * différentes = deux identifiants. Empreinte sha256 tronquée, préfixée, caractères `[A-Za-z0-9_-]` seulement. PUR.
 */
export function idTravailEssaiRetouche(priseCle: string): string {
  return `${PREFIXE_ID_ESSAI_RETOUCHE}${createHash("sha256").update(priseCle).digest("hex").slice(0, 24)}`;
}

/** Clé de sortie de la prise retouchée : `studio/<env>/essai-retouche/<idTravail>.mp4`. PUR. */
export function cleSortieEssaiRetouche(env: "prod" | "dev", idTravail: string): string {
  return `studio/${env}/essai-retouche/${idTravail}.mp4`;
}

/** `prod` / `dev` d'après `NODE_ENV`, comme le reste du studio. PUR. */
export function envEssaiRetouche(env: Record<string, string | undefined>): "prod" | "dev" {
  return env.NODE_ENV === "production" ? "prod" : "dev";
}

/** Clé du fichier retouché : celle du conteneur quand elle est lisible, sinon celle demandée au dépôt. PUR. */
function cleRetouchee(resultat: { fichierCle?: unknown }, cleDemandee: string): string {
  const cle = resultat.fichierCle;
  return typeof cle === "string" && cle.trim() ? cle : cleDemandee;
}

/** Adresses signées du stockage du studio (lecture, dépôt), valables 6 h : mêmes règles que la chaîne. */
async function signersDuStockage(): Promise<{ lecture: (cle: string) => Promise<string>; depot: (cle: string, mime: string) => Promise<string> }> {
  const { resoudreFournisseur } = await import("@/fournisseurs");
  const stockage = resoudreFournisseur("stockage") as StockageFichiers;
  return {
    lecture: (cle) => (stockage.urlLectureDuree ? stockage.urlLectureDuree(cle, DUREE_ADRESSE_ESSAI_SEC) : stockage.urlLecture(cle)),
    depot: async (cle, mime) => {
      if (stockage.urlDepotDuree) return stockage.urlDepotDuree(cle, DUREE_ADRESSE_ESSAI_SEC, mime);
      if (stockage.mode === "simulation") return "";
      throw new Error("Le stockage du studio n'est pas relié : la retouche ne peut pas être déposée.");
    },
  };
}

/** Les deux signataires : ceux fournis, complétés par ceux du stockage. */
async function resoudreSigners(dep: DependancesEssaiRetouche): Promise<{ lecture: (cle: string) => Promise<string>; depot: (cle: string, mime: string) => Promise<string> }> {
  if (dep.signerLecture && dep.signerDepot) return { lecture: dep.signerLecture, depot: dep.signerDepot };
  const stockage = await signersDuStockage();
  return { lecture: dep.signerLecture ?? stockage.lecture, depot: dep.signerDepot ?? stockage.depot };
}

/**
 * État de l'essai de retouche d'une prise. Suit le travail stable de la prise ; s'il est inconnu du conteneur, le
 * soumet UNE fois (route `image`, cadence de la chaîne, dépôt de la sortie) ; ne relance jamais un travail en cours.
 * En file, en cours ou conteneur injoignable : `en_cours` (Will rappellera). Autre échec : `echec` en français simple.
 * Ne lève jamais.
 */
export async function suivreEssaiRetouche(priseCle: string, dep: DependancesEssaiRetouche = {}): Promise<ResultatEssaiRetouche> {
  try {
    const env = dep.env ?? process.env;
    const idTravail = idTravailEssaiRetouche(priseCle);
    const cleSortie = cleSortieEssaiRetouche(envEssaiRetouche(env), idTravail);
    const signers = await resoudreSigners(dep);
    const facecam = dep.facecam ?? fournisseurFacecam({ reel: true }, env);

    let e = await facecam.suivre("image", idTravail);
    if (e.statut === "echec" && e.erreur.travailInconnu) {
      e = await facecam.soumettre("image", {
        idTravail,
        source: await signers.lecture(priseCle),
        depots: { image: await signers.depot(cleSortie, "video/mp4") },
        imagesParSec: 30,
        // La cadence lue par le conteneur est ici (la racine est ignorée) : même valeur effective que la chaîne.
        parametres: { cles: { image: cleSortie }, ...parametresCadence(CADENCE_CHAINE_FACECAM) },
      });
    }
    // En file, en cours, ou conteneur injoignable (redémarrage, chargement des modèles) : le travail continue, on rappellera.
    if (e.statut === "en_file" || e.statut === "en_cours") return { etat: "en_cours" };
    if (e.statut === "echec") {
      if (e.erreur.injoignable) return { etat: "en_cours" };
      return { etat: "echec", message: MESSAGE_ESSAI_RETOUCHE_ECHEC };
    }

    // Terminé : les DEUX adresses signées (la prise d'origine, puis la prise retouchée). La prise d'origine n'est jamais touchée.
    return {
      etat: "pret",
      avantUrl: await signers.lecture(priseCle),
      apresUrl: await signers.lecture(cleRetouchee(e.resultat, cleSortie)),
      hdr: e.resultat.hdr === true,
    };
  } catch {
    return { etat: "echec", message: MESSAGE_ESSAI_RETOUCHE_PANNE };
  }
}
