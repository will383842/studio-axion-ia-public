"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode, type KeyboardEvent, type PointerEvent as EvtPointeur } from "react";
import { BandeauAnnuler } from "@/components/ui/BandeauAnnuler";
import type { IdReseau } from "@/domaine/types";
import type { FamilleCompte } from "@/domaine/plan-editorial/types";
import { cn } from "@/lib/cn";
import { plageSemaine } from "@/lib/calendrier-plages";
import { ORDRE_RESEAUX, RESEAUX_CALENDRIER } from "./BarreFiltres";
import { Icone } from "@/components/ui/Icone";
import { FORMATS_AFFICHES, iconeFormat, type FormatAffiche } from "./formats-visuels";
import { CarteProposition } from "./CarteProposition";
import type { IdeeUsine } from "@/domaine/usine";
import type { PastillesCommentaire } from "@/domaine/calendrier/pastilles";
import type { FormatEditorial } from "@/domaine/calendrier/format-editorial";
import { compte } from "./rangees-calendrier";
import { nombreDePublications, phrasePublications } from "./compteurs-publications";
import type { TableLibelles } from "./PastilleStatutPlan";
import { libelleJour } from "./BarreVue";
import { decisionDepot, peutGlisser, raisonFixe, useGlisse } from "./useGlisse";
import { CarteEntreeCalendrier, MonogrammeReseau, PastilleCompte, estVerrouillee, raisonPasChezZernio, heureLisible, jourLisible, nomReseau, styleReseau, trierEntrees, type EntreeCarte } from "./CarteEntreeCalendrier";

export type DensiteSemaine = "compact" | "visuel";

/** CAL-09 : Compact montre plus de cartes par case, sans titre ; Visuel en montre moins, avec le titre. */
export const DENSITES_SEMAINE: Readonly<Record<DensiteSemaine, { libelle: string; max: number; avecTitre: boolean }>> = {
  compact: { libelle: "Compact", max: 3, avecTitre: false },
  visuel: { libelle: "Visuel", max: 2, avecTitre: true },
};

/**
 * Une rangée de la grille (plan de cadence) : un réseau peut en avoir plusieurs. `accepte` dit quelles publications y vivent.
 * `joursAttendus` : jours de la semaine attendus, 1 = lundi … 7 = dimanche. `cible` : publications visées dans la semaine ;
 * la cible d'un jour est la cible répartie sur les jours attendus (arrondie au-dessus), « 3/4 » s'affiche si elle dépasse 1.
 */
export interface RangeeGrille {
  id: string;
  reseau: IdReseau;
  libelle: string;
  accepte(e: EntreeCarte): boolean;
  cible?: number;
  programme?: number;
  /** Ce qui manque ; pour une rangée multi-format, la somme des manques de chaque format (voir `ciblesParFormat`). */
  manque?: number;
  /** Cible de chaque format d'une rangée qui en regroupe plusieurs (information : `cible` en est la somme). */
  ciblesParFormat?: Partial<Record<FormatEditorial, number>>;
  /** Ce qui manque format par format (rangée multi-format) : sert à dire QUEL format manque dans l'en-tête de rangée. */
  manqueParFormat?: Partial<Record<FormatEditorial, number>>;
  joursAttendus?: number[];
  /** Format affiché dans l'en-tête de la rangée (icône et libellé) ; absent : rien de plus que le libellé. */
  format?: FormatAffiche;
  /** D5 : rangée d'un sous-groupe de compte (LinkedIn, Facebook). Absent : rangée du réseau entier. */
  compteFamille?: FamilleCompte;
  compteCle?: string;
  compteNom?: string;
  compteInitiales?: string;
  /** Programmé / objectif de la semaine pour ce compte, affiché dans l'en-tête du sous-groupe. */
  compteResume?: { programme: number; objectif: number };
}

const NOMS_FORMAT_MANQUE: Partial<Record<FormatEditorial, [string, string]>> = {
  infographie: ["infographie", "infographies"],
  "infographie-animee": ["infographie animée", "infographies animées"],
};

/** « 1 infographie animée », « 2 infographies et 1 infographie animée » : dit quel format manque ; sans détail par format, le seul nombre. */
export function texteManqueRangee(r: Pick<RangeeGrille, "manque" | "manqueParFormat"> & Partial<Pick<RangeeGrille, "format">>): string {
  if (!r.manqueParFormat && r.format && (r.manque ?? 0) > 0) return texteManqueReseau([r]);
  const morceaux = Object.entries(r.manqueParFormat ?? {})
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([f, n]) => `${n} ${NOMS_FORMAT_MANQUE[f as FormatEditorial]?.[(n as number) > 1 ? 1 : 0] ?? f}`);
  return morceaux.length > 0 ? morceaux.join(" et ") : String(r.manque ?? 0);
}

