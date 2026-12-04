"use server";

/** RC-31 : stock de messages à faire passer. Chaque action commence par exigerSession(). Rien n'est supprimé : on archive. */
import { revalidatePath } from "next/cache";
import { verifierSaisieStock, comptesDe, creerEntreeStock, estActif, archiverMessage, planifierEntree, type MessageStock, type PrioriteStock } from "@/domaine/stock-messages";
import type { IdReseau } from "@/domaine/types";
import { canauxZernioEnregistres } from "@/services/comptes-envoi-zernio";
import type { CanalRepere } from "@/components/calendrier/comptes-calendrier";
import { nouvelId } from "@/lib/ids";
import { depots, ErreurStudio, essayer, maintenant, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";

/** Les réseaux qui ont plusieurs comptes (les seuls où le stock garde un compte). */
const SERVICES_A_COMPTES: readonly string[] = ["linkedin", "facebook"];

/** D14 · chaque compte doit être un canal enregistré, LinkedIn ou Facebook, d'un réseau coché pour ce message. Sinon : « Compte inconnu. » */
async function verifierComptesConnus(comptes: string[], reseaux: IdReseau[]): Promise<void> {
  const canaux = (await canauxZernioEnregistres().catch(() => null))?.canaux ?? [];
  for (const id of comptes) {
    const canal = canaux.find((c) => c.id === id);
    if (!canal || !SERVICES_A_COMPTES.includes(canal.service) || !reseaux.includes(canal.service as IdReseau)) throw new ErreurStudio("COMPTE_INCONNU", "Compte inconnu.");
  }
}

/** D14 · les comptes LinkedIn et Facebook enregistrés, pour les cases et les pastilles de « Mes textes ». Lecture seule ; ne lève jamais. */
export async function listerComptesStockAction(): Promise<CanalRepere[]> {
  await exigerSession();
  try {
    const canaux = (await canauxZernioEnregistres())?.canaux ?? [];
    return canaux.filter((c) => SERVICES_A_COMPTES.includes(c.service)).map((c) => ({ id: c.id, nom: c.nom, service: c.service, ...(c.genre ? { genre: c.genre } : {}) }));
  } catch {
    return [];
  }
}

export async function creerEntreeStockAction(e: {
  texte: string;
  reseaux: IdReseau[];
  format?: string;
  priorite: PrioriteStock;
  echeance?: string;
  /** D14 · comptes visés (LinkedIn, Facebook) : identifiants Zernio des canaux enregistrés. */
  comptes?: string[];
  /** Clé de rejeu du formulaire : un double clic ne crée qu'une entrée. */
  cle?: string;
}): Promise<Resultat<MessageStock>> {
  await exigerSession();
  return essayer(async () => {
    // Un champ d'échéance laissé vide = pas d'échéance.
    const saisie = { ...e, echeance: e.echeance?.trim() ? e.echeance : undefined };
    const erreur = verifierSaisieStock(saisie);
    if (erreur) throw erreur === "Compte inconnu." ? new ErreurStudio("COMPTE_INCONNU", erreur) : new Error(erreur);
    if (saisie.comptes?.length) await verifierComptesConnus(saisie.comptes, saisie.reseaux);
    const texte = e.texte.trim();
    const cle = e.cle?.trim();
    const id = cle ? `stk-${cle}` : nouvelId("stk");
    if (cle) {
      const existante = await depots().stockMessages.obtenir(id);
      if (existante) {
        const memes =
          existante.texte === texte &&
          existante.priorite === saisie.priorite &&
          existante.echeance === saisie.echeance &&
          (existante.format ?? undefined) === (saisie.format ?? undefined) &&
          JSON.stringify(existante.reseaux ?? []) === JSON.stringify(saisie.reseaux) &&
          JSON.stringify([...comptesDe(existante)].sort()) === JSON.stringify([...(saisie.comptes ?? [])].sort());
        if (!memes) throw new Error("Cette saisie a déjà servi pour un autre message : rechargez la page.");
        // Même texte déjà archivé, planifié ou publié : pas de faux succès, on le dit clairement.
        if (!estActif(existante)) throw new ErreurStudio("DEJA_PLACE", "Ce texte est déjà placé ou archivé.");
        return existante;
      }
    }
    const entree = await depots().stockMessages.enregistrer(creerEntreeStock({ ...saisie, texte, id }, maintenant()));
    revalidatePath("/ecrire");
    return entree;
  });
}

export async function planifierEntreeStockAction(id: string, creneauId: string): Promise<Resultat<MessageStock>> {
  await exigerSession();
  return essayer(async () => {
    const m = await depots().stockMessages.obtenir(id);
    if (!m) throw new Error("Ce message n'est plus dans le stock.");
    const r = await depots().stockMessages.enregistrer(planifierEntree(m, creneauId));
    revalidatePath("/ecrire");
    return r;
  });
}

export async function archiverEntreeStockAction(id: string): Promise<Resultat<MessageStock>> {
  await exigerSession();
  return essayer(async () => {
    const m = await depots().stockMessages.obtenir(id);
    if (!m) throw new Error("Ce message n'est plus dans le stock.");
    const r = await depots().stockMessages.enregistrer(archiverMessage(m, maintenant()));
    revalidatePath("/ecrire");
    return r;
  });
}
