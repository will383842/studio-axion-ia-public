"use client";

/**
 * Changement de date partagé (CAL-UX-E) : la semaine (ordinateur) et l'agenda (téléphone) changent le jour, et l'heure
 * quand la publication se replanifie, par les mêmes règles et les mêmes actions. Rien ne part d'ici sans l'une de ces actions.
 */
import { useMemo, useRef, useState } from "react";
import { decalerEntree } from "@/app/(studio)/calendrier/actions/decaler";
import { deplacerProgrammationAction } from "@/app/(studio)/calendrier/actions/deplacer";
import { deplacerPublicationLocaleAction } from "@/app/(studio)/calendrier/actions/deplacer-publication-locale";
import { replanifierPublicationAction } from "@/app/(studio)/calendrier/actions/replanifier";
import { plageSemaine } from "@/lib/calendrier-plages";
import { heureLisible, jourLisible, type EntreeCarte } from "./CarteEntreeCalendrier";
import { PHRASES_VERROU, lireCleFiche, verrouFiche } from "./FicheEntree";
import { PHRASE_DEPUIS_LA_VIDEO, apercuReseau, deplacerEntree, estProgrammeeDeplacable, estPublicationLocaleDeplacable, type EntreeApercu } from "./apercu-reseau";

export type DecalerLeJour = (saisie: { id: string; nouveauJour: string; raison: string; cle: string }) => Promise<{ ok: true; donnees: unknown; avertissement?: string } | { ok: false; message: string }>;

/** Action de CAL-23 pour une publication DÉJÀ programmée : elle la retire chez Zernio puis la recrée au nouveau jour. */
export type DeplacerLaProgrammation = (cle: string, nouveauJour: string, cleFormulaire: string) => Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>;

/** Action d'une publication LOCALE programmée : elle change seulement la date du Studio, sans aucun appel au diffuseur. */
export type DeplacerLaPublicationLocale = (cle: string, nouveauJour: string, cleFormulaire: string) => Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>;

/** Lot 5 · action de replanification (ADR-0017) : un réseau, jour + heure de Paris, aussi chez Zernio. Doublure en test. */
export type ReplanifierLaPublication = (cle: string, jour: string, heure: string, cleFormulaire: string) => Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>;

export interface ActionsChangerDate {
  /** Action de décalage de L4-06 (doublure en test). */
  decaler?: DecalerLeJour;
  /** Action de déplacement d'une publication déjà programmée, CAL-23 (doublure en test). */
  deplacerProgramme?: DeplacerLaProgrammation;
  /** Action de déplacement d'une publication LOCALE programmée, pas encore partie (doublure en test). */
  deplacerLocale?: DeplacerLaPublicationLocale;
  /** Action de replanification d'une publication (date et heure, aussi chez Zernio) : l'aiguillage des entrées `replanifiable` (doublure en test). */
  replanifier?: ReplanifierLaPublication;
}

const RAISON = "Déplacée depuis l'aperçu du calendrier";
const PHRASE_PAS_DEPLACABLE_D_ICI = "Cette publication ne peut pas être déplacée d'ici.";

/** Retour d'un dépôt de carte : montré sous la grille (fiche fermée ou non), avec la publication concernée. */
export interface RetourDepot {
  texte: string;
  ton: "alerte" | "info";
  titre: string;
}
const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export interface ProprietesChangerDate {
  entrees: readonly EntreeApercu[];
  aujourdhui: string;
  /** N'importe quel jour de Paris de la semaine montrée. */
  semaineDu: string;
  /** « mois » : la grille montre tout le mois, la phrase « autre semaine » n'a pas lieu d'être. Par défaut : la semaine. */
  grille?: "semaine" | "mois";
  actions?: ActionsChangerDate;
}