const pluriel = (nom: string, n: number): string => (n > 1 ? nom.split(" ").map((m) => `${m}s`).join(" ") : nom);

/**
 * Ce qui manque sur tout un réseau, chaque format nommé (« 1 infographie », « 2 carrousels et 1 infographie »).
 * Une rangée qui porte son format (`format`) est nommée par lui, jamais par « publication » ; seule une rangée sans aucun format connu
 * garde « n publication(s) ».
 */
export function texteManqueReseau(rangees: readonly (Pick<RangeeGrille, "manque" | "manqueParFormat"> & Partial<Pick<RangeeGrille, "format">>)[]): string {
  const parNom = new Map<string, number>();
  const ajouter = (nom: string, n: number) => parNom.set(nom, (parNom.get(nom) ?? 0) + n);
  let sansDetail = 0;
  for (const r of rangees) {
    if (r.manqueParFormat) {
      for (const [f, n] of Object.entries(r.manqueParFormat)) if ((n ?? 0) > 0) ajouter(NOMS_FORMAT_MANQUE[f as FormatEditorial]?.[0] ?? f, n as number);
    } else if ((r.manque ?? 0) > 0) {
      if (r.format) ajouter(FORMATS_AFFICHES[r.format].libelle.toLowerCase(), r.manque ?? 0);
      else sansDetail += r.manque ?? 0;
    }
  }
  const nomme = [...parNom.entries()].map(([nom, n]) => `${n} ${pluriel(nom, n)}`).join(" et ");
  const reste = sansDetail > 0 ? `${sansDetail} ${sansDetail > 1 ? "publications" : "publication"}` : "";
  return [nomme, reste].filter(Boolean).join(" et ") || "0";
}

export interface ProprietesGrilleSemaine {
  /**
   * Rangées de cadence (facultatif). Absent : une ligne par réseau, rendu d'avant.
   * Une publication qu'aucune rangée de son réseau n'accepte n'est jamais cachée : elle est rangée sous « Autres publications ».
   * Le « + » d'un réseau n'apparaît que dans la première rangée de ce réseau.
   */
  rangees?: readonly RangeeGrille[];
  /** Pastilles « 1er commentaire » et « mot à commenter » par clé de carte (voir `pastillesCommentaire`) ; absente : aucune pastille. */
  pastilles?: ReadonlyMap<string, PastillesCommentaire>;
  /** Format affiché par clé de carte (voir `formatsDesEntrees`) ; absent : chaque carte le lit sur ses marques. */
  formats?: ReadonlyMap<string, FormatAffiche>;
  /**
   * Publications comptées par case, clé « idRangée|jour », sur TOUTE la semaine (sans filtres) : le « Manque » d'une case ne dépend
   * pas du filtre actif. Une rangée connue sans clé vaut 0. Absente, ou rangée de secours : on compte les entrées reçues.
   */
  compteParCase?: ReadonlyMap<string, number>;
  /** N'importe quel jour de Paris (AAAA-MM-JJ) de la semaine à montrer ; illisible : la semaine d'aujourd'hui. */
  semaineDu: string;
  /** Jour de Paris d'aujourd'hui (AAAA-MM-JJ), fourni par l'appelant. */
  aujourdhui: string;
  entrees: readonly EntreeCarte[];
  /** Réseaux allumés : un couloir par réseau (défaut : les quatre de la maquette). */
  reseaux?: readonly IdReseau[];
  /** Ouvrir une carte : par lien (rendu serveur) ou par geste (rendu client). */
  lienEntree?: (entree: EntreeCarte) => string | null | undefined;
  onOuvrirEntree?: (entree: EntreeCarte) => void;
  /** Ouvrir la journée par son en-tête. */
  lienJour?: (jour: string) => string;
  onOuvrirJour?: (jour: string) => void;
  /** « + » d'une case d'aujourd'hui ou à venir. Sans lien ni geste, aucun « + » n'est affiché. */
  lienAjout?: (jour: string, reseau: IdReseau, compteId?: string) => string;
  onAjouter?: (jour: string, reseau: IdReseau, compteId?: string) => void;
  /**
   * Densité (point d'extension de RC-37 et CAL-09) : nombre de cartes montrées par case, entier de 1 au moins.
   * Au-delà, la case garde les premières (par heure) et ajoute « + N autres », nommé, qui ouvre `lienPlus` ou
   * appelle `onVoirPlus`. Sans lien ni geste, ou si la valeur n'est pas un entier de 1 au moins, toutes les cartes restent
   * montrées : rien n'est caché sans moyen de le retrouver.
   */
  maxParCase?: number;
  /**
   * CAL-09 : densité Compact ou Visuel. Fixe le nombre de cartes par case (sauf `maxParCase`) et l'affichage du titre.
   * Au-delà, « + N autres » ouvre `lienPlus` ou appelle `onVoirPlus` ; sans l'un ni l'autre, il déplie la case sur place
   * et montre toutes ses publications. Absente : rendu d'avant, sans titre.
   */
  densite?: DensiteSemaine;
  lienPlus?: (reseau: IdReseau, jour: string) => string;
  onVoirPlus?: (reseau: IdReseau, jour: string) => void;
  /** Table de libellés d'état fournie de l'extérieur (CAL-10), transmise aux cartes. */
  libellesEtat?: TableLibelles;
  /** Vrai si une publication est attendue ce jour-là sur ce réseau : la case vide dit « Créneau vide ». */
  attendu?: (reseau: IdReseau, jour: string) => boolean;
  /** Clés des cartes à marquer « Trop proches » (voir AlerteProximite). */
  tropProches?: ReadonlySet<string>;
  /** CAL-08 : clé de carte → premier manque (une seule icône d'alerte par carte). */
  alertes?: ReadonlyMap<string, string>;
  /** CAL-08 : nombre de manques par jour (AAAA-MM-JJ) ; un jour sans manque n'affiche rien. */
  manquesParJour?: Readonly<Record<string, number>>;
  /** CAL-08 : filtre « À compléter » : seules les publications incomplètes. */
  aCompleter?: boolean;
  /** Vrai si un filtre autre que les réseaux est actif : change le message de semaine vide. */
  filtresActifs?: boolean;
  /** La page montre déjà son propre état vide : la grille ne répète pas « Rien de prévu… » (un seul message vide). */
  sansMessageVide?: boolean;
  /**
   * CAL-11b : rend les publications futures déplaçables (glisser, appui long, Alt + flèches). Appelée UNE fois par déplacement
   * avec le nouveau jour ; l'appelant enregistre (action de report) puis renvoie les entrées à jour. Absente : rendu d'avant.
   */
  onDeplacer?: (entree: EntreeCarte, jour: string) => void | Promise<boolean | void>;
  /** CAL-11b : appelée par « Annuler » (bandeau de 10 secondes) avec la carte et son ancien jour ; l'appelant remet la date. */
  onAnnulerDeplacement?: (entree: EntreeCarte, jourAvant: string) => void;
  /**
   * CAL-17 : propositions de l'équipe IA, montrées en cartes pointillées « Proposée » dans la case de leur réseau et de leur jour.
   * Jamais déplaçables ni programmables ici. Le lien « Voir dans « Écrire » » n'apparaît sur une carte qu'une fois son sujet retenu.
   */
  propositions?: readonly { entree: EntreeCarte; pourquoi?: string; ressembleA?: string; sujet?: IdeeUsine }[];
  className?: string;
}

