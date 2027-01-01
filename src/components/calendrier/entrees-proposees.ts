/**
 * Les créneaux « Proposée » (« Garder en proposé ») montrés dans la Semaine, le Mois et le Jour. Module PUR.
 * Ce ne sont JAMAIS des publications : leur clé commence par « propose: » (ni « creneau: », donc rien ne les glisse), elles n'entrent
 * dans aucun compteur ni aucune cadence, et un clic mène au panneau « Plan du jour » de leur jour, jamais à un aperçu d'envoi.
 */
import { adresseVueJour } from "@/lib/calendrier-plages";
import type { EntreeCarte } from "./CarteEntreeCalendrier";
import type { TableLibelles } from "./PastilleStatutPlan";

export const PREFIXE_PROPOSEE = "propose:";
export const ANCRE_PLAN_DU_JOUR = "plan-du-jour";

export const estProposee = (e: Pick<EntreeCarte, "cle">): boolean => e.cle.startsWith(PREFIXE_PROPOSEE);

/** Adresse de la vue Jour, positionnée sur « Plan du jour ». `suite` : réseaux et filtres déjà écrits (« &reseaux=… »). */
export const adressePlanDuJour = (jour: string, suite = ""): string => `${adresseVueJour(jour, suite)}#${ANCRE_PLAN_DU_JOUR}`;

/** Libellé d'une entrée proposée : « Proposée » (jamais « Idée de l'IA », qui reste le mot de la table du domaine). */
export const LIBELLE_PROPOSEE = "Proposée";

/** Table de libellés pour une carte : si l'entrée est proposée, son état « idee » se lit « Proposée » (même ton en pointillé). */
export const libellesPourEntree = (e: Pick<EntreeCarte, "cle">, libelles?: TableLibelles): TableLibelles | undefined =>
  estProposee(e) ? { ...libelles, idee: { libelle: LIBELLE_PROPOSEE, ton: "pointille" } } : libelles;
