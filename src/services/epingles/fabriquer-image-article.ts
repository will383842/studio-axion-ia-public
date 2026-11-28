/**
 * IMAGE D'ÉPINGLE D'ARTICLE (S2s-3) : rend l'image 1000 x 1500 (S2s-2), la range comme une image d'épingle déposée
 * (clé « /epingle/ », fiche Fichier prête avec empreinte) pour que l'import existant la lise. Gratuit.
 * Aucune écriture dans l'import, aucune 2e table, aucune 2e minuterie.
 */
import "server-only";
import { createHash } from "node:crypto";
import type { Depot } from "@/domaine/depots";
import { EPINGLE_OCTETS_ENTETE, lireEnteteImage, raisonsImageEpingle } from "@/domaine/epingles/image";
import type { EpingleDuLot } from "@/domaine/epingles/format-lot";
import type { Fichier } from "@/domaine/types";
import { obtenirServiceRendu } from "@/fournisseurs/rendu/client";
import { identifiantSur, segmentStockage } from "@/fournisseurs/rendu/commun";
import type { ServiceRendu, StockageFichiers } from "@/fournisseurs/types";
import { depots, fournisseur, maintenant, sousVerrou } from "@/services/_commun";
import { assurerEmpreinte } from "@/services/empreintes-fichiers";
import { proprietesImageArticle, rendreImageArticle, VERSION_EPINGLE_ARTICLE, type EntreeImageArticle } from "./rendu-image-article";

export interface DepsImageArticle {
  rendu(): ServiceRendu;
  stockage: Pick<StockageFichiers, "confirmerDepot" | "urlDepotDuree" | "lireDebut">;
  fichiers: Depot<Fichier>;
  assurerEmpreinte(f: Fichier): Promise<Fichier>;
  verrou<T>(f: () => Promise<T>): Promise<T>;
  maintenant(): string;
  segment: "prod" | "dev";
  delaiMs?: number;
  attendre?: (ms: number) => Promise<void>;
  horloge?: () => number;
}

type ResultatImageArticle = { nom: string; fichierId: string; prete: boolean; deja: boolean };

/** Empreinte déterministe de l'image : version de composition + propriétés (une entrée refusée lève). */
export function empreinteImageArticle(e: EntreeImageArticle): string {
  return createHash("sha256").update(`${VERSION_EPINGLE_ARTICLE}\n${JSON.stringify(proprietesImageArticle(e))}`).digest("hex");
}

/** Nom accepté par l'import (`NOM_IMAGE_EPINGLE`). */
export function nomImageArticle(emp: string): string {
  return `article-${emp.slice(0, 24)}.png`;
}

export function idFichierImageArticle(emp: string): string {
  return `fep-${emp.slice(0, 24)}`;
}

export function cleImageArticle(segment: "prod" | "dev", emp: string): string {
  return `studio/${segment}/epingle/article-${emp.slice(0, 24)}/${idFichierImageArticle(emp)}.png`;
}

/** Ligne de lot : recopie les champs et pose `image: nom`. Aucun contrôle ici (l'import contrôle). */
export function ligneLotImageArticle(
  t: { titre: string; description: string; url: string; tableau: string; texteAlternatif: string; contenuIA: boolean; cle?: string },
  nom: string,
): EpingleDuLot {
  return {
    titre: t.titre,
    description: t.description,
    url: t.url,
    tableau: t.tableau,
    texteAlternatif: t.texteAlternatif,
    contenuIA: t.contenuIA,
    ...(t.cle !== undefined ? { cle: t.cle } : {}),
    image: nom,
  };
}

const cleEnCours = Symbol.for("studio-axion-ia.image-article");
type AvecEnCours = typeof globalThis & { [cleEnCours]?: Map<string, Promise<ResultatImageArticle>> };

