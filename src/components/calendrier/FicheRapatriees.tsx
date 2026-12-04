"use client";

/**
 * Publications reprises du diffuseur, vues jour et mois : la carte est un bouton qui ouvre la même fiche que dans la semaine,
 * en LECTURE SEULE (aucune date modifiable, aucun envoi). Les autres cartes de la vue ne changent pas.
 */
import { useState, type ReactNode } from "react";
import { ApercuPublication } from "./ApercuPublication";
import { CarteEntreeCalendrier, estVerrouillee, trierEntrees, type EntreeCarte } from "./CarteEntreeCalendrier";
import { LIBELLES_ENVOI, entreeVoisine, type EntreeApercu } from "./apercu-reseau";
import { VueJour } from "./VueJour";
import { useChangerDate } from "./useChangerDate";
import type { IdReseau } from "@/domaine/types";

function useFiche(entrees: readonly EntreeApercu[], ouverteAuDepart?: string | null) {
  const [ouverte, setOuverte] = useState<string | null>(ouverteAuDepart ?? null);
  const courante = ouverte ? entrees.find((e) => e.cle === ouverte) : undefined;
  const ouvrir = (carte: EntreeCarte) => {
    if (entrees.some((e) => e.cle === carte.cle)) setOuverte(carte.cle);
  };
  const aller = (sens: 1 | -1) => {
    if (!ouverte) return;
    const voisine = entreeVoisine(entrees, ouverte, sens);
    if (voisine) setOuverte(voisine.cle);
  };
  const fiche = (aujourdhui: string, dates?: Pick<ReturnType<typeof useChangerDate>, "changerDate" | "changerDateHeure" | "retour" | "effacerRetour">): ReactNode =>
    courante ? (
      <ApercuPublication
        entree={courante}
        aujourdhui={aujourdhui}
        onPrecedente={() => aller(-1)}
        onSuivante={() => aller(1)}
        onFermer={() => {
          dates?.effacerRetour();
          setOuverte(null);
        }}
        onChangerDate={dates ? (j) => void dates.changerDate(courante.cle, j) : () => undefined}
        {...(dates ? { message: dates.retour && dates.retour.cle === courante.cle ? dates.retour.texte : null, tonMessage: dates.retour?.ton } : {})}
        {...(dates ? { onChangerDateHeure: (j: string, h: string) => dates.changerDateHeure(courante.cle, j, h) } : {})}
      />
    ) : null;
  return { ouvrir, fiche };
}

/**
 * Vue du jour : TOUTES les cartes s'ouvrent dans le même tiroir que la semaine (le lien « Ouvrir la vidéo » y figure quand
 * il y a une vidéo). `ouverteAuDepart` : clé de la carte à ouvrir dès l'arrivée (venue de « À faire »). Le changement de
 * date est partagé avec la semaine (useChangerDate). `liens` (adresses de vidéo) reste accepté mais n'est plus lu : la carte ouvre
 * le tiroir, qui porte lui-même « Ouvrir la vidéo ».
 */
export function VueJourAvecFiche({ jour, aujourdhui, entrees, reseaux, ouverteAuDepart }: { jour: string; aujourdhui: string; entrees: readonly EntreeApercu[]; reseaux?: readonly IdReseau[]; liens?: Readonly<Record<string, string | null | undefined>>; ouverteAuDepart?: string | null }) {
  const { liste, changerDate, changerDateHeure, retour, effacerRetour } = useChangerDate({ entrees, aujourdhui, semaineDu: jour });
  const { ouvrir, fiche } = useFiche(liste, ouverteAuDepart);
  return (
    <>
      <VueJour jour={jour} aujourdhui={aujourdhui} entrees={liste} reseaux={reseaux} onOuvrir={ouvrir} />
      {fiche(aujourdhui, { changerDate, changerDateHeure, retour, effacerRetour })}
    </>
  );
}

/** Vue du mois : les cases ne montrent que des repères ; les publications reprises sont listées dessous, chacune ouvre sa fiche. */
export function RapatrieesDuMois({ aujourdhui, entrees }: { aujourdhui: string; entrees: readonly EntreeApercu[] }) {
  const triees = trierEntrees(entrees);
  const { ouvrir, fiche } = useFiche(triees);
  if (triees.length === 0) return null;
  return (
    <section aria-label="Publications reprises du diffuseur ce mois-ci" data-rapatriees-mois className="mt-4">
      <h2 className="mb-2 text-sm font-bold text-texte">Reprises du diffuseur ce mois-ci</h2>
      <ul className="grid items-start gap-1.5 md:grid-cols-2 xl:grid-cols-3 [&>li]:min-w-0">
        {triees.map((e) => (
          <li key={e.cle}>
            <span className="mb-0.5 block text-xs font-bold tabular-nums text-texte-doux">{e.jour.split("-").reverse().join("/")}</span>
            <CarteEntreeCalendrier entree={e} libellesEtat={LIBELLES_ENVOI} avecTitre verrouillee={estVerrouillee(e, aujourdhui)} onOuvrir={ouvrir} className="min-h-11" />
          </li>
        ))}
      </ul>
      {fiche(aujourdhui)}
    </section>
  );
}
