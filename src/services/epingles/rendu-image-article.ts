/**
 * IMAGE D'ÉPINGLE D'ARTICLE (S2s-2) : demande image-fixe, composition TableauEpingleArticle, 1000 x 1500 (2:3).
 * Gratuit, aucun générateur payant. Règles recopiées du gabarit (src/ n'importe jamais studio-rendu).
 * Aucun appel réel : service de rendu injecté.
 */
import "server-only";
import { contientPrix } from "@/domaine/epingles/prix";
import { executerRendu } from "@/fournisseurs/rendu/attente";
import { motsInterditsEnvoiZernio } from "@/fournisseurs/publication/mots-interdits-envoi";
import type { DemandeRendu, ServiceRendu } from "@/fournisseurs/types";

export const COMPOSITION_EPINGLE_ARTICLE = "TableauEpingleArticle";
export const VERSION_EPINGLE_ARTICLE = "epingle-article/1";
export const LARGEUR_EPINGLE_ARTICLE = 1000;
export const HAUTEUR_EPINGLE_ARTICLE = 1500;
export const MOTS_TITRE_MAX = 14;
export const SIGNES_TITRE_MAX = 100;
export const SIGNES_PIED_MAX = 40;

export interface EntreeImageArticle {
  /** Titre de l'article, en gros (14 mots, 100 signes au plus). */
  titre: string;
  /** Petit texte du bas (40 signes au plus). */
  pied: string;
  /** Un mot du titre à mettre en valeur ; absent : le plus long mot. */
  motCle?: string;
}

const compterMots = (t: string) => t.split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;
const cleMot = (m: string) =>
  m
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
/** Nombre de signes après espaces réduites (plusieurs espaces → une seule, bords coupés). */
const signes = (t: string): number => t.replace(/\s+/g, " ").trim().length;

/** Le mot mis en valeur : celui demandé s'il est dans le titre, sinon le plus long mot. */
export function motCleImageArticle(titre: string, demande?: string): string {
  const mots = titre.split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m));
  const propre = (m: string) => m.replace(/[^\p{L}\p{N}'’-]/gu, "");
  if (demande?.trim()) {
    const trouve = mots.find((m) => cleMot(m) === cleMot(demande));
    if (!trouve) throw new Error(`Épingle d'article · le mot-clé « ${demande} » n'est pas un mot du titre.`);
    return propre(trouve);
  }
  return propre([...mots].sort((a, b) => cleMot(b).length - cleMot(a).length)[0] ?? "");
}

/** Contrôle l'entrée : liste de problèmes en français (vide = valide). */
export function controlerImageArticle(e: EntreeImageArticle): string[] {
  const pb: string[] = [];
  const nom = "Épingle d'article";
  const n = compterMots(e.titre);
  if (n === 0) pb.push(`${nom} · le titre est vide.`);
  if (n > MOTS_TITRE_MAX) pb.push(`${nom} · le titre compte ${n} mots (${MOTS_TITRE_MAX} au plus) : raccourcissez-le.`);
  if (signes(e.titre) > SIGNES_TITRE_MAX) pb.push(`${nom} · le titre compte ${signes(e.titre)} signes (${SIGNES_TITRE_MAX} au plus) : raccourcissez-le.`);
  if (!e.pied.trim()) pb.push(`${nom} · le pied est vide.`);
  if (signes(e.pied) > SIGNES_PIED_MAX) pb.push(`${nom} · le pied compte ${signes(e.pied)} signes (${SIGNES_PIED_MAX} au plus) : raccourcissez-le.`);
  for (const [champ, texte] of [["titre", e.titre], ["pied", e.pied]] as const) {
    if (motsInterditsEnvoiZernio(texte).length) pb.push(`${nom} · ${champ} : mot interdit.`);
    if (contientPrix(texte)) pb.push(`${nom} · ${champ} : prix interdit.`);
  }
  return pb;
}

/** Propriétés de la composition (sérialisables). Lève une erreur claire si l'entrée est refusée. */
export function proprietesImageArticle(e: EntreeImageArticle): Record<string, unknown> {
  const pb = controlerImageArticle(e);
  if (pb.length) throw new Error(pb.join(" "));
  return { version: VERSION_EPINGLE_ARTICLE, titre: e.titre.replace(/\s+/g, " ").trim(), motCle: motCleImageArticle(e.titre, e.motCle), pied: e.pied.replace(/\s+/g, " ").trim() };
}

/** Demande `image-fixe` : une image, déposée à l'adresse de `sortie`. */
export function demandeImageArticle(e: EntreeImageArticle, idRendu: string, sortie: DemandeRendu["sortie"]): DemandeRendu {
  return { idRendu, operation: "image-fixe", file: "courte", entrees: {}, sortie, parametres: { composition: COMPOSITION_EPINGLE_ARTICLE, image: 0, proprietes: proprietesImageArticle(e) } };
}

/** Rend l'image par le service de rendu injecté (attente bornée, aucun nouvel essai). Rend la clé du PNG. */
export async function rendreImageArticle(
  service: ServiceRendu,
  e: EntreeImageArticle,
  idRendu: string,
  sortie: DemandeRendu["sortie"],
  delaiMs = 60_000,
  o: { attendre?: (ms: number) => Promise<void>; maintenant?: () => number } = {},
): Promise<string> {
  const fait = await executerRendu(service, demandeImageArticle(e, idRendu, sortie), { delaiMs, essais: 0, ...o });
  const mesures = fait.mesures;
  if (mesures && ((mesures.largeur !== undefined && mesures.largeur !== LARGEUR_EPINGLE_ARTICLE) || (mesures.hauteur !== undefined && mesures.hauteur !== HAUTEUR_EPINGLE_ARTICLE))) {
    throw new Error(`Épingle d'article · image rendue en ${mesures.largeur ?? "?"} x ${mesures.hauteur ?? "?"}, ${LARGEUR_EPINGLE_ARTICLE} x ${HAUTEUR_EPINGLE_ARTICLE} attendu.`);
  }
  return fait.sortieCle;
}
