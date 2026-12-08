/**
 * VISUEL DU POST D'UN COLLABORATEUR (fiche G3) : la photo de la page est téléchargée puis rangée dans le stockage du Studio
 * (R2), jamais dans le dépôt ; le portrait est rendu en JPEG 1080×1080 (1:1) et 1080×1350 (4:5) par `studio-rendu`
 * (composition « TableauPortraitCollaborateur »). Instagram exige du JPEG. Photo changée sur le site ⇒ empreinte
 * différente ⇒ nouveau visuel ; photo identique ⇒ rejeu sans second rendu. Ne lève jamais : `null` = pas prêt.
 * Aucun nom, aucune adresse de photo, aucun message d'erreur n'est journalisé.
 */
import "server-only";
import { createHash } from "node:crypto";
import { lieuPublic } from "@/domaine/collaborateurs/lieu";
import type { Depot } from "@/domaine/depots";
import { lireEnteteImage } from "@/domaine/epingles/image";
import { contientPrix } from "@/domaine/epingles/prix";
import type { Fichier } from "@/domaine/types";
import { motsInterditsEnvoiZernio } from "@/fournisseurs/publication/mots-interdits-envoi";
import { executerRendu } from "@/fournisseurs/rendu/attente";
import { obtenirServiceRendu } from "@/fournisseurs/rendu/client";
import { identifiantSur, segmentStockage } from "@/fournisseurs/rendu/commun";
import type { DemandeRendu, StockageFichiers } from "@/fournisseurs/types";
import { depots, fournisseur, maintenant } from "../_commun";
import { DIMENSIONS_PORTRAIT, proprietesPortrait, ratioPourReseau, VERSION_PORTRAIT_COLLABORATEUR, type ProprietesPortrait, type RatioPortrait } from "@/domaine/collaborateurs/portrait";
import type { CollaborateurDuSite } from "./collaborateurs-du-site";

export const COMPOSITION_PORTRAIT_COLLABORATEUR = "TableauPortraitCollaborateur";
export const PHOTO_OCTETS_MAX = 10 * 1024 * 1024;
const RATIOS: readonly RatioPortrait[] = ["1:1", "4:5"];
const EXTENSION_PHOTO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export interface DepsVisuelCollaborateur {
  /** Télécharge la photo publique de la page ; `null` si illisible. */
  telechargerPhoto(url: string): Promise<{ octets: Uint8Array; mime: string } | null>;
  stockage: Pick<StockageFichiers, "confirmerDepot" | "urlDepotDuree" | "urlLectureDuree" | "lireDebut">;
  deposerOctets(urlDepot: string, octets: Uint8Array, mime: string): Promise<void>;
  /** Rend le portrait en JPEG à l'adresse de dépôt donnée. */
  rendreJpeg(a: { ratio: RatioPortrait; proprietes: ProprietesPortrait; cle: string; urlDepot: string; idRendu: string }): Promise<void>;
  fichiers: Pick<Depot<Fichier>, "obtenir" | "enregistrer">;
  maintenant(): string;
  segment: "prod" | "dev";
}

const sha = (...morceaux: (string | Uint8Array)[]): string => {
  const h = createHash("sha256");
  for (const m of morceaux) h.update(m);
  return h.digest("hex");
};
const tag = (r: RatioPortrait): string => (r === "1:1" ? "11" : "45");

export function idFichierVisuelCollaborateur(emp: string, ratio: RatioPortrait): string {
  return `fvc-${emp.slice(0, 24)}-${tag(ratio)}`;
}
export function cleVisuelCollaborateur(segment: "prod" | "dev", cle: string, emp: string, ratio: RatioPortrait): string {
  return `studio/${segment}/collaborateurs/${cle}/portrait-${emp.slice(0, 24)}-${tag(ratio)}.jpg`;
}
function clePhoto(segment: "prod" | "dev", cle: string, shaPhoto: string, ext: string): string {
  return `studio/${segment}/collaborateurs/${cle}/photo-${shaPhoto.slice(0, 24)}.${ext}`;
}

/** Contrôle du texte visible : aucun prix, aucun mot interdit à l'envoi. */
function texteAcceptable(c: CollaborateurDuSite): boolean {
  const textes = [c.prenom, lieuPublic(c.lieu)];
  return textes.every((t) => !contientPrix(t) && motsInterditsEnvoiZernio(t).length === 0);
}

