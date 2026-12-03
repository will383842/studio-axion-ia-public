/**
 * St-3 · ENTRÉE D'ENVOI D'UNE ÉPINGLE (module PUR) : ce que le Studio sait d'une épingle validée, mis à la forme de `EntreeEnvoiEpingle`.
 * Aucun contrôle de texte ici : il est fait par l'émetteur (`construireCorpsEpingle` : mots interdits ET prix sur l'alt, la légende, le
 * titre et le texte de l'infographie), à la mise en file puis à chaque essai. La légende et le titre sont le titre de l'épingle ; le
 * texte de l'infographie n'est pas gardé dans la fiche : il est absent tant qu'une source ne le fournit pas.
 */
import type { EntreeEnvoiEpingle, MimeImage } from "./corps-site";
import type { DeclarationSite, Personne, SourceImage } from "./eligible-site";

export interface VisuelEnvoi {
  id: string;
  creeLe: string;
  epingle: { titre: string; texteAlternatif: string; image: { largeur: number; hauteur: number; mime: string; sha256: string; taille: number } };
}

/** Nom de fichier parlant : [a-z0-9-], 3 à 80 signes, sans « axion » ni date. */
export function nomFichierDuTitre(titre: string, visuelId: string): string {
  const base = titre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/axion/g, "")
    .replace(/(?:^|[^0-9])(?:20\d{2}[-/ ]?\d{2}(?:[-/ ]?\d{2})?|\d{8})(?![0-9])/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  if (base.length >= 3) return base;
  const reste = visuelId.toLowerCase().replace(/^vis_/, "").replace(/[^a-z0-9]+/g, "-").replace(/axion/g, "").replace(/\d{6,}/g, "").replace(/^-+|-+$/g, "");
  return `epingle-${reste}`.slice(0, 80).replace(/-+$/, "");
}

export function entreeEnvoiDepuisVisuel(v: VisuelEnvoi, d: { fichierId: string; lienZernio: string; source: SourceImage; personne: Personne; texteInfographie?: string | null }): EntreeEnvoiEpingle {
  const e = v.epingle;
  return {
    visuelId: v.id,
    index: 0,
    lienZernio: d.lienZernio,
    // Un WebP est refusé par l'émetteur (PNG ou JPEG seulement).
    image: { fichierId: d.fichierId, sha256: e.image.sha256, largeur: e.image.largeur, hauteur: e.image.hauteur, mime: e.image.mime as MimeImage, taille: e.image.taille },
    source: d.source,
    personne: d.personne,
    texteAlternatif: e.texteAlternatif,
    legende: e.titre,
    ...(d.texteInfographie ? { texteInfographie: d.texteInfographie } : {}),
    titre: e.titre,
    nomFichier: nomFichierDuTitre(e.titre, v.id),
    creeLe: v.creeLe,
  };
}

/** Personne et source déduites de la déclaration du lot (jamais devinées : `eligibleSurSite` a déjà refusé une déclaration incomplète). */
export function personneDeLaDeclaration(d: DeclarationSite): Personne | undefined {
  return d.personne ?? (d.surSite === "infographie-sans-personne" ? "aucune" : undefined);
}
