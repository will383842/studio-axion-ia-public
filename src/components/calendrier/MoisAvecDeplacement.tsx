"use client";

/**
 * D8 · le mois avec ses publications déplaçables. Sous le repère de chaque jour, une puce (picto, heure, pastille de compte) par
 * publication REPLANIFIABLE ; on la glisse sur un autre jour du mois (l'heure reste la même). Le geste est celui de la semaine
 * (`useGlisse`) et le dépôt passe par `useChangerDate` : aucun nouveau chemin vers le serveur ni vers Zernio. Clic sur une puce : sa fiche.
 */
import Link from "next/link";
import { BandeauAnnuler } from "@/components/ui/BandeauAnnuler";
import type { IdReseau } from "@/domaine/types";
import { adresseVueJour, adresseVueJourOuverte } from "@/lib/calendrier-plages";
import { GrilleMois } from "./GrilleMois";
import { PastilleCompte, heureLisible, nomReseau, styleReseau, type EntreeCarte } from "./CarteEntreeCalendrier";
import { PictoReseau } from "./PictoReseau";
import { libelleJour } from "./BarreVue";
import { adressePlanDuJour } from "./entrees-proposees";
import { useChangerDate, type ActionsChangerDate } from "./useChangerDate";
import { peutGlisser, useGlisse } from "./useGlisse";
import type { EntreeApercu } from "./apercu-reseau";

export interface ProprietesMoisAvecDeplacement {
  mois: string;
  aujourdhui: string;
  /** Les entrées comptées par les repères du jour (mêmes que la grille d'avant). */
  entrees: readonly EntreeCarte[];
  /** Les entrées du mois construites par `entreesDuMois` ; seules les replanifiables ont une puce. */
  puces: readonly EntreeApercu[];
  reseaux?: readonly IdReseau[];
  /** Suite d'adresse (réseaux, filtres) gardée dans les liens : une CHAÎNE, car la page serveur ne peut pas passer de fonction à un composant client. */
  suite?: string;
  /** Créneaux « Proposée » (déjà filtrés) : une puce en pointillé sous le jour, jamais comptée, qui ouvre « Plan du jour ». */
  proposees?: readonly EntreeCarte[];
  /** Doublures d'actions (tests). */
  actions?: ActionsChangerDate;
}

export function MoisAvecDeplacement({ mois, aujourdhui, entrees, puces, reseaux, suite = "", proposees = [], actions }: ProprietesMoisAvecDeplacement) {
  const { liste, deplacements, retourDepot, deposer, annulerDepot } = useChangerDate({ entrees: puces, aujourdhui, semaineDu: `${mois}-01`, grille: "mois", actions });
  const g = useGlisse(aujourdhui, (e, jour) => deposer(e as EntreeApercu, jour), (e, avant) => annulerDepot(e as EntreeApercu, avant));
  const glissables = liste.filter((e) => e.replanifiable === true);
  // Les repères du jour suivent un dépôt : la publication déplacée y change de jour tout de suite.
  const comptees = entrees.map((e) => (deplacements[e.cle] ? { ...e, jour: deplacements[e.cle].jour } : e));
  const puce = (e: EntreeApercu) => {
    const contenu = (
      <Link href={adresseVueJourOuverte(e.jour, e.cle, suite)} data-puce-publication={e.cle} aria-label={`${nomReseau(e.reseau)}, ${heureLisible(e.heure) ?? ""}, ${libelleJour(e.jour)}`} style={styleReseau(e.reseau)} className="mt-1 flex min-h-[30px] items-center gap-1 rounded-md border border-[color:var(--c)] bg-surface-1 px-1 text-xs font-bold text-texte">
        <PictoReseau reseau={e.reseau} />
        <span className="tabular-nums">{heureLisible(e.heure) ?? ""}</span>
        {(e.compteFamille === "marque" || e.compteFamille === "personne") && <PastilleCompte famille={e.compteFamille} initiales={e.compteInitiales ?? ""} />}
      </Link>
    );
    return peutGlisser(e, aujourdhui) ? g.envelopper(e, [], contenu) : g.fixe(e, contenu);
  };
  const pucePropose = (e: EntreeCarte) => (
    <Link key={e.cle} href={adressePlanDuJour(e.jour, suite)} data-proposee={e.cle} aria-label={[nomReseau(e.reseau), heureLisible(e.heure), "proposée", libelleJour(e.jour)].filter(Boolean).join(", ")} style={styleReseau(e.reseau)} className="mt-1 flex min-h-[30px] items-center gap-1 rounded-md border border-dashed border-[color:var(--c)] bg-surface-1 px-1 text-xs font-bold text-texte">
      <PictoReseau reseau={e.reseau} />
      <span className="tabular-nums">{heureLisible(e.heure) ?? ""}</span>
      <span className="text-texte-doux">Proposée</span>
    </Link>
  );
  return (
    <div>
      <GrilleMois
        mois={mois}
        aujourdhui={aujourdhui}
        entrees={comptees}
        {...(reseaux ? { reseaux } : {})}
        lienJour={(j) => adresseVueJour(j, suite)}
        // Zone de dépôt : le jour entier ; le réseau est celui de la carte tenue (« * » au repos), donc un autre réseau reste refusé comme en semaine.
        attributsJour={(jour) => ({ "data-case": `${g.saisie?.reseau ?? "*"}|${jour}` })}
        souslesJours={(jour) => (
          <>
            {glissables.filter((e) => e.jour === jour).map(puce)}
            {proposees.filter((e) => e.jour === jour).map(pucePropose)}
          </>
        )}
      />
      <p className="mt-1 text-xs text-texte-faible">Glissez une publication sur un autre jour : l&apos;heure reste la même.</p>
      <p role="status" data-zone-annonce="" className="mt-1 text-sm font-bold text-texte empty:hidden">
        {g.annonce}
      </p>
      {retourDepot && (
        <p role={retourDepot.ton === "alerte" ? "alert" : "status"} data-retour-depot className="mt-2 rounded-[10px] bg-surface-1 p-2 text-sm font-bold text-texte">
          <span className="text-texte-doux">{retourDepot.titre} : </span>
          {retourDepot.texte}
        </p>
      )}
      {g.dernier && <BandeauAnnuler key={g.dernier.n} message={`Déplacée au ${libelleJour(g.dernier.vers)}.`} onAnnuler={g.annuler} onFin={g.fin} />}
    </div>
  );
}
