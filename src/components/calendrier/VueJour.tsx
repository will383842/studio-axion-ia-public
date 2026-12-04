import type { HTMLAttributes } from "react";
import { peutGlisser } from "./GrilleSemaine";
import { CarteEntreeCalendrier, estVerrouillee, raisonPasChezZernio, heureLisible, trierEntrees, type EntreeCarte } from "./CarteEntreeCalendrier";
import { RESEAUX_CALENDRIER } from "./BarreFiltres";
import { LIBELLES_ENVOI } from "./apercu-reseau";
import type { IdReseau } from "@/domaine/types";
import { cn } from "@/lib/cn";

/** Heures proposées d'office comme créneaux (heure de Paris) : de 8 h à 19 h. */
export const PREMIERE_HEURE = 8;
export const DERNIERE_HEURE = 19;
const LONGUEUR_DEBUT = 110;

/** Début d'un texte : une ligne, coupée au dernier mot entier avant la limite, « … » si elle est coupée. */
export function debutDeTexte(texte: string | null | undefined, limite = LONGUEUR_DEBUT): string {
  const propre = (texte ?? "").replace(/\s+/g, " ").trim();
  if (propre.length <= limite) return propre;
  const coupe = propre.slice(0, limite);
  const espace = coupe.lastIndexOf(" ");
  return `${(espace > limite / 2 ? coupe.slice(0, espace) : coupe).trimEnd()}…`;
}

/** Les heures à montrer : la plage habituelle, élargie aux publications hors plage ; seulement les heures occupées si `libres` est faux. */
export function heuresDuJour(entrees: readonly EntreeCarte[], libres: boolean): number[] {
  const occupees = entrees.map((e) => heureLisible(e.heure)).filter((h): h is string => h !== null).map((h) => Number(h.slice(0, 2)));
  if (!libres) return [...new Set(occupees)].sort((a, b) => a - b);
  const debut = Math.min(PREMIERE_HEURE, ...occupees);
  const fin = Math.max(DERNIERE_HEURE, ...occupees);
  return Array.from({ length: fin - debut + 1 }, (_, i) => debut + i);
}

export const AIDE_GLISSER_HEURE = "Pour changer l'heure : Alt et flèche haut ou bas, ou glissez la carte sur une autre heure.";

/** Heure de dépôt : l'heure visée, avec les minutes d'origine de la carte (« 09:35 » déposée sur 14 h → « 14:35 »). */
export function heureDeDepot(heureOrigine: string | null | undefined, heureVisee: number): string {
  const minutes = (heureLisible(heureOrigine) ?? "00:00").slice(3, 5);
  return `${deuxChiffres(heureVisee)}:${minutes}`;
}

export type DecisionDepotHeure = { ok: true; heure: string } | { ok: false };

/** Une carte se dépose sur une autre heure si elle bouge (même règle que la Semaine) et si l'heure change. Le jour passé / trop proche est refusé par le serveur. */
export function decisionDepotHeure(entree: EntreeCarte, heureVisee: number, aujourdhui: string): DecisionDepotHeure {
  if (!peutGlisser(entree, aujourdhui)) return { ok: false };
  const nouvelle = heureDeDepot(entree.heure, heureVisee);
  return nouvelle === heureLisible(entree.heure) ? { ok: false } : { ok: true, heure: nouvelle };
}

/** Heure voisine (sens -1 ou 1) parmi les heures montrées ; null s'il n'y en a pas. */
export function heureVoisine(heures: readonly number[], heure: number, sens: -1 | 1): number | null {
  const i = heures.indexOf(heure);
  return i < 0 ? null : (heures[i + sens] ?? null);
}

/** Le geste côté client (voir `useGlisseHeure`, FicheRapatriees.tsx) : la vue ne garde aucun état, elle pose ce qu'on lui donne. */
export interface GlisseHeure {
  saisie: string | null;
  annonce: string;
  /** Poignées d'une carte qui bouge. */
  carte(entree: EntreeCarte, heures: readonly number[]): HTMLAttributes<HTMLLIElement>;
  /** Poignées d'une carte fixe (dit pourquoi elle ne bouge pas). */
  fixe(entree: EntreeCarte): HTMLAttributes<HTMLLIElement>;
}

export interface ProprietesVueJour {
  /** Jour de Paris affiché, AAAA-MM-JJ. */
  jour: string;
  /** Jour de Paris d'aujourd'hui, AAAA-MM-JJ. */
  aujourdhui: string;
  /** Les publications ; seules celles du jour et des réseaux allumés sont montrées. */
  entrees: readonly EntreeCarte[];
  /** Réseaux allumés (défaut : les quatre). */
  reseaux?: readonly IdReseau[];
  /** Rendu serveur : l'adresse de la fiche d'une carte. */
  lienEntree?: (entree: EntreeCarte) => string | null | undefined;
  /** Rendu client : ouvre la fiche d'une publication (toutes les cartes, quel que soit leur format). */
  onOuvrir?: (entree: EntreeCarte) => void;
  /**
   * Rendu client : active le glisser d'une carte vers une autre heure (souris, ou Alt + flèche haut / bas). Appelée UNE fois par dépôt
   * avec la nouvelle heure « HH:MM » ; l'appelant enregistre (même action que « Enregistrer la date »). Absente : rendu d'avant.
   */
  onDeplacerHeure?: (entree: EntreeCarte, heure: number) => void | Promise<boolean | void>;
  /** Poignées du geste (état tenu par l'appelant client). Sans elles, `onDeplacerHeure` ne pose que les zones de dépôt. */
  glisse?: GlisseHeure;
  className?: string;
}