export async function fabriquerImageArticle(e: EntreeImageArticle, deps: DepsImageArticle): Promise<ResultatImageArticle> {
  // 1. Contrôles d'abord : une entrée refusée ne déclenche aucun rendu, aucune écriture.
  const emp = empreinteImageArticle(e);
  const id = idFichierImageArticle(emp);
  const nom = nomImageArticle(emp);
  const cle = cleImageArticle(deps.segment, emp);

  // 2. REJEU : la fiche existe déjà prête → aucun rendu ; sans empreinte → empreinte seule, sans rendu.
  const existante = await deps.fichiers.obtenir(id);
  if (existante?.statut === "pret") {
    if (existante.sha256) return { nom, fichierId: id, prete: true, deja: true };
    return finaliserEmpreinte(existante, deps, id, nom);
  }

  // 3. CONCURRENCE dans le processus : un seul rendu par identifiant.
  const g = globalThis as AvecEnCours;
  const enCours = (g[cleEnCours] ??= new Map());
  const deja = enCours.get(id);
  if (deja) return deja;
  const travail = fabriquer(e, deps, emp, id, nom, cle).finally(() => enCours.delete(id));
  enCours.set(id, travail);
  return travail;
}

async function fabriquer(e: EntreeImageArticle, deps: DepsImageArticle, emp: string, id: string, nom: string, cle: string): Promise<ResultatImageArticle> {
  const stockage = deps.stockage;
  const urlDepot = stockage.urlDepotDuree;
  const lireDebut = stockage.lireDebut;

  // 4. Stockage sans dépôt signé : impossible, AVANT tout rendu.
  if (!urlDepot || !lireDebut) throw new Error("Épingle d'article · stockage sans dépôt signé : image impossible");

  // 5. Rendu HORS verrou. Identifiant déterministe (empreinte version + propriétés) : jamais une image périmée.
  const idRendu = identifiantSur(`epingle-${emp.slice(0, 24)}`);
  await rendreImageArticle(
    deps.rendu(),
    e,
    idRendu,
    { urlDepot: await urlDepot(cle, 3600, "image/png"), cle },
    deps.delaiMs ?? 60_000,
    { attendre: deps.attendre, maintenant: deps.horloge },
  );

  // 6. Contrôle du résultat déposé : confirmation, puis en-tête PNG conforme. Rien n'est enregistré en cas d'échec.
  const confirmation = await stockage.confirmerDepot(cle);
  const taille = confirmation.taille ?? 0;
  if (!confirmation.ok || taille <= 0) throw new Error("Épingle d'article · image non confirmée dans le stockage.");
  const debut = await lireDebut(cle, EPINGLE_OCTETS_ENTETE);
  const entete = lireEnteteImage(debut);
  const raisons = raisonsImageEpingle(entete, taille);
  const toutes = [...(entete?.mime === "image/png" ? [] : ["image : PNG attendu"]), ...raisons];
  if (toutes.length) throw new Error(`Épingle d'article · ${toutes.join(" ")}`);

  // 7. Enregistrement SOUS verrou : une fiche déjà écrite par un autre processus est gardée.
  const fiche = await deps.verrou(async () => {
    const relue = await deps.fichiers.obtenir(id);
    if (relue) return relue;
    const m = deps.maintenant();
    return deps.fichiers.enregistrer({
      id,
      cleStockage: cle,
      nom,
      mime: "image/png",
      taille,
      largeur: 1000,
      hauteur: 1500,
      sha256: confirmation.sha256,
      origine: "fabrication",
      statut: "pret",
      creeLe: m,
      modifieLe: m,
    });
  });

  // 8. APRÈS le verrou : empreinte manquante (lecture hors verrou), jamais une erreur bloquante.
  return finaliserEmpreinte(fiche, deps, id, nom);
}

async function finaliserEmpreinte(fiche: Fichier, deps: DepsImageArticle, id: string, nom: string): Promise<ResultatImageArticle> {
  // « prete » exige le statut « pret » ET une empreinte : l'import ignore toute fiche hors « pret », même empreintée.
  const lisible = (f: Fichier) => f.statut === "pret" && !!f.sha256;
  let prete = lisible(fiche);
  if (!fiche.sha256) {
    try {
      prete = lisible(await deps.assurerEmpreinte(fiche));
    } catch {
      prete = false;
    }
  }
  return { nom, fichierId: id, prete, deja: false };
}

/** Dépendances de l'environnement réel (aucun appelant ajouté : la fiche A1 branchera). */
export async function depsImageArticleReelles(): Promise<DepsImageArticle> {
  return {
    rendu: () => obtenirServiceRendu(),
    stockage: await fournisseur("stockage"),
    fichiers: depots().fichiers,
    assurerEmpreinte,
    verrou: sousVerrou,
    maintenant,
    segment: segmentStockage(),
  };
}
