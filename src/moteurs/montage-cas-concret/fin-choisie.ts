/** FIX-CC-FIN-CHOIX-b1 : la fin choisie dans le formulaire (D1, DECISIONS-DELEGUEES-17-11.md point 7, Williams 17/11 22:18).
 * Deux valeurs : « premier-echange » (envoyée par le formulaire) et « rendez-vous » (anciens projets, inchangée).
 * Tables à part : jamais dans `TABLE_FINS_DIAGNOSTIC` (la rotation L3a et les tests qui figent la banque n'y voient rien).
 * Absente (`finDemandee` non posée) : aucune fin, exactement #1094. */
import type { FinTable } from "@/briques/fins";
import type { ReseauCas } from "@/formats/cas-concret";

/** D1 (17/11 22:18, délégation de Williams) : seule phrase de fin proposée au choix. */
export const VALIDATION_D1 = Object.freeze({ par: "will" as const, le: "2026-11-17", source: "validée par délégation de Williams, 17/11 22:18 (D1, DECISIONS-DELEGUEES-17-11.md point 7)" });
export const DIT_FIN_RENDEZ_VOUS = "Prenez rendez-vous pour votre diagnostic IA gratuit de 45 minutes.";
export const ECRAN_FIN_RENDEZ_VOUS = "Prenez rendez-vous";
export const TABLE_FINS_RENDEZ_VOUS: readonly FinTable[] = Object.freeze(([
  { id: "fin-if-rdv-45", groupe: "instagram-facebook", type: "rendez-vous", dit: DIT_FIN_RENDEZ_VOUS, ecran: ECRAN_FIN_RENDEZ_VOUS, validee: true, validation: VALIDATION_D1 },
  { id: "fin-ty-rdv-45", groupe: "tiktok-youtube",     type: "rendez-vous", dit: DIT_FIN_RENDEZ_VOUS, ecran: ECRAN_FIN_RENDEZ_VOUS, validee: true, validation: VALIDATION_D1 },
  { id: "fin-li-rdv-45", groupe: "linkedin",           type: "rendez-vous", dit: DIT_FIN_RENDEZ_VOUS, ecran: ECRAN_FIN_RENDEZ_VOUS, validee: true, validation: VALIDATION_D1 },
] as FinTable[]).map((l) => Object.freeze(l)));
/** Suite « rendez-vous » : la phrase D1 puis la phrase du lien du réseau DÉJÀ en banque (banque.ts:174-177). */
export const FINS_RENDEZ_VOUS: Readonly<Record<ReseauCas, readonly string[]>> = Object.freeze({
  facebook: ["fin-if-rdv-45", "fin-fb-lien-commentaire"],
  instagram: ["fin-if-rdv-45", "fin-ig-lien-profil"],
  tiktok: ["fin-ty-rdv-45", "fin-tt-lien-profil"],
  linkedin: ["fin-li-rdv-45", "fin-li-lien-commentaire"],
});

/** Accord du propriétaire : les prochaines vidéos se terminent par « un premier échange gratuit ». */
export const VALIDATION_PREMIER_ECHANGE = Object.freeze({ par: "will" as const, le: "2026-12-23", source: "accord du propriétaire : fin « un premier échange gratuit »" });
export const DIT_FIN_PREMIER_ECHANGE = "Réservez un premier échange gratuit.";
export const ECRAN_FIN_PREMIER_ECHANGE = "Réservez un premier échange gratuit";
const ligne = (id: string, groupe: FinTable["groupe"]): FinTable => ({ id, groupe, type: "rendez-vous", dit: DIT_FIN_PREMIER_ECHANGE, ecran: ECRAN_FIN_PREMIER_ECHANGE, validee: true, validation: VALIDATION_PREMIER_ECHANGE });
const lien = (id: string, groupe: FinTable["groupe"], dit: string, ou: string, reseau: ReseauCas): FinTable => ({ id, groupe, type: "lien", dit, ecran: `Premier échange gratuit · lien ${ou}`, reseaux: [reseau], validee: true, validation: VALIDATION_PREMIER_ECHANGE });
/** La demande puis ses phrases de lien (mêmes phrases dites que la banque, bulle propre à cette fin). */
export const TABLE_FINS_PREMIER_ECHANGE: readonly FinTable[] = Object.freeze([
  ligne("fin-if-echange", "instagram-facebook"),
  ligne("fin-ty-echange", "tiktok-youtube"),
  ligne("fin-li-echange", "linkedin"),
  lien("fin-fb-lien-commentaire-echange", "instagram-facebook", "Le lien est en commentaire.", "en commentaire", "facebook"),
  lien("fin-ig-lien-profil-echange", "instagram-facebook", "Le lien est dans mon profil.", "dans le profil", "instagram"),
  lien("fin-tt-lien-profil-echange", "tiktok-youtube", "Le lien est dans mon profil.", "dans le profil", "tiktok"),
  lien("fin-li-lien-commentaire-echange", "linkedin", "Le lien est en premier commentaire.", "en commentaire", "linkedin"),
].map((l) => Object.freeze(l)));
export const FINS_PREMIER_ECHANGE: Readonly<Record<ReseauCas, readonly string[]>> = Object.freeze({
  facebook: ["fin-if-echange", "fin-fb-lien-commentaire-echange"],
  instagram: ["fin-if-echange", "fin-ig-lien-profil-echange"],
  tiktok: ["fin-ty-echange", "fin-tt-lien-profil-echange"],
  linkedin: ["fin-li-echange", "fin-li-lien-commentaire-echange"],
});

export type FinDemandee = "rendez-vous" | "premier-echange";
/** La suite, la table et le nom (dit dans les raisons) de chaque fin au choix. */
export const FINS_AU_CHOIX: Readonly<Record<FinDemandee, { suites: Readonly<Record<ReseauCas, readonly string[]>>; table: readonly FinTable[]; nom: string }>> = Object.freeze({
  "rendez-vous": { suites: FINS_RENDEZ_VOUS, table: TABLE_FINS_RENDEZ_VOUS, nom: "rendez-vous" },
  "premier-echange": { suites: FINS_PREMIER_ECHANGE, table: TABLE_FINS_PREMIER_ECHANGE, nom: "premier échange" },
});
/** Lecture tolérante : seules les deux valeurs exactes ; tout le reste = aucune (undefined). */
export const lireFinDemandee = (v: unknown): FinDemandee | undefined => (v === "rendez-vous" || v === "premier-echange" ? v : undefined);
