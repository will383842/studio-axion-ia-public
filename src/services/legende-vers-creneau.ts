/**
 * Lot C : la légende relue et enregistrée par la personne est reportée sur le créneau du visuel. Un texte automatique
 * (« simulation ») n'est jamais copié. Dépôts et geste de modification passés en paramètre (doublures en test) ;
 * aucun appel au réseau ici : la garde du geste réel décide de tout.
 */
import "server-only";
import { modifierTexteProgramme, depsDeplacementServeur, type DemandeTexte, type ResultatDeplacement } from "@/services/deplacer-programmation";
import { programmerEnUnClic, type TextesCreneau } from "@/components/visuels/BoutonProgrammerVisuel";
import type { IdReseau } from "@/domaine/types";
import type { DepotsPasserelle } from "@/services/plan-vers-publication";

/** Les légendes que la personne a enregistrées : pas de texte automatique, pas de texte vide. */
export async function legendesEnregistrees(reseaux: readonly IdReseau[], lire: (reseau: IdReseau) => Promise<unknown>): Promise<TextesCreneau> {
  const textes: TextesCreneau = {};
  for (const r of reseaux) {
    const v = (await lire(r)) as { texte?: unknown; simulation?: unknown; premierCommentaire?: unknown } | null;
    if (!v || v.simulation === true || typeof v.texte !== "string" || !v.texte.trim()) continue;
    // TC5 : premier commentaire seulement pour Facebook, Instagram, LinkedIn ; TikTok et Pinterest n'en portent pas.
    const porte = r === "facebook" || r === "instagram" || r === "linkedin";
    textes[r] = { texte: v.texte, premierCommentaire: porte && typeof v.premierCommentaire === "string" ? v.premierCommentaire.trim() : "" };
  }
  return textes;
}

export interface DemandeReport { creneauId: string; reseau: string; texte: string; premierCommentaire?: string; auteur: "will"; cle: string }

/** TC5 : lecture d'une légende enregistrée pour la fiche (texte, texte automatique, premier commentaire). Valeur illisible : rien. */
export function legendeStockee(brut: unknown): { texte: string; simulation?: boolean; premierCommentaire?: string } | undefined {
  const l = brut as { texte?: unknown; simulation?: unknown; premierCommentaire?: unknown } | null;
  if (!l || typeof l.texte !== "string") return undefined;
  return { texte: l.texte, ...(l.simulation === true ? { simulation: true } : {}), ...(typeof l.premierCommentaire === "string" && l.premierCommentaire ? { premierCommentaire: l.premierCommentaire } : {}) };
}

/**
 * TC5 : valeur à écrire pour une légende. Champ absent du formulaire (`undefined`) : le premier commentaire déjà enregistré est gardé ;
 * champ présent : c'est la nouvelle valeur (vide = la personne l'a vidé). `null` : rien à écrire (même texte, même commentaire).
 */
export function fusionnerLegende(ancien: unknown, texte: string, nouveauPc: string | undefined, le: string): { texte: string; le: string; premierCommentaire?: string } | null {
  const a = ancien as { texte?: string; premierCommentaire?: string } | null;
  const anciennePc = a?.premierCommentaire ?? "";
  const pc = nouveauPc ?? anciennePc;
  if (a?.texte === texte && anciennePc === pc) return null;
  return { texte, le, ...(pc ? { premierCommentaire: pc } : {}) };
}
/**
 * TC5 : premier commentaire à reporter sur le créneau. Champ présent (même vide) : sa valeur, `""` seulement si la personne l'a vidé.
 * Champ absent : la valeur enregistrée si elle existe, sinon `undefined` (inconnu : jamais envoyé, donc jamais effacé sur le créneau).
 */
export function premierCommentaireAReporter(ancien: unknown, nouveauPc: string | undefined): string | undefined {
  if (nouveauPc !== undefined) return nouveauPc;
  const pc = (ancien as { premierCommentaire?: unknown } | null)?.premierCommentaire;
  return typeof pc === "string" && pc ? pc : undefined;
}
export type ResultatGeste = { ok: true; [k: string]: unknown } | { ok: false; message: string; [k: string]: unknown };
export interface DepsReport {
  passerelle: DepotsPasserelle;
  modifierTexte(demande: DemandeReport): Promise<ResultatGeste>;
}