export const LIBELLE_AUTRES_PUBLICATIONS = "Autres publications";

/** Rang d'un réseau dans l'ordre du calendrier ; un réseau inconnu passe après les autres. */
const rangReseau = (r: IdReseau): number => {
  const i = ORDRE_RESEAUX.indexOf(r);
  return i < 0 ? ORDRE_RESEAUX.length : i;
};

/** Rangées de secours : une par réseau dont des publications de la semaine ne sont acceptées par aucune rangée donnée. */
export function rangeesOrphelines(rangees: readonly RangeeGrille[], entrees: readonly EntreeCarte[], jours: readonly string[]): RangeeGrille[] {
  const orphelines = entrees.filter((e) => jours.includes(e.jour) && !rangees.some((r) => r.reseau === e.reseau && r.accepte(e)));
  return [...new Set(orphelines.map((e) => e.reseau))].map((reseau) => ({
    id: `autres-${reseau}`,
    reseau,
    libelle: LIBELLE_AUTRES_PUBLICATIONS,
    accepte: (e: EntreeCarte) => !rangees.some((r) => r.reseau === e.reseau && r.accepte(e)),
  }));
}

const AIDE_GLISSER = "Pour déplacer une publication : Alt et flèche gauche ou droite, ou glissez-la sur un autre jour. Un appui long suffit sur téléphone.";

// Le geste vit dans useGlisse.ts ; on ré-exporte pour que les imports existants continuent de marcher.
export { GesteDeplacement, MESSAGE_AUTRE_RESEAU, decisionDepot, jourVoisin, peutGlisser, raisonFixe, type CibleDepot, type DecisionDepot } from "./useGlisse";

const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" });
const VIDE = "mt-2 rounded-xl border border-dashed border-trait-fort bg-surface-1 p-5 text-center text-sm text-texte-doux";
const AJOUT = "mt-auto grid min-h-[44px] place-items-center rounded-[9px] border-[1.5px] border-dashed border-trait-fort p-1 text-center text-xs font-bold text-texte-faible hover:border-orange hover:text-orange-vif";

