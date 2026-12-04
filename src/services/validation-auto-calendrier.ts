/**
 * Validation AUTOMATIQUE des créneaux du calendrier (Pinterest d'abord). ÉTEINTE par défaut : protégée par le réglage
 * booléen `publication.validation_auto_active` (faux tant que personne ne l'allume).
 *
 * Ce service ne fait que VALIDER (statut `valide`, `valideeLe`, `valideePar = "auto-studio"`), par la MÊME voie d'écriture
 * que la validation manuelle (`validerEntree`, CAL-21). Il n'envoie rien, ne programme rien et n'écrit aucun réglage :
 * le tour d'envoi du calendrier reste une autre fiche.
 *
 * Règles :
 *  - réglage éteint, illisible ou en erreur : aucune lecture, aucune écriture ;
 *  - seuls les créneaux « à valider » qui passent le contrôle PUR (`controlerValidationAuto`) sont validés ;
 *  - un créneau dont une heure est passée n'est JAMAIS validé ;
 *  - idempotent : un créneau déjà validé n'est plus « à valider », donc repris une seconde fois sans effet.
 */
import "server-only";
import type { CreneauEditorial } from "@/domaine/plan-editorial/types";
import { controlerValidationAuto } from "@/domaine/plan-editorial/validation-auto";
import { heurePassee } from "@/domaine/plan-editorial/statuts";
import { depots } from "./_commun";
import { lireInterrupteursPublication } from "./publication-editoriale-interrupteurs";
import { validerEntree, type DepsValiderEntree } from "./valider-entree";

export { CLE_VALIDATION_AUTO } from "@/domaine/interrupteurs/registre";

/** Auteur écrit dans `valideePar` : jamais le fondateur, la trace dit d'où vient la validation. */
export const PAR_VALIDATION_AUTO = "auto-studio";

/** Identifiant de l'interrupteur dans le registre de la publication (`src/domaine/interrupteurs/registre.ts`). */
const ID_VALIDATION_AUTO = "validation-auto";

export interface ResultatValidationAuto {
  /** Le réglage était-il allumé ? Faux : rien n'a été lu ni écrit. */
  actif: boolean;
  /** Créneaux « à valider » examinés. */
  examines: number;
  /** Identifiants validés par ce passage. */
  valides: string[];
  /** Créneaux conformes au départ mais laissés tranquilles (heure passée, contrôle refusé). */
  refuses: { creneauId: string; raisons: string[] }[];
  /** Échecs d'écriture ou de validation. */
  erreurs: { creneauId: string; raison: string }[];
}

export interface DepsValidationAuto {
  lister(): Promise<CreneauEditorial[]>;
  obtenir(id: string): Promise<CreneauEditorial | null>;
  enregistrer(creneau: CreneauEditorial): Promise<CreneauEditorial>;
  visuel(id: string): Promise<{ epingle?: { lien?: string } } | null>;
  maintenant(): string;
}

export interface InjectionsValidationAuto {
  /** Lecture du réglage (défaut : `publication.validation_auto_active`). Seul le booléen vrai allume. */
  lireActif?: () => Promise<unknown>;
  lister?: DepsValidationAuto["lister"];
  obtenir?: DepsValidationAuto["obtenir"];
  enregistrer?: DepsValidationAuto["enregistrer"];
  visuel?: DepsValidationAuto["visuel"];
  maintenant?: DepsValidationAuto["maintenant"];
  /** Contrôle avant départ d'une épingle (défaut : `controlerCreneauEpingle`, lecture de la page cible à la périphérie). */
  controlerEpingle?: DepsValiderEntree["controlerEpingle"];
}

/** Le réglage de validation automatique est-il allumé ? Absent, illisible ou en erreur = éteint. */
export async function validationAutoActive(): Promise<boolean> {
  try {
    return (await lireInterrupteursPublication()).some((etat) => etat.id === ID_VALIDATION_AUTO && etat.allume === true);
  } catch {
    return false;
  }
}

function depsReelles(injections: InjectionsValidationAuto): DepsValidationAuto {
  const d = depots();
  return {
    lister: injections.lister ?? (() => d.creneauxEditoriaux.lister()),
    obtenir: injections.obtenir ?? ((id) => d.creneauxEditoriaux.obtenir(id)),
    enregistrer: injections.enregistrer ?? ((creneau) => d.creneauxEditoriaux.enregistrer(creneau)),
    visuel: injections.visuel ?? ((id) => d.visuels.obtenir(id)),
    maintenant: injections.maintenant ?? (() => new Date().toISOString()),
  };
}

/**
 * Valide automatiquement les créneaux complets et conformes. Rend un compte-rendu lisible ; ne lève jamais pour un
 * créneau donné (les erreurs sont rangées dans `erreurs`).
 */
export async function validerAutomatiquementCreneaux(injections: InjectionsValidationAuto = {}): Promise<ResultatValidationAuto> {
  const sortie: ResultatValidationAuto = { actif: false, examines: 0, valides: [], refuses: [], erreurs: [] };

  let actif = false;
  try {
    actif = (await (injections.lireActif ?? validationAutoActive)()) === true;
  } catch {
    actif = false;
  }
  sortie.actif = actif;
  if (!actif) return sortie;

  const deps = depsReelles(injections);
  const maintenantIso = deps.maintenant();
  const maintenant = new Date(maintenantIso);

  const candidats = (await deps.lister()).filter((creneau) => creneau.statut === "a_valider");
  sortie.examines = candidats.length;

  // Même voie d'écriture que la validation manuelle (CAL-21) : jamais recopiée ici.
  const depsValidation: DepsValiderEntree = {
    obtenir: (id) => deps.obtenir(id),
    enregistrer: (creneau) => deps.enregistrer(creneau),
    // Aucun envoi demandé par la validation automatique : le tour du calendrier s'en charge (autre fiche).
    reglagesOuverts: async () => false,
    controlerEpingle: injections.controlerEpingle ?? (async (x) => (await import("@/services/epingles/controle-epingle-depart")).controlerCreneauEpingle(x)),
  };

  for (const candidat of candidats) {
    // Relecture juste avant décision : la liste peut dater, et c'est la même garantie qu'un geste manuel.
    const creneau = await deps.obtenir(candidat.id);
    if (!creneau || creneau.statut !== "a_valider") continue;

    if (heurePassee(creneau.heuresParReseau, maintenant)) {
      sortie.refuses.push({ creneauId: creneau.id, raisons: ["Heure passée : elle ne se valide pas seule."] });
      continue;
    }

    const visuel = creneau.visuelId ? await deps.visuel(creneau.visuelId) : null;
    const controle = controlerValidationAuto({
      ...creneau,
      ...(visuel?.epingle?.lien ? { lien: visuel.epingle.lien } : {}),
    });
    if (!controle.ok) {
      sortie.refuses.push({ creneauId: creneau.id, raisons: controle.raisons });
      continue;
    }

    try {
      const resultat = await validerEntree(depsValidation, creneau.id, PAR_VALIDATION_AUTO, maintenant);
      if (resultat.ok) sortie.valides.push(creneau.id);
      else sortie.erreurs.push({ creneauId: creneau.id, raison: resultat.message });
    } catch (e) {
      sortie.erreurs.push({ creneauId: creneau.id, raison: e instanceof Error ? e.message : "Validation impossible." });
    }
  }

  return sortie;
}
