/**
 * Catalogue des capacités : lignes du chantier 9 (C9-03). 12 lignes, jamais permises par un profil.
 *
 * C9-42-b : les objets livrés passent de `prevu` à `eteint` — mais un objet livré ne suffit pas : `eteint` veut dire
 * « livré, branché, consommé par un générateur » (cf. `accroche.script`, resté `prevu` : « aucune déclaration de
 * générateur ne la consomme »). Trois lignes sortent donc de `prevu` — celles dont la déclaration d'un générateur
 * consomme la capacité (`tableau-anime` : chiffre, étape, marque ; garde `liaison-facade.test.ts`) :
 *
 * - `objet.chiffre`, `objet.etape`, `objet.marque` : `eteint`. Rien n'est allumé pour autant : c'est le profil du
 *   tableau animé (ALLUMER-OBJETS-TABLEAU-v20g, Williams 20/11) qui les ouvre, inchangé.
 * - les 8 autres objets livrés (trait, étiquette, appel, cartes, schéma, écran, réseau-schéma, manuscrit) :
 *   `prevu`. Leur pièce existe (filet C9-42a) mais aucune déclaration de générateur ne les consomme : les passer à
 *   `eteint` ferait échouer la garde N-01a (`liaison-facade.test.ts`) et sortirait du sens que le catalogue donne à
 *   `eteint`. Ils sortiront de `prevu` avec la fiche qui les déclare.
 * - `objet.emoji` : `prevu`, aucune pièce ne le porte (attente W-K / W-14).
 */
import { ID } from "../noms";
import type { LigneCatalogue } from "./types";

export const LIGNES_OBJETS: readonly LigneCatalogue[] = Object.freeze([
  { id: ID.objetTrait, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetMarque, etat: "eteint", chantier: "9", decision: "D3 § C" },
  { id: ID.objetEtiquette, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetAppel, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetChiffre, etat: "eteint", chantier: "9", decision: "D3 § C" },
  { id: ID.objetEtape, etat: "eteint", chantier: "9", decision: "D3 § C" },
  { id: ID.objetCartes, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetSchema, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetEcran, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetReseauSchema, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetManuscrit, etat: "prevu", chantier: "9", decision: "D3 § C" },
  { id: ID.objetEmoji, etat: "prevu", chantier: "9", decision: "D3 § C", note: "attend W-K / W-14" },
]);
