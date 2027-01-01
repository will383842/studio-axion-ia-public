"use client";

/**
 * Mode Agenda du calendrier sur téléphone (CAL-12b) : la semaine en liste, un jour après l'autre, une carte par
 * publication, sans défilement horizontal. Un appui sur une carte ouvre le tiroir de CAL-12 (ApercuPublication), qui
 * monte du bas sur téléphone. Un jour sans publication le dit en une phrase. Aujourd'hui est marqué ; la liste ne défile pas toute seule.
 * Disposition, mots et couleurs : la maquette validée (docs/maquettes/calendrier/calendrier-du-studio.html).
 */
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { adresseVueJour, plageSemaine } from "@/lib/calendrier-plages";
import type { PastillesCommentaire } from "@/domaine/calendrier/pastilles";
import { filtrerEntrees, type CriteresFiltre } from "@/domaine/calendrier/regroupement";
import { ApercuPublication } from "./ApercuPublication";
import { libelleJour } from "./BarreVue";
import { CarteEntreeCalendrier, jourLisible, trierEntrees, type EntreeCarte } from "./CarteEntreeCalendrier";
import type { TableLibelles } from "./PastilleStatutPlan";
import type { FormatAffiche } from "./formats-visuels";
import { LIBELLES_ENVOI, entreeVoisine, type EntreeApercu } from "./apercu-reseau";
import { adressePlanDuJour, estProposee } from "./entrees-proposees";
import { useChangerDate, type ActionsChangerDate } from "./useChangerDate";

/** Action de replanification (doublure en test) : même forme que `replanifierPublicationAction`. */
export type { ReplanifierLaPublication } from "./useChangerDate";

export interface ProprietesVueAgenda {
  entrees: readonly EntreeApercu[];
  /** N'importe quel jour de Paris (AAAA-MM-JJ) de la semaine à montrer ; illisible : la semaine d'aujourd'hui. */
  semaineDu: string;
  /** Jour de Paris d'aujourd'hui (AAAA-MM-JJ), fourni par l'appelant. */
  aujourdhui: string;
  /** Filtres du calendrier : la liste et les flèches du tiroir ne parcourent que les entrées gardées. Absent : toutes. */
  criteres?: CriteresFiltre;
  /** Actions de changement de date (doublures en test) : par défaut les actions serveur, comme la vue Semaine (useChangerDate). */
  actions?: ActionsChangerDate;
  /** Adresse de la vue Jour d'un jour (AAAA-MM-JJ). Fournie : le titre du jour devient un lien. Absente : simple titre. */
  lienJour?: (jour: string) => string;
  /** Version sérialisable de lienJour (une chaîne, pas une fonction) : seule utilisable depuis une page serveur. Ajoutée à /calendrier?vue=jour&date=… */
  suiteJour?: string;
  /** Format affiché par clé de carte (Reel, Épingle…), calculé côté serveur : le téléphone n'embarque pas les règles de format. Absent : chaque carte le lit sur ses marques. */
  formats?: Readonly<Record<string, FormatAffiche>>;
  /** Pastilles « 1er commentaire » par clé de carte, mêmes règles que la grille (calculées côté serveur). Absent : aucune pastille. */
  pastilles?: Readonly<Record<string, PastillesCommentaire>>;
  /** Créneaux « Proposée » (déjà filtrés) : cartes en pointillé, jamais des publications ; un clic ouvre « Plan du jour ». */
  proposees?: readonly EntreeCarte[];
  className?: string;
}

const PHRASE_JOUR_A_VENIR = "Vous n'avez rien de prévu ce jour.";
const PHRASE_JOUR_PASSE = "Vous n'aviez rien prévu ce jour-là.";
/** Mots de la maquette : un jour qui a des publications que les filtres masquent n'est pas un jour vide. */
const PHRASE_FILTRE = "Aucune publication avec ces filtres.";
const PHRASE_ILLISIBLE = "Semaine illisible. Revenez à aujourd'hui.";

/** Les mots de l'envoi par Buffer sont partagés avec la grille (apercu-reseau.ts). */
export const LIBELLES_AGENDA: TableLibelles = LIBELLES_ENVOI;

/** Bouton d'au moins 44 px de haut : un doigt l'atteint sans viser. */
const CARTE = "min-h-11 break-words";

