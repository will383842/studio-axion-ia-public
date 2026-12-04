import "server-only";
/**
 * Dépendances du lot d'épingles Pinterest, partagées par l'import en lot (actions.ts) et l'import manuel du calendrier.
 * Module serveur SANS « use server » : un fichier « use server » ne peut exporter que des fonctions async d'action.
 * Aucun appel à Zernio ni à Pinterest d'ici : un lot naît « à valider », seul le tour du calendrier envoie.
 */
import { EPINGLE_OCTETS_ENTETE } from "@/domaine/epingles/image";
import { CLE_REGLAGES_CADENCE, normaliserReglagesCadence } from "@/domaine/cadence/reglages";
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import { appliquerLot } from "@/donnees/memoire";
import { canauxZernioEnregistres } from "@/services/comptes-envoi-zernio";
import { depots, ecrireParametre, fournisseur, lireParametre, maintenant, sousVerrou } from "@/services/_commun";
import type { DepsLot } from "@/services/epingles/import-lot";
import { creerVerifierLien } from "@/services/epingles/verifier-lien";
import { crochetsDuLot } from "@/services/epingles/branchements-site";

export async function depsEpingles(): Promise<DepsLot> {
  const d = depots();
  return {
    maintenant,
    domaineSite: async () => {
      const v = await lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host).catch(() => "");
      return typeof v === "string" ? v : "";
    },
    canaux: async () => (await canauxZernioEnregistres())?.canaux ?? [],
    heuresCadence: async () => {
      const c = normaliserReglagesCadence(await lireParametre<unknown>(CLE_REGLAGES_CADENCE, null)).reseaux.pinterest;
      return { heures: c.heures, ecartMinMinutes: c.ecartMinMinutes };
    },
    // Une image du lot : fichier déposé pour ce lot (type d'entité « epingle »), retrouvé par son nom, lu par son en-tête.
    image: async (nom) => {
      const [f] = (await d.fichiers.lister((x) => x.nom === nom && x.statut === "pret" && x.cleStockage.includes("/epingle/"))).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
      if (!f || !f.sha256) return null;
      const stockage = await fournisseur("stockage");
      if (!stockage.lireDebut) return null;
      return { cle: f.cleStockage, debut: await stockage.lireDebut(f.cleStockage, EPINGLE_OCTETS_ENTETE), taille: f.taille, sha256: f.sha256 };
    },
    // Vignette d'une épingle vidéo (V1h) : retrouvée par sa CLÉ DE STOCKAGE (jamais par son nom, non unique), lue par son en-tête.
    imageParCle: async (cle) => {
      const [f] = (await d.fichiers.lister((x) => x.cleStockage === cle && x.statut === "pret")).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
      if (!f || !f.sha256) return null;
      const stockage = await fournisseur("stockage");
      if (!stockage.lireDebut) return null;
      return { cle: f.cleStockage, debut: await stockage.lireDebut(f.cleStockage, EPINGLE_OCTETS_ENTETE), taille: f.taille, sha256: f.sha256 };
    },
    appliquerLot,
    verrou: sousVerrou,
    verifierLien: creerVerifierLien(),
    noterRapport: (cle, valeur) => ecrireParametre(cle, valeur),
    // St-3 : déclaration du lot pour le site et branchement de la validation (éteints par défaut : `epingles.surSite`).
    ...crochetsDuLot,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}
