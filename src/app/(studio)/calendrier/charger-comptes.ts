import "server-only";
import type { IdReseau } from "@/domaine/types";
import { compteCibleValide } from "./compte-cible";
import { plateformeZernio } from "@/fournisseurs/publication/zernio-corps";
import { pageInterdite } from "@/fournisseurs/publication/zernio-pages-interdites";
import { canauxZernioEnregistres, comptesACocherZernio } from "@/services/comptes-envoi-zernio";
import type { ComptesReseauEnvoi } from "@/domaine/comptes-envoi";
import type { CanalRepere } from "@/components/calendrier/comptes-calendrier";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";


/**
 * Compte cible de chaque réseau pour un ajout manuel. Lecture seule : les comptes gardés au dernier « Tester » (aucun appel fournisseur).
 * Exactement UN compte relié et non déconnecté pour le réseau : son identifiant. Zéro ou plusieurs : « compte-studio ».
 * Ne lève jamais : en cas de panne, chaque réseau garde la valeur par défaut.
 */
export async function comptesCibles(reseaux: IdReseau[]): Promise<Partial<Record<IdReseau, string>>> {
  const defaut = (): Partial<Record<IdReseau, string>> => Object.fromEntries(reseaux.map((r) => [r, COMPTE_PAR_DEFAUT])) as Partial<Record<IdReseau, string>>;
  try {
    const canaux = (await canauxZernioEnregistres())?.canaux ?? [];
    const resultat = defaut();
    for (const r of reseaux) {
      try {
        if (r === "pinterest") continue; // jamais de tableau posé d'office : il se choisit explicitement
        const plateforme = plateformeZernio(r);
        const dispo = canaux.filter((c) => c.service === plateforme && !c.deconnecte && !(c.service === "facebook" && pageInterdite(c.id.includes(":fb:") ? c.id.split(":fb:")[1] : undefined, c.nom)));
        if (dispo.length === 1 && compteCibleValide(dispo[0].id)) resultat[r] = dispo[0].id;
      } catch {
        // Réseau que Zernio ne porte pas : valeur par défaut.
      }
    }
    return resultat;
  } catch {
    return defaut();
  }
}

/**
 * Comptes à cocher par réseau dans le formulaire d'ajout (pages LinkedIn et Facebook, tableaux Pinterest) : `comptesACocherZernio`, qui écarte déjà
 * les comptes déconnectés et la page interdite. Un réseau à un seul compte (hors Facebook et Pinterest) n'a rien à choisir. Lecture seule, aucun appel fournisseur.
 * Ne lève jamais : sans lecture ou en cas de panne, objet vide.
 */
export async function comptesParReseau(reseaux: IdReseau[]): Promise<Partial<Record<IdReseau, ComptesReseauEnvoi>>> {
  try {
    const canaux = (await canauxZernioEnregistres())?.canaux;
    const resultat: Partial<Record<IdReseau, ComptesReseauEnvoi>> = {};
    for (const r of reseaux) {
      const aCocher = comptesACocherZernio(r, canaux);
      if (aCocher) resultat[r] = aCocher;
    }
    return resultat;
  } catch {
    return {};
  }
}

/**
 * Les comptes LinkedIn et Facebook enregistrés, pour le repère de compte des cartes et la légende. Une seule lecture par page,
 * lecture seule, aucun appel fournisseur. Ne lève jamais : sans lecture ou en panne, liste vide (aucun repère inventé).
 */
export async function reperesComptes(): Promise<CanalRepere[]> {
  try {
    const canaux = (await canauxZernioEnregistres())?.canaux ?? [];
    return canaux.filter((c) => c.service === "linkedin" || c.service === "facebook").map((c) => ({ id: c.id, nom: c.nom, service: c.service, ...(c.genre ? { genre: c.genre } : {}) }));
  } catch {
    return [];
  }
}