type Glisse = ReturnType<typeof useGlisse>;

/**
 * Semaine en couloirs : une ligne par réseau, une colonne par jour (lundi d'abord), sans lignes d'heures.
 * Aujourd'hui est marqué ; les jours passés sont hachurés et sans « + ».
 * Sans onDeplacer : rendu d'avant, sans état. Avec : le geste vit dans un sous-composant (les hooks restent hors du rendu simple). */
export function GrilleSemaine(p: ProprietesGrilleSemaine) {
  return p.onDeplacer ? <GrilleSemaineGlissable {...p} /> : corpsGrille(p, undefined);
}

function GrilleSemaineGlissable(p: ProprietesGrilleSemaine) {
  // Le geste décide avec les mêmes rangées que l'affichage, rangées de secours comprises.
  const repere = jourLisible(p.semaineDu) ? p.semaineDu : p.aujourdhui;
  const donnees = p.rangees && p.rangees.length > 0 ? p.rangees : undefined;
  const toutes = donnees ? [...donnees, ...rangeesOrphelines(donnees, p.entrees, jourLisible(repere) ? plageSemaine(repere).jours : [])] : undefined;
  const g = useGlisse(p.aujourdhui, p.onDeplacer, p.onAnnulerDeplacement, toutes);
  return corpsGrille(p, g);
}