const deuxChiffres = (h: number) => String(h).padStart(2, "0");

/**
 * Vue du jour : une ligne par heure de Paris, les cartes de tous les réseaux, le début de chaque texte et les
 * créneaux libres. Un jour passé ne propose pas de créneau libre. Aucune action d'envoi ici.
 */
export function VueJour({ jour, aujourdhui, entrees, reseaux = RESEAUX_CALENDRIER, lienEntree, onOuvrir, onDeplacerHeure, glisse, className }: ProprietesVueJour) {
  if (reseaux.length === 0) return <div className="rounded-xl border border-dashed border-trait-fort bg-surface-1 p-5 text-center text-texte-doux">Aucun réseau affiché. Rallumez un réseau ci-dessus.</div>;
  const passe = jour < aujourdhui;
  const duJour = trierEntrees(entrees.filter((e) => e.jour === jour && reseaux.includes(e.reseau)));
  const sansHeure = duJour.filter((e) => heureLisible(e.heure) === null);
  const heures = heuresDuJour(duJour, !passe);
  const contenu = (e: EntreeCarte) => <CarteEntreeCalendrier entree={e} libellesEtat={LIBELLES_ENVOI} avecTitre verrouillee={estVerrouillee(e, aujourdhui)} pasChezZernio={raisonPasChezZernio(e, aujourdhui)} href={lienEntree?.(e)} onOuvrir={onOuvrir} />;
  const carte = (e: EntreeCarte) => {
    if (!onDeplacerHeure) return <li key={e.cle}>{contenu(e)}</li>;
    if (!peutGlisser(e, aujourdhui)) {
      return (
        <li key={e.cle} data-fixe={e.cle} className="cursor-not-allowed" {...glisse?.fixe(e)}>
          {contenu(e)}
        </li>
      );
    }
    const enMain = glisse?.saisie === e.cle;
    return (
      <li key={e.cle} data-glissable={e.cle} style={{ touchAction: enMain ? "none" : "pan-y" }} className={cn("cursor-grab select-none", enMain && "outline outline-2 outline-orange")} {...glisse?.carte(e, heures)}>
        {contenu(e)}
      </li>
    );
  };
  const vide = duJour.length === 0;
  return (
    <div className={className}>
      {vide && <p className="mb-3 rounded-xl border border-dashed border-trait-fort bg-surface-1 p-4 text-center text-texte-doux">{passe ? "Journée passée, rien n'avait été publié." : "Rien de prévu ce jour."}</p>}
      {onDeplacerHeure && (
        <>
          <p className="mb-1 text-xs text-texte-faible">{AIDE_GLISSER_HEURE}</p>
          <div data-zone-annonce role="status" aria-live="polite" className={glisse?.annonce ? "mb-1 max-w-[640px] rounded-lg border border-dashed border-trait-fort bg-surface-1 px-3 py-2 text-sm text-texte" : "sr-only"}>
            {glisse?.annonce}
          </div>
        </>
      )}
      {(!vide || !passe) && (
        <ol aria-label="Heure par heure, heure de Paris" className="grid max-w-[640px] grid-cols-[60px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5">
          {heures.map((h) => {
            const cartes = duJour.filter((e) => Number((heureLisible(e.heure) ?? "99").slice(0, 2)) === h);
            return (
              <li key={h} data-heure={deuxChiffres(h)} {...(onDeplacerHeure ? { "data-case-heure": deuxChiffres(h) } : {})} className="col-span-2 grid grid-cols-subgrid items-start">
                <span className="pt-2 font-extrabold text-texte-doux">{deuxChiffres(h)}:00</span>
                {cartes.length ? (
                  <ul className="space-y-1.5">{cartes.map(carte)}</ul>
                ) : (
                  <span data-libre="true" className={cn("rounded-lg border border-dashed border-trait px-2 py-1.5 text-sm text-texte-faible")}>
                    Libre
                  </span>
                )}
              </li>
            );
          })}
          {sansHeure.length > 0 && (
            <li data-heure="sans" className="col-span-2 grid grid-cols-subgrid items-start">
              <span className="pt-2 font-extrabold text-texte-doux">Sans heure</span>
              <ul className="space-y-1.5">{sansHeure.map(carte)}</ul>
            </li>
          )}
        </ol>
      )}
    </div>
  );
}