/** Le visuel du post pour ce réseau (les deux formats sont fabriqués) ; `null` si pas prêt ou refusé. */
export async function fabriquerVisuelCollaborateur(c: CollaborateurDuSite, reseau: string, deps: DepsVisuelCollaborateur): Promise<{ visuelId: string } | null> {
  try {
    if (!texteAcceptable(c)) return null;
    proprietesPortrait({ prenom: c.prenom, genre: c.genre, lieu: lieuPublic(c.lieu), photo: "", ratio: "1:1" }); // refuse un prénom vide

    const photo = await deps.telechargerPhoto(c.urlPhoto);
    const ext = photo ? EXTENSION_PHOTO[photo.mime] : undefined;
    if (!photo || !ext || photo.octets.length === 0 || photo.octets.length > PHOTO_OCTETS_MAX) return null;
    const shaPhoto = sha(photo.octets);
    const emp = sha(VERSION_PORTRAIT_COLLABORATEUR, "\n", c.prenom.trim(), "\n", c.genre, "\n", lieuPublic(c.lieu), "\n", shaPhoto);

    // Rejeu : si les deux fiches existent déjà prêtes, rien à refaire.
    const existantes = await Promise.all(RATIOS.map((r) => deps.fichiers.obtenir(idFichierVisuelCollaborateur(emp, r))));
    if (!existantes.every((f) => f?.statut === "pret")) {
      const cleP = clePhoto(deps.segment, c.cle, shaPhoto, ext);
      if (!deps.stockage.urlDepotDuree || !deps.stockage.urlLectureDuree || !deps.stockage.lireDebut) return null;
      await deps.deposerOctets(await deps.stockage.urlDepotDuree(cleP, 600, photo.mime), photo.octets, photo.mime);
      if (!(await deps.stockage.confirmerDepot(cleP)).ok) return null;
      const urlPhoto = await deps.stockage.urlLectureDuree(cleP, 3600);

      for (const ratio of RATIOS) {
        const id = idFichierVisuelCollaborateur(emp, ratio);
        if ((await deps.fichiers.obtenir(id))?.statut === "pret") continue;
        const cle = cleVisuelCollaborateur(deps.segment, c.cle, emp, ratio);
        const proprietes = proprietesPortrait({ prenom: c.prenom, genre: c.genre, lieu: lieuPublic(c.lieu), photo: urlPhoto, ratio });
        await deps.rendreJpeg({ ratio, proprietes, cle, urlDepot: await deps.stockage.urlDepotDuree(cle, 3600, "image/jpeg"), idRendu: identifiantSur(`portrait-${emp.slice(0, 24)}-${tag(ratio)}`) });
        const conf = await deps.stockage.confirmerDepot(cle);
        const taille = conf.taille ?? 0;
        if (!conf.ok || taille <= 0) return null;
        const entete = lireEnteteImage(await deps.stockage.lireDebut(cle, 4096));
        const { largeur, hauteur } = DIMENSIONS_PORTRAIT[ratio];
        if (!entete || entete.mime !== "image/jpeg" || entete.largeur !== largeur || entete.hauteur !== hauteur) return null;
        const m = deps.maintenant();
        await deps.fichiers.enregistrer({ id, cleStockage: cle, nom: `portrait-${emp.slice(0, 24)}-${tag(ratio)}.jpg`, mime: "image/jpeg", taille, largeur, hauteur, sha256: conf.sha256, origine: "fabrication", statut: "pret", creeLe: m, modifieLe: m });
      }
    }
    return { visuelId: idFichierVisuelCollaborateur(emp, ratioPourReseau(reseau)) };
  } catch {
    return null;
  }
}

/** Téléchargement de la photo publique : https seulement, 15 s, 10 Mo au plus, jamais journalisé. */
async function telechargerPhotoReelle(url: string): Promise<{ octets: Uint8Array; mime: string } | null> {
  try {
    if (!/^https:\/\//i.test(url)) return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return null;
    const octets = new Uint8Array(await r.arrayBuffer());
    const mime = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    return octets.length <= PHOTO_OCTETS_MAX ? { octets, mime } : null;
  } catch {
    return null;
  }
}

/** Dépendances de l'environnement réel. */
export async function depsVisuelCollaborateurReelles(): Promise<DepsVisuelCollaborateur> {
  const service = obtenirServiceRendu();
  return {
    telechargerPhoto: telechargerPhotoReelle,
    stockage: await fournisseur("stockage"),
    deposerOctets: async (url, octets, mime) => {
      const r = await fetch(url, { method: "PUT", headers: { "content-type": mime }, body: octets as unknown as BodyInit });
      if (!r.ok) throw new Error("dépôt refusé");
    },
    rendreJpeg: async ({ proprietes, cle, urlDepot, idRendu }) => {
      const demande: DemandeRendu = { idRendu, operation: "image-fixe", file: "courte", entrees: {}, sortie: { urlDepot, cle }, parametres: { composition: COMPOSITION_PORTRAIT_COLLABORATEUR, image: 0, format: "jpeg", proprietes } };
      await executerRendu(service, demande, { delaiMs: 90_000, essais: 0 });
    },
    fichiers: depots().fichiers,
    maintenant,
    segment: segmentStockage(),
  };
}