function corpsGrille( { rangees: rangeesProp, semaineDu, aujourdhui, entrees, reseaux = RESEAUX_CALENDRIER, lienEntree, onOuvrirEntree, lienJour, onOuvrirJour, lienAjout, onAjouter, attendu, maxParCase, densite, lienPlus, onVoirPlus, libellesEtat, tropProches, alertes, manquesParJour, aCompleter, filtresActifs, sansMessageVide, propositions, pastilles, formats, compteParCase, className }: ProprietesGrilleSemaine, g: Glisse | undefined) {
  const rangeesDonnees = rangeesProp && rangeesProp.length > 0 ? rangeesProp : undefined;
  const glissable = Boolean(g);
  const saisie = g?.saisie;
  if (!rangeesDonnees && reseaux.length === 0) return <div className={cn(VIDE, className)}>Aucun réseau affiché. Rallumez un réseau ci-dessus.</div>;
  const repere = jourLisible(semaineDu) ? semaineDu : aujourdhui;
  if (!jourLisible(repere)) return <div className={cn(VIDE, className)}>Semaine illisible. Revenez à aujourd&apos;hui.</div>;
  const { jours } = plageSemaine(repere);
  // Une publication de la semaine qu'aucune rangée de son réseau n'accepte reçoit une rangée « Autres publications » : jamais cachée.
  // Tri stable par réseau (ordre du calendrier) : les rangées « Autres publications » viennent après celles de leur réseau.
  const rangees: readonly RangeeGrille[] | undefined = rangeesDonnees ? [...rangeesDonnees, ...rangeesOrphelines(rangeesDonnees, entrees, jours)].sort((a, b) => rangReseau(a.reseau) - rangReseau(b.reseau)) : undefined;
  const visibles = trierEntrees(entrees.filter((e) => (rangees ? rangees.some((r) => r.reseau === e.reseau && r.accepte(e)) : reseaux.includes(e.reseau)) && jours.includes(e.jour) && (!aCompleter || Boolean(alertes?.has(e.cle)))));
  // Le « + » d'un réseau (jour, réseau) ne se montre qu'une fois : dans la première rangée de ce réseau.
  // D5 : un « + » par sous-groupe de compte, qui passe le compte ; ailleurs, un seul par réseau.
  const cleDuPlus = (r: RangeeGrille) => `${r.reseau}|${r.compteCle ?? ""}`;
  const rangeeDuPlus = new Map<string, string>();
  for (const r of rangees ?? []) if (!rangeeDuPlus.has(cleDuPlus(r))) rangeeDuPlus.set(cleDuPlus(r), r.id);
  const passe = (jour: string) => jourLisible(aujourdhui) && jour < aujourdhui;
  const peutAjouter = Boolean(lienAjout || onAjouter);
  const reglage = densite ? DENSITES_SEMAINE[densite] : undefined;
  const maxExplicite = Number.isInteger(maxParCase) && (maxParCase as number) >= 1 ? (maxParCase as number) : null;
  const aUneSortie = Boolean(lienPlus || onVoirPlus);
  // Sans densité, comportement d'avant : on ne cache rien sans lien ni geste pour retrouver le reste.
  const limite = reglage ? (maxExplicite ?? reglage.max) : aUneSortie ? maxExplicite : null;
  const avecTitre = Boolean(reglage?.avecTitre);

  const lignes: readonly (RangeeGrille | IdReseau)[] = rangees ?? [...reseaux].sort((a, b) => rangReseau(a) - rangReseau(b));
  /** Publications comptées d'une case de rangée : le même `compte` partout, publications du diffuseur comprises. */
  const vraiesDeCase = (r: RangeeGrille, jour: string): number =>
    !compteParCase || r.id.startsWith("autres-") ? nombreDePublications(entrees.filter((e) => r.accepte(e)), { reseau: r.reseau, jour }) : (compteParCase.get(`${r.id}|${jour}`) ?? 0);
  // Résumé d'un groupe de réseau : TOUTES les publications comptées du réseau (« Publications » et « Autres » comprises), puis une puce
  // par rangée qui a une cible. Jamais de total qui mélange des formats différents (31 épingles + 0 infographie ne font pas « 31/29 »).
  const resumeDuReseau = (reseau: IdReseau) => {
    const duReseau = (rangees ?? []).filter((r) => r.reseau === reseau);
    const puces = duReseau.filter((r) => (r.cible ?? 0) > 0);
    return { total: duReseau.reduce((n, r) => n + jours.reduce((m, jour) => m + vraiesDeCase(r, jour), 0), 0), puces, manque: puces.reduce((n, r) => n + (r.manque ?? 0), 0), texteManque: texteManqueReseau(puces) };
  };
  const limiteAPrevoir = (() => {
    const d = new Date(`${jourLisible(aujourdhui) ? aujourdhui : repere}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 6);
    return d.toISOString().slice(0, 10);
  })();

  /** Rangée de cadence : l'état d'une case attendue (manque, à prévoir, compteur). Texte ET icône, jamais la couleur seule. */
  const reperesRangee = (r: RangeeGrille, jour: string, nb: number) => {
    const rang = jours.indexOf(jour) + 1;
    const attendue = Boolean(r.joursAttendus?.includes(rang));
    const nbAttendus = r.joursAttendus?.length ?? 0;
    const cibleJour = r.cible !== undefined && nbAttendus > 0 && attendue ? Math.ceil(r.cible / nbAttendus) : 0;
    const vide = nb === 0;
    return (
      <>
        {attendue && vide && jour <= limiteAPrevoir && (
          <span
            data-manque={`${r.id}|${jour}`}
            role="img"
            title={passe(jour) ? "Publication attendue, manquée" : "Publication attendue, non programmée"}
            aria-label={passe(jour) ? "Publication attendue, manquée" : "Publication attendue, non programmée"}
            className={cn(
              "flex h-8 items-center justify-center rounded-lg border border-dashed",
              passe(jour) ? "border-trait-fort bg-surface-2/40 text-texte-doux/60" : "border-[color:var(--alerte-zernio,var(--ambre))] bg-ambre-doux/40 text-ambre",
            )}
          >
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
          </span>
        )}
        {attendue && vide && jour > limiteAPrevoir && (
          <span data-a-prevoir={`${r.id}|${jour}`} className="rounded-lg border border-dashed border-trait-fort px-1.5 py-1 text-xs font-bold text-texte-doux">
            À prévoir
          </span>
        )}
        {cibleJour > 1 && (
          <span data-compteur-case={`${r.id}|${jour}`} className="self-end text-xs font-bold tabular-nums text-texte-doux">
            {nb}/{cibleJour}
            <span className="sr-only"> publications programmées sur {cibleJour} attendues</span>
          </span>
        )}
      </>
    );
  };

  const enTete = (jour: string) => {
    const estAujourdhui = jour === aujourdhui;
    const nbManques = manquesParJour?.[jour] ?? 0;
    const libelle = `Ouvrir la journée du ${libelleJour(jour)}`;
    const classes = cn("rounded-lg px-1.5 py-1 text-left text-sm font-bold capitalize", estAujourdhui ? "bg-orange text-sur-orange" : "text-texte-doux", (lienJour || onOuvrirJour) && !estAujourdhui && "hover:bg-surface-2");
    const commun = { "data-entete-jour": jour, "aria-current": estAujourdhui ? ("date" as const) : undefined, className: classes };
    const contenu = (
      <>
        {JOUR_COURT.format(new Date(`${jour}T12:00:00Z`))} <b className={cn("text-base", !estAujourdhui && "text-texte")}>{Number(jour.slice(8))}</b>
        {estAujourdhui && <span className="sr-only"> (aujourd&apos;hui)</span>}
        {nbManques > 0 && (
          <span data-compteur-jour={jour} title={`${nbManques} à compléter`} className="ml-1 rounded-full border border-trait-fort px-1 text-xs font-bold tabular-nums text-texte">
            {nbManques}
            <span className="sr-only"> à compléter</span>
          </span>
        )}
      </>
    );
    // Le rôle « columnheader » est sur un conteneur : sur le lien ou le bouton, il masquerait leur rôle à l'oral.
    const interieur = lienJour ? (
      <Link href={lienJour(jour)} aria-label={libelle} {...commun}>
        {contenu}
      </Link>
    ) : onOuvrirJour ? (
      <button type="button" aria-label={libelle} onClick={() => onOuvrirJour(jour)} {...commun}>
        {contenu}
      </button>
    ) : (
      <div {...commun}>{contenu}</div>
    );
    return (
      <div key={jour} role="columnheader">
        {interieur}
      </div>
    );
  };

  const ajout = (jour: string, reseau: IdReseau, creneauVide: boolean, compteId?: string) => {
    const libelle = `Ajouter sur ${nomReseau(reseau)}, ${libelleJour(jour)}`;
    const classes = cn(AJOUT, creneauVide && "min-h-14 border-dashed border-[color:var(--c)] text-texte-doux");
    const contenu = creneauVide ? (
      <span>
        Créneau vide
        <br />+ Ajouter
      </span>
    ) : (
      "+"
    );
    return lienAjout ? (
      <Link href={compteId ? lienAjout(jour, reseau, compteId) : lienAjout(jour, reseau)} aria-label={libelle} data-creneau-vide={creneauVide ? `${reseau}|${jour}` : undefined} className={classes}>
        {contenu}
      </Link>
    ) : (
      <button type="button" aria-label={libelle} data-creneau-vide={creneauVide ? `${reseau}|${jour}` : undefined} onClick={() => (compteId ? onAjouter?.(jour, reseau, compteId) : onAjouter?.(jour, reseau))} className={classes}>
        {contenu}
      </button>
    );
  };

  const carteSeule = (e: EntreeCarte) => (
    <CarteEntreeCalendrier key={e.cle} entree={e} avecNomReseau={false} format={formats?.get(e.cle)} avecTitre={avecTitre} libellesEtat={libellesEtat} verrouillee={estVerrouillee(e, aujourdhui)} pasChezZernio={raisonPasChezZernio(e, aujourdhui)} tropProche={tropProches?.has(e.cle)} alerte={alertes?.get(e.cle)} pastilles={pastilles?.get(e.cle)} href={lienEntree?.(e)} onOuvrir={onOuvrirEntree} />
  );

  const carteDe = (e: EntreeCarte) => (g ? (peutGlisser(e, aujourdhui) ? g.envelopper(e, jours, carteSeule(e)) : g.fixe(e, carteSeule(e))) : carteSeule(e));

  const voirPlus = (reseau: IdReseau, jour: string, cachees: readonly EntreeCarte[]) => {
    const reste = cachees.length;
    const libelle = `Voir ${reste === 1 ? "l'autre publication" : `les ${reste} autres publications`} sur ${nomReseau(reseau)}, ${libelleJour(jour)}`;
    const classes = "block w-full rounded-[9px] border border-dashed border-trait-fort bg-surface-1 px-1.5 py-1 text-center text-xs font-bold text-texte-doux hover:border-orange hover:text-orange-vif";
    const contenu = `+ ${reste} autre${reste > 1 ? "s" : ""}`;
    if (!aUneSortie) {
      // Sans lien ni geste : la case se déplie sur place et montre toutes ses publications (elles restent dans la page).
      return (
        <details data-plus={`${reseau}|${jour}`} className="flex flex-col gap-1">
          <summary aria-label={libelle} className={cn(classes, "flex min-h-[44px] cursor-pointer list-none items-center justify-center")}>
            {contenu}
          </summary>
          <div className="mt-1 flex flex-col gap-1">{cachees.map((e) => carteDe(e))}</div>
        </details>
      );
    }
    return lienPlus ? (
      <Link href={lienPlus(reseau, jour)} aria-label={libelle} data-plus={`${reseau}|${jour}`} className={classes}>
        {contenu}
      </Link>
    ) : (
      <button type="button" aria-label={libelle} data-plus={`${reseau}|${jour}`} onClick={() => onVoirPlus?.(reseau, jour)} className={classes}>
        {contenu}
      </button>
    );
  };

  const messageVide = filtresActifs
    ? "Aucune publication avec ces filtres."
    : passe(jours[6])
      ? "Semaine terminée : consultation seule."
      : "Rien de prévu cette semaine. Cliquez sur « + » dans un jour pour ajouter une publication.";

  return (
    <div className={className}>
      {glissable && (
        <>
          <p className="mb-1 text-xs text-texte-faible">{AIDE_GLISSER}</p>
          <div data-zone-annonce role="status" aria-live="polite" className={g?.annonce ? "mb-1 rounded-lg border border-dashed border-trait-fort bg-surface-1 px-3 py-2 text-sm text-texte" : "sr-only"}>
            {g?.annonce}
          </div>
        </>
      )}
      <div className="overflow-x-auto pb-1">
        <div role="table" aria-label="Semaine, un couloir par réseau" className="grid min-w-[928px] grid-cols-[minmax(132px,176px)_repeat(7,minmax(108px,1fr))] gap-[5px]">
          <div role="row" className="contents">
            <div role="columnheader">
              <span className="sr-only">Réseau</span>
            </div>
            {jours.map(enTete)}
          </div>
          {lignes.map((ligne, index) => {
            const r = typeof ligne === "string" ? undefined : ligne;
            const reseau = typeof ligne === "string" ? ligne : ligne.reseau;
            const precedent = index > 0 ? lignes[index - 1] : undefined;
            const premiereDuReseau = !precedent || (typeof precedent === "string" ? precedent : precedent.reseau) !== reseau;
            const resume = premiereDuReseau && rangees ? resumeDuReseau(reseau) : undefined;
            // D5 : en-tête de sous-groupe de compte, et teinte douce de toute la rangée (jeton du compte, jamais de bleu).
            const premiereDuCompte = r?.compteFamille !== undefined && (!precedent || typeof precedent === "string" || precedent.reseau !== reseau || precedent.compteCle !== r.compteCle);
            const aTeinte = r?.compteFamille === "marque" || r?.compteFamille === "personne";
            const teinteFond = aTeinte ? { backgroundImage: `linear-gradient(var(--compte-${r?.compteFamille}-doux), var(--compte-${r?.compteFamille}-doux))` } : undefined;
            const liseretCompte = aTeinte ? { borderLeftColor: `var(--compte-${r?.compteFamille})` } : undefined;
            const etiquette = r
              ? [nomReseau(reseau), r.libelle, r.cible !== undefined && `cible ${r.cible}`, r.programme !== undefined && `programmés ${r.programme}`, r.manque !== undefined && `manque ${texteManqueRangee(r)}`].filter(Boolean).join(", ")
              : undefined;
            return (
            <Fragment key={r ? r.id : reseau}>
            {premiereDuReseau && (
              <div role="row" data-groupe-reseau={reseau} style={styleReseau(reseau)} className="contents">
                <div role="rowheader" aria-colspan={8} className={cn("col-span-8 flex items-center gap-2 rounded-lg border-l-[6px] border-l-[color:var(--c)] bg-surface-2 px-2 py-1.5 text-sm font-extrabold text-texte", index > 0 && "mt-3")}>
                  <span className="sticky left-2 inline-flex items-center gap-2">
                    <MonogrammeReseau reseau={reseau} /> {nomReseau(reseau)}
                    {resume && (
                      <span data-bilan-reseau={reseau} title={`${phrasePublications(resume.total)} cette semaine${resume.manque > 0 ? ` ; manque ${resume.texteManque}` : ""}`} className="inline-flex flex-wrap items-center gap-1.5 text-xs font-bold">
                        <span data-total-reseau={reseau} className="inline-flex items-center rounded-full bg-surface-3 px-2 py-0.5 tabular-nums text-texte-doux">
                          {phrasePublications(resume.total)}
                        </span>
                        {resume.puces.map((r) => {
                          const manque = (r.manque ?? 0) > 0;
                          return (
                            <span key={r.id} data-puce-format={r.id} aria-label={`${r.libelle} : ${r.programme ?? 0} sur ${r.cible}${manque ? `, manque ${texteManqueRangee(r)}` : ", complet"}`} className={cn("inline-flex min-h-6 items-center gap-1 rounded-full px-2 py-0.5 tabular-nums", manque ? "bg-ambre-doux text-ambre" : "bg-surface-3 text-texte-doux")}>
                              {r.format && <Icone nom={iconeFormat(r.format, null)} size={12} aria-hidden="true" />}
                              <span>{r.libelle}</span>
                              <span>
                                {r.programme ?? 0}/{r.cible}
                              </span>
                              {manque ? <span>manque {texteManqueRangee(r)}</span> : <Icone nom="coche" size={12} aria-hidden="true" />}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </span>
                </div>
              </div>
            )}
            {premiereDuCompte && r && (
              <div role="row" data-sous-groupe-compte={r.compteFamille} className="contents">
                <div role="rowheader" aria-colspan={8} className={cn("col-span-8 mt-1 flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-bold text-texte", r.compteFamille === "a-choisir" ? "border border-dashed border-trait-fort" : "border-l-[3px]")} style={{ ...teinteFond, ...liseretCompte }}>
                  {aTeinte && <PastilleCompte famille={r.compteFamille as "marque" | "personne"} initiales={r.compteInitiales ?? ""} />}
                  <span>{r.compteNom}</span>
                  {r.compteResume && (
                    <span data-cadence-compte={r.compteCle} className="text-xs tabular-nums text-texte-doux">
                      {r.compteResume.programme}/{r.compteResume.objectif} cette semaine
                      {r.compteResume.programme < r.compteResume.objectif && <span style={{ color: "var(--brique)" }}> · il manque {r.compteResume.objectif - r.compteResume.programme}</span>}
                    </span>
                  )}
                </div>
              </div>
            )}
            <div role="row" {...(r ? { "data-rangee": r.id } : { "data-couloir": reseau })} style={styleReseau(reseau)} className="contents">
              <div role="rowheader" aria-label={etiquette} style={{ ...teinteFond, ...liseretCompte }} className="sticky left-0 z-[1] flex items-center gap-1.5 border-l-[3px] border-l-[color:var(--c)] bg-fond py-2 pl-2 pr-1 text-sm font-extrabold text-texte">
                {r ? (
                  <>
                    {r.format && <Icone nom={FORMATS_AFFICHES[r.format].icone} size={14} aria-hidden="true" className="shrink-0" />}
                    <span aria-hidden className="min-w-0 break-normal hyphens-none [overflow-wrap:normal]">
                      {r.libelle}
                      {(r.cible !== undefined || r.programme !== undefined || r.manque !== undefined) && (
                        <span className="block text-xs font-bold text-texte-doux">
                          {r.programme ?? 0}/{r.cible ?? "?"}
                          {r.manque ? ` · manque ${texteManqueRangee(r)}` : ""}
                        </span>
                      )}
                    </span>
                  </>
                ) : (
                  nomReseau(reseau)
                )}
              </div>
              {jours.map((jour) => {
                const cartes = visibles.filter((e) => e.reseau === reseau && e.jour === jour && (!r || r.accepte(e)));
                const estPasse = passe(jour);
                const estAujourdhui = jour === aujourdhui;
                const verdict = saisie ? decisionDepot({ ...saisie, jour: "" }, { reseau, jour, rangee: r?.id }, aujourdhui, rangees) : null;
                const permise = Boolean(verdict?.ok);
                const vraies = r ? vraiesDeCase(r, jour) : 0;
                // Créneau attendu et encore vide : aucune vraie publication ce jour-là sur ce réseau (une idée ne compte pas).
                const creneauVide = !r && !estPasse && cartes.length === 0 && Boolean(attendu?.(reseau, jour)) && !entrees.some((e) => e.reseau === reseau && e.jour === jour && e.etat !== "idee");
                return (
                  <div
                    key={jour}
                    role="cell"
                    style={teinteFond && !estAujourdhui && !estPasse && !saisie ? teinteFond : undefined}
                    data-case={`${reseau}|${jour}`}
                    data-rangee-case={r?.id}
                    data-aujourdhui={estAujourdhui ? "true" : undefined}
                    data-passe={estPasse ? "true" : undefined}
                    data-permise={saisie ? (permise ? "true" : "false") : undefined}
                    className={cn(
                      saisie && (permise ? "outline-dashed outline-2 -outline-offset-2 outline-orange" : "bg-surface-3"),
                      "relative flex min-h-[74px] min-w-0 flex-col gap-1 rounded-[11px] border p-1",
                      estAujourdhui ? "border-orange/40 bg-orange-doux" : "border-trait bg-surface-1",
                      estPasse && "bg-[repeating-linear-gradient(135deg,var(--surface-3),var(--surface-3)_6px,var(--fond)_6px,var(--fond)_12px)]",
                    )}
                  >
                    {r && reperesRangee(r, jour, vraies)}
                    {(limite !== null && cartes.length > limite ? cartes.slice(0, limite) : cartes).map(carteDe)}
                    {limite !== null && cartes.length > limite && voirPlus(reseau, jour, cartes.slice(limite))}
                    {propositions
                      ?.filter((p) => p.entree.reseau === reseau && p.entree.jour === jour && (!r || r.accepte(p.entree)))
                      .map((p) => <CarteProposition key={p.entree.cle} entree={p.entree} pourquoi={p.pourquoi} ressembleA={p.ressembleA} debut={semaineDu} {...(p.sujet ? { sujet: p.sujet } : {})} />)}
                    {!estPasse && peutAjouter && (!r || rangeeDuPlus.get(cleDuPlus(r)) === r.id) && ajout(jour, reseau, creneauVide, r?.compteCle && r.compteFamille !== "a-choisir" ? r.compteCle : undefined)}
                  </div>
                );
              })}
            </div>
            </Fragment>
            );
          })}
        </div>
      </div>
      {visibles.length === 0 && !sansMessageVide && <div data-message-vide-grille="" className={VIDE}>{messageVide}</div>}
      {g && g.dernier && (
        <BandeauAnnuler
          key={g.dernier.n}
          message={`Déplacée au ${libelleJour(g.dernier.vers)}.`}
          onAnnuler={g.annuler}
          onFin={g.fin}
        />
      )}
    </div>
  );
}