/** Les entrées avec les jours changés ici par-dessus les données reçues, et les gestes de changement de date. */
export function useChangerDate({ entrees, aujourdhui, semaineDu, grille = "semaine", actions = {} }: ProprietesChangerDate) {
  const {
    decaler = decalerEntree as DecalerLeJour,
    deplacerProgramme = deplacerProgrammationAction as DeplacerLaProgrammation,
    deplacerLocale = deplacerPublicationLocaleAction as DeplacerLaPublicationLocale,
    replanifier = replanifierPublicationAction as ReplanifierLaPublication,
  } = actions;
  const [deplacements, setDeplacements] = useState<Readonly<Record<string, { jour: string; heure?: string }>>>({});
  const [retour, setRetour] = useState<{ cle: string; texte: string; ton: "alerte" | "info" } | null>(null);
  const [retourDepot, setRetourDepot] = useState<RetourDepot | null>(null);
  // Les demandes se suivent l'une après l'autre : aucune n'est jetée (un « Annuler » ou un 2e dépôt pendant l'attente passe après).
  const file = useRef<Promise<unknown>>(Promise.resolve());
  // Seule `mettreDeplacement` change les jours déplacés : elle tient la référence à jour en même temps que l'état
  // (aucune recopie pendant le rendu, règle react-hooks/refs) ; les appels en file la relisent à jour.
  const deplacementsRef = useRef<Readonly<Record<string, { jour: string; heure?: string }>>>({});


  // Les jours changés ici s'appliquent par-dessus les données reçues : un nouvel envoi de la page ne les écrase pas.
  const liste = useMemo(() => entrees.reduce<readonly EntreeApercu[]>((acc, e) => (deplacements[e.cle] ? deplacerEntree(acc, e.cle, deplacements[e.cle].jour, deplacements[e.cle].heure) : acc), entrees), [entrees, deplacements]);

  /** L'entrée telle qu'elle est À CET INSTANT (jours déjà changés ici compris), pas telle qu'elle était au clic. */
  const entreeAJour = (cle: string): EntreeApercu | undefined => {
    const base = entrees.find((e) => e.cle === cle);
    const d = deplacementsRef.current[cle];
    return base && d ? deplacerEntree([base], cle, d.jour, d.heure)[0] : base;
  };
  const mettreDeplacement = (suite: (d: Readonly<Record<string, { jour: string; heure?: string }>>) => Readonly<Record<string, { jour: string; heure?: string }>>) => {
    deplacementsRef.current = suite(deplacementsRef.current);
    setDeplacements(suite);
  };
  const enFile = <T,>(f: () => Promise<T>): Promise<T> => {
    const p = file.current.then(f);
    file.current = p.catch(() => undefined);
    return p;
  };

  /**
   * Un changement de date (champ, ou carte déposée). `heure` : celle choisie ; absente, l'heure d'origine est gardée.
   * `retourArriere` : remise d'une carte à sa place (« Annuler »), même action, nouvelle clé de formulaire.
   */
  async function changer(cleEntree: string, jour: string, heureChoisie: string | undefined, origine: "fiche" | "depot"): Promise<boolean> {
    // Relue au départ de l'appel : une demande précédente a pu changer le jour entre-temps.
    const cible = entreeAJour(cleEntree);
    if (!cible || !jourLisible(jour)) return true;
    const resume = (cible.titre || cible.texte || "").trim().slice(0, 60);
    const titre = `${apercuReseau(cible, aujourdhui).nomReseau}${resume ? ` — ${resume}` : ""}`;
    const signaler = (texte: string, ton: "alerte" | "info") => {
      if (origine === "depot") setRetourDepot({ texte, ton, titre });
      else setRetour({ cle: cible.cle, texte, ton });
    };
    const refuser = (texte: string) => {
      signaler(texte, "alerte");
      return false;
    };
    const replanifiable = apercuReseau(cible, aujourdhui).replanifiable;
    const heure = heureLisible(heureChoisie) ?? heureLisible(cible.heure);
    if (jour === cible.jour && (!replanifiable || heure === heureLisible(cible.heure))) return true;
    // Déjà programmée (entrée de créneau, à venir) : sa date se change quand même ; son texte reste verrouillé par ailleurs.
    // Publication LOCALE programmée : même chose, mais le changement reste dans le Studio (aucun appel au diffuseur).
    const locale = estPublicationLocaleDeplacable(cible, aujourdhui);
    const programmee = estProgrammeeDeplacable(cible, aujourdhui);
    if (!replanifiable && !programmee && !locale) {
      const verrou = verrouFiche(cible, aujourdhui);
      if (verrou) return refuser(PHRASES_VERROU[verrou]);
    }
    if (jour < aujourdhui) return refuser("Impossible : ce jour est passé.");
    const cle = lireCleFiche(cible.cle);
    if (replanifiable && !heure) return refuser("Indiquez une heure (HH:MM).");
    const phraseNonDeplacable = cible.type === "video" ? PHRASE_DEPUIS_LA_VIDEO : PHRASE_PAS_DEPLACABLE_D_ICI;
    if (!replanifiable && !locale && (!cle || cle.origine !== "creneau")) return refuser(phraseNonDeplacable);
    const avant = deplacementsRef.current[cible.cle];
    const revenir = () =>
      mettreDeplacement((d) => Object.fromEntries([...Object.entries(d).filter(([k]) => k !== cible.cle), ...(avant ? [[cible.cle, avant]] : [])]));
    mettreDeplacement((d) => ({ ...d, [cible.cle]: { jour, ...(replanifiable && heure ? { heure } : {}) } }));
    setRetour(null);
    if (origine === "depot") setRetourDepot(null);
    // Phrase du jour hors de la grille montrée : la carte n'y sera plus, il faut le dire.
    const autreSemaine = grille === "semaine" && !plageSemaine(semaineDu).jours.includes(jour)
      ? `Déplacée au ${JOUR_COURT.format(new Date(`${jour}T12:00:00Z`))}, dans une autre semaine : elle n'est plus dans cette grille.`
      : null;
    const dire = (r: { ok: true; donnees: { message?: string } } | { ok: false; message: string }): boolean => {
      if (!r.ok) {
        revenir();
        return refuser(r.message);
      }
      const texte = [autreSemaine, r.donnees.message].filter(Boolean).join(" ");
      if (texte) signaler(texte, "info");
      return true;
    };
    try {
      if (replanifiable && heure) {
        // Lot 5 : le service décide du chemin (local, Zernio programmé, brouillon) et ne change rien si Zernio refuse.
        return dire(await replanifier(cible.cle, jour, heure, crypto.randomUUID()));
      } else if (locale) {
        // Publication locale : le service change seulement la date du Studio. Aucun appel au diffuseur, aucun faux succès.
        return dire(await deplacerLocale(cible.cle, jour, crypto.randomUUID()));
      } else if (programmee) {
        // CAL-23 : le Studio la retire chez Zernio puis la recrée au nouveau jour. Aucune écriture locale : le serveur seul décide.
        return dire(await deplacerProgramme(cible.cle, jour, crypto.randomUUID()));
      } else if (cle && cle.origine === "creneau") {
        const r = await decaler({ id: cle.id, nouveauJour: jour, raison: RAISON, cle: crypto.randomUUID() });
        if (!r.ok) {
          revenir();
          return refuser(r.message);
        }
        // Décalage réussi : rien n'est remis en place. Avertissement du serveur repris tel quel, après la phrase « autre semaine » s'il y a lieu.
        const texte = [autreSemaine, r.avertissement].filter(Boolean).join(" ");
        if (texte) signaler(texte, "info");
        return true;
      } else {
        // Inatteignable après la garde ci-dessus ; on rend la carte à son jour plutôt que de laisser un faux déplacement.
        revenir();
        return refuser(phraseNonDeplacable);
      }
    } catch {
      revenir();
      return refuser("Le changement de date n'a pas pu être fait. Réessayez.");
    }
  }

  // Carte déposée sur un autre jour : l'heure d'origine est gardée (relue au départ de l'appel). `false` : le serveur a refusé, la grille retire son bandeau.
  const deposer = (carte: EntreeCarte, jour: string) => enFile(() => changer(carte.cle, jour, entreeAJour(carte.cle)?.heure, "depot"));
  // « Annuler » (10 s) : même action vers l'ancien jour, mise à la suite des demandes en cours (jamais jetée).
  const annulerDepot = (carte: EntreeCarte, jourAvant: string) => {
    void enFile(() => changer(carte.cle, jourAvant, entreeAJour(carte.cle)?.heure, "depot"));
  };

  /** Change la date (et l'heure si elle est donnée) de l'entrée `cle`, depuis le tiroir. */
  const changerDate = (cle: string, jour: string) => enFile(() => changer(cle, jour, undefined, "fiche"));
  const changerDateHeure = (cle: string, jour: string, heure: string) => enFile(() => changer(cle, jour, heure, "fiche"));
  const effacerRetour = () => setRetour(null);

  return { liste, deplacements, retour, retourDepot, changerDate, changerDateHeure, deposer, annulerDepot, effacerRetour };
}