function empreinte(texte: string): string {
  let h = 5381;
  for (const c of texte) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

/**
 * Visuel déjà « programme » : range la légende sur son créneau vivant (version +1 par le geste existant), puis le
 * repasse « valide » et « programme » par `programmerEnUnClic`. Garde refusée : rien n'est changé, la phrase est rendue.
 * Visuel non programmé ou même texte : rien à faire.
 */
export async function reporterLegendeSurCreneau(d: DepsReport, visuelId: string, reseau: IdReseau, texte: string, maintenant: string, premierCommentaire?: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const v = await d.passerelle.visuels.obtenir(visuelId);
  if (!v || v.statut !== "programme") return { ok: true };
  // Aussi un créneau resté « valide » ou « a_valider » par une panne après l'écriture du texte : le rejeu termine le travail.
  const c = await d.passerelle.creneaux.trouver((x) => x.visuelId === visuelId && (x.statut === "programme" || x.statut === "valide" || x.statut === "a_valider") && !x.retireLe);
  if (!c || !Object.hasOwn(c.heuresParReseau ?? {}, reseau)) return { ok: true };
  // Premier commentaire inconnu (`undefined`) : jamais envoyé, donc jamais effacé sur le créneau.
  const pc = premierCommentaire !== undefined && (reseau === "facebook" || reseau === "instagram" || reseau === "linkedin") ? premierCommentaire : undefined;
  if (c.textes?.[reseau]?.texte === texte && (pc === undefined || (c.textes?.[reseau]?.premierCommentaire ?? "") === pc)) {
    if (c.statut !== "programme") await programmerEnUnClic(d.passerelle, visuelId, "", maintenant);
    return { ok: true };
  }
  const r = await d.modifierTexte({ creneauId: c.id, reseau, texte, ...(pc !== undefined ? { premierCommentaire: pc } : {}), auteur: "will", cle: `lg${empreinte(`${reseau}|${texte}|${pc ?? ""}`)}` });
  if (!r.ok) return { ok: false, message: r.message };
  await programmerEnUnClic(d.passerelle, visuelId, "", maintenant);
  return { ok: true };
}

/**
 * Geste de modification du texte pour la fiche carrousel : port de retrait à `null`. Jamais de retrait chez le diffuseur
 * depuis ce chemin ; si un post est possible, la garde rend sa phrase et rien n'est écrit.
 */
export async function modifierTexteSansRetrait(demande: DemandeTexte): Promise<ResultatDeplacement> {
  return modifierTexteProgramme(await depsDeplacementServeur(null), demande);
}

/**
 * Réseaux « à compléter » d'une fiche : d'après le texte du créneau vivant s'il existe (c'est lui qui part), sinon d'après la
 * légende enregistrée du visuel. Une légende enregistrée mais jamais reportée (garde refusée) reste donc signalée au rechargement.
 */
export async function reseauxACompleter(creneaux: DepotsPasserelle["creneaux"], visuelId: string, reseaux: readonly IdReseau[], legendes: Partial<Record<IdReseau, { texte?: string; simulation?: boolean }>>): Promise<IdReseau[]> {
  const c = await creneaux.trouver((x) => x.visuelId === visuelId && !x.retireLe && x.statut !== "archive");
  return reseaux.filter((r) => {
    if (c) return !c.textes?.[r]?.texte?.trim();
    const l = legendes[r];
    return !l?.texte?.trim() || l.simulation === true;
  });
}

/** Code court de l'adresse (`?report=`) : la phrase est écrite ici, jamais lue dans l'adresse. Un code inconnu ne montre rien. */
export const PHRASE_REPORT_REFUSE = "La légende est enregistrée, mais elle n'a pas pu être reportée sur la publication programmée : rien n'a été changé chez le diffuseur. Modifiez le texte depuis le calendrier ou chez le diffuseur.";
export function phraseDuCodeReport(code: string | undefined): string | undefined {
  return code === "refus" ? PHRASE_REPORT_REFUSE : undefined;
}