/** La semaine en liste, jour par jour. */
export function VueAgenda({ entrees, semaineDu, aujourdhui, criteres, actions, lienJour, suiteJour, formats, pastilles, proposees = [], className }: ProprietesVueAgenda): ReactNode {
  const [ouverte, setOuverte] = useState<string | null>(null);
  // Même changement de date que la vue Semaine : jour et heure, aussi chez Zernio. Les jours changés ici s'affichent aussitôt.
  const { liste, retour, changerDate, changerDateHeure, effacerRetour } = useChangerDate({ entrees, aujourdhui, semaineDu, ...(actions ? { actions } : {}) });
  const visibles = useMemo(() => (criteres ? filtrerEntrees(liste, criteres) : liste), [liste, criteres]);
  const courante = ouverte ? liste.find((e) => e.cle === ouverte) : undefined;

  const repere = jourLisible(semaineDu) ? semaineDu : aujourdhui;
  if (!jourLisible(repere)) return <div className={cn("w-full min-w-0 rounded-xl border border-dashed border-trait-fort bg-surface-1 p-5 text-center text-sm text-texte-doux", className)}>{PHRASE_ILLISIBLE}</div>;
  const { jours } = plageSemaine(repere);
  const triees = trierEntrees(visibles);
  const proposeesTriees = trierEntrees(proposees);

  const ouvrir = (carte: EntreeCarte) => {
    if (!liste.some((e) => e.cle === carte.cle)) return;
    setOuverte(carte.cle);
    effacerRetour();
  };
  const aller = (sens: 1 | -1) => {
    if (!ouverte) return;
    // Une entrée ouverte que le filtre masque : on repart du début (ou de la fin) de la liste filtrée.
    const voisine = entreeVoisine(visibles, ouverte, sens) ?? (sens === 1 ? triees[0] : triees.at(-1));
    if (voisine) {
      setOuverte(voisine.cle);
      effacerRetour();
    }
  };
  return (
    <>
      <div data-agenda="" className={cn("flex w-full min-w-0 flex-col gap-3 overflow-x-hidden", className)}>
        {jours.map((jour) => {
          const duJour = [...triees.filter((e) => e.jour === jour), ...proposeesTriees.filter((e) => e.jour === jour)];
          const masque = duJour.length === 0 && liste.some((e) => e.jour === jour);
          const estAujourdhui = jour === aujourdhui;
          const passe = jourLisible(aujourdhui) && jour < aujourdhui;
          return (
            <section
              key={jour}
              data-jour={jour}
              aria-current={estAujourdhui ? "date" : undefined}
              aria-labelledby={`agenda-${jour}`}
              className={cn("min-w-0 scroll-mt-2 rounded-xl border bg-surface-1 p-2", estAujourdhui ? "border-orange bg-surface-2" : "border-trait")}
            >
              <h3 id={`agenda-${jour}`} className={cn("mb-2 break-words text-sm font-bold capitalize", estAujourdhui ? "text-orange-vif" : "text-texte-doux")}>
                {lienJour || suiteJour !== undefined ? (
                  <Link href={lienJour ? lienJour(jour) : adresseVueJour(jour, suiteJour)} aria-label={`Ouvrir la journée du ${libelleJour(jour)}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                    {libelleJour(jour)}
                    {estAujourdhui && <span className="font-semibold normal-case">&nbsp;· aujourd&apos;hui</span>}
                  </Link>
                ) : (
                  <>
                    {libelleJour(jour)}
                    {estAujourdhui && <span className="font-semibold normal-case"> · aujourd&apos;hui</span>}
                  </>
                )}
              </h3>
              {duJour.length === 0 ? (
                <p className="rounded-lg border border-dashed border-trait-fort p-3 text-center text-sm text-texte-doux">{masque ? PHRASE_FILTRE : passe ? PHRASE_JOUR_PASSE : PHRASE_JOUR_A_VENIR}</p>
              ) : (
                <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
                  {duJour.map((e) => (
                    <li key={e.cle} className="min-w-0">
                      <CarteEntreeCalendrier entree={e} avecTitre libellesEtat={LIBELLES_AGENDA} format={formats?.[e.cle]} pastilles={pastilles?.[e.cle]} onOuvrir={ouvrir} {...(estProposee(e) ? { href: adressePlanDuJour(e.jour, suiteJour ?? "") } : {})} className={CARTE} />
                      {/* Le compte visé (deux LinkedIn, deux Facebook), comme sur l'ancienne liste (lot R1b). */}
                      {(e as EntreeApercu).canalNom && <p data-compte="" className="mt-0.5 min-w-0 truncate px-1.5 text-xs text-texte-faible">· {(e as EntreeApercu).canalNom}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      {courante && (
        <ApercuPublication
          entree={courante}
          aujourdhui={aujourdhui}
          onPrecedente={() => aller(-1)}
          onSuivante={() => aller(1)}
          onFermer={() => setOuverte(null)}
          onChangerDate={(j) => void changerDate(courante.cle, j)}
          onChangerDateHeure={(j, h) => changerDateHeure(courante.cle, j, h)}
          message={retour && retour.cle === courante.cle ? retour.texte : null}
          tonMessage={retour?.ton ?? "info"}
        />
      )}
    </>
  );
}
