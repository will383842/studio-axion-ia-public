"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode, type KeyboardEvent, type PointerEvent as EvtPointeur } from "react";
import { BandeauAnnuler } from "@/components/ui/BandeauAnnuler";
import type { IdReseau } from "@/domaine/types";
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
import { CarteEntreeCalendrier, MonogrammeReseau, estVerrouillee, raisonPasChezZernio, heureLisible, jourLisible, nomReseau, styleReseau, trierEntrees, type EntreeCarte } from "./CarteEntreeCalendrier";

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
  lienAjout?: (jour: string, reseau: IdReseau) => string;
  onAjouter?: (jour: string, reseau: IdReseau) => void;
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

export const MESSAGE_AUTRE_RESEAU = "Pour un autre réseau, ouvrez la publication et choisissez Dupliquer.";
const MESSAGE_PASSE = "Ce jour est passé : choisissez un jour à venir.";
const AIDE_GLISSER = "Pour déplacer une publication : Alt et flèche gauche ou droite, ou glissez-la sur un autre jour. Un appui long suffit sur téléphone.";
const DELAI_APPUI_LONG_MS = 400;
const SEUIL_SOURIS_PX = 6;

export interface CibleDepot {
  reseau: IdReseau;
  jour: string;
  /** Rangée visée (si la grille en a). */
  rangee?: string;
}

export type DecisionDepot = { ok: true; jour: string } | { ok: false; message?: string };

const rangeeDe = (e: EntreeCarte, rangees?: readonly RangeeGrille[]) => rangees?.find((r) => r.reseau === e.reseau && r.accepte(e));

/** Une carte se glisse si elle porte le drapeau `replanifiable` (publication) ou une clé de créneau (« creneau: ») ; jamais si elle est reprise du diffuseur, publiée ou d'un jour passé. */
export function peutGlisser(entree: Pick<EntreeCarte, "etat" | "jour"> & Partial<Pick<EntreeCarte, "cle" | "replanifiable">> & { chezDiffuseur?: boolean }, aujourdhui: string): boolean {
  // RAP-3 : une publication reprise du diffuseur se déplace chez lui, jamais d'ici.
  // Lot 7 : une publication ne se glisse que si elle est replanifiable ; une carte de créneau (« creneau: ») se glisse toujours.
  const deplacable = entree.replanifiable === true || Boolean(entree.cle?.startsWith("creneau:"));
  return deplacable && !entree.chezDiffuseur && !estVerrouillee(entree, aujourdhui);
}

/** La raison réelle pour laquelle une carte ne bouge pas : celle posée sur l'entrée, sinon déduite de son état. */
export function raisonFixe(e: Pick<EntreeCarte, "etat" | "jour"> & Partial<Pick<EntreeCarte, "raisonFixe">> & { chezDiffuseur?: boolean }, aujourdhui: string): string {
  if (e.raisonFixe) return e.raisonFixe;
  if (e.etat === "publie") return "Déjà publiée : elle ne peut plus changer de date.";
  if (jourLisible(e.jour) && jourLisible(aujourdhui) && e.jour < aujourdhui) return "Jour passé : elle ne change plus de date.";
  if (e.chezDiffuseur) return "Reprise de Zernio : déplacez-la chez Zernio.";
  return "Pas déplaçable d'ici (envoi en cours, à vérifier ou essai) : ouvrez la fiche.";
}

/** Même réseau, jour non passé, jour différent. Un autre réseau est refusé avec le message « Dupliquer ». */
export function decisionDepot(entree: EntreeCarte, cible: CibleDepot, aujourdhui: string, rangees?: readonly RangeeGrille[]): DecisionDepot {
  if (!peutGlisser(entree, aujourdhui)) return { ok: false };
  if (cible.reseau !== entree.reseau) return { ok: false, message: MESSAGE_AUTRE_RESEAU };
  // Une autre rangée du même réseau est un autre plan : même message « Dupliquer ».
  if (rangees && cible.rangee !== undefined) {
    const propre = rangeeDe(entree, rangees);
    if (propre && propre.id !== cible.rangee) return { ok: false, message: MESSAGE_AUTRE_RESEAU };
  }
  if (!jourLisible(cible.jour) || (jourLisible(aujourdhui) && cible.jour < aujourdhui)) return { ok: false, message: MESSAGE_PASSE };
  if (cible.jour === entree.jour) return { ok: false };
  return { ok: true, jour: cible.jour };
}

/** Jour voisin (sens -1 ou 1) dans la semaine montrée, jamais passé ; null si la carte ne peut pas bouger ou s'il n'y en a pas. */
export function jourVoisin(entree: EntreeCarte, sens: -1 | 1, jours: readonly string[], aujourdhui: string, rangees?: readonly RangeeGrille[]): string | null {
  if (!peutGlisser(entree, aujourdhui)) return null;
  const i = jours.indexOf(entree.jour);
  const voisin = i < 0 ? undefined : jours[i + sens];
  return voisin !== undefined && decisionDepot(entree, { reseau: entree.reseau, jour: voisin, rangee: rangeeDe(entree, rangees)?.id }, aujourdhui, rangees).ok ? voisin : null;
}

/**
 * Un geste de déplacement (souris, doigt ou clavier). Il ne fait que PROPOSER un jour à l'appelant (`onDeplacer`) ;
 * l'enregistrement passe par l'action de report (L4-06). Un geste ne compte qu'une fois : après un lâcher ou une annulation, plus rien.
 */
export class GesteDeplacement {
  private entree: EntreeCarte | null = null;
  constructor(
    private readonly aujourdhui: string,
    private readonly onDeplacer: (entree: EntreeCarte, jour: string) => void,
    private readonly rangees?: readonly RangeeGrille[],
  ) {}
  saisir(entree: EntreeCarte) {
    this.entree = entree;
  }
  get actif() {
    return this.entree !== null;
  }
  annuler() {
    this.entree = null;
  }
  lacher(cible: CibleDepot | null): DecisionDepot {
    const entree = this.entree;
    this.entree = null;
    if (!entree || !cible) return { ok: false };
    const d = decisionDepot(entree, cible, this.aujourdhui, this.rangees);
    if (d.ok) this.onDeplacer(entree, d.jour);
    return d;
  }
}

const cibleSous = (x: number, y: number): CibleDepot | null => {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-case]");
  const c = el?.dataset.case;
  const [reseau, jour] = c ? c.split("|") : [];
  return reseau && jour ? { reseau: reseau as IdReseau, jour, ...(el?.dataset.rangeeCase ? { rangee: el.dataset.rangeeCase } : {}) } : null;
};

const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" });
const VIDE = "mt-2 rounded-xl border border-dashed border-trait-fort bg-surface-1 p-5 text-center text-sm text-texte-doux";
const AJOUT = "mt-auto grid min-h-[44px] place-items-center rounded-[9px] border-[1.5px] border-dashed border-trait-fort p-1 text-center text-xs font-bold text-texte-faible hover:border-orange hover:text-orange-vif";

/**
 * Semaine en couloirs : une ligne par réseau, une colonne par jour (lundi d'abord), sans lignes d'heures.
 * Aujourd'hui est marqué ; les jours passés sont hachurés et sans « + ».
 */
function useGlisse(aujourdhui: string, onDeplacer: ProprietesGrilleSemaine["onDeplacer"], onAnnulerDeplacement: ProprietesGrilleSemaine["onAnnulerDeplacement"], rangees?: readonly RangeeGrille[]) {
  const [saisie, setSaisie] = useState<EntreeCarte | null>(null);
  const [annonce, setAnnonce] = useState("");
  const [dernier, setDernier] = useState<{ entree: EntreeCarte; avant: string; vers: string; n: number } | null>(null);
  const geste = useRef<GesteDeplacement | null>(null);
  const attente = useRef<{ id: number; entree: EntreeCarte; x: number; y: number; minuteur?: ReturnType<typeof setTimeout> } | null>(null);
  const aGlisse = useRef(false);
  const compteur = useRef(0);
  const aujourdhuiRef = useRef(aujourdhui);
  const deplacerRef = useRef(onDeplacer);
  const rangeesRef = useRef(rangees);
  useEffect(() => {
    aujourdhuiRef.current = aujourdhui;
    deplacerRef.current = onDeplacer;
    rangeesRef.current = rangees;
  });
  const saisieRef = useRef<EntreeCarte | null>(null);
  const suite = useRef<void | Promise<boolean | void>>(undefined);

  const terminer = (cible: CibleDepot | null) => {
    const g = geste.current;
    geste.current = null;
    setSaisie(null);
    if (!g) return;
    const entree = saisieRef.current;
    suite.current = undefined;
    const d = g.lacher(cible);
    if (d.ok && entree) {
      compteur.current += 1;
      const n = compteur.current;
      setDernier({ entree, avant: entree.jour, vers: d.jour, n });
      // Le serveur a refusé (réponse `false`) : le bandeau « Déplacée … / Annuler » ne doit plus rester.
      void Promise.resolve(suite.current as void | Promise<boolean | void>).then((ok: boolean | void) => {
        if (ok !== false) return;
        setDernier((x) => (x && x.n === n ? null : x));
        setAnnonce("Déplacement refusé : la publication est restée à sa place.");
      }, () => undefined);
      setAnnonce(`Déplacée au ${libelleJour(d.jour)}, ${heureLisible(entree.heure) ?? ""}.`.replace(", .", "."));
    } else if (!d.ok && d.message) setAnnonce(d.message);
    else if (!d.ok && cible) setAnnonce("Publication laissée à sa place.");
  };
  const prendre = (entree: EntreeCarte) => {
    geste.current = new GesteDeplacement(aujourdhuiRef.current, (e, jour) => { suite.current = deplacerRef.current?.(e, jour); }, rangeesRef.current);
    geste.current.saisir(entree);
    saisieRef.current = entree;
    setSaisie(entree);
    setAnnonce("");
  };

  // Pendant un geste : suivre le pointeur sur toute la page, lâcher, Échap ; sur téléphone, ne pas faire défiler.
  useEffect(() => {
    if (!saisie) return;
    const fin = (e: PointerEvent) => terminer(cibleSous(e.clientX, e.clientY));
    const annule = () => {
      geste.current?.annuler();
      terminer(null);
    };
    const touche = (e: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (e.key === "Escape") annule();
    };
    const bloquer = (e: TouchEvent) => e.cancelable && e.preventDefault();
    document.addEventListener("pointerup", fin);
    document.addEventListener("pointercancel", annule);
    document.addEventListener("keydown", touche);
    document.addEventListener("touchmove", bloquer, { passive: false });
    return () => {
      document.removeEventListener("pointerup", fin);
      document.removeEventListener("pointercancel", annule);
      document.removeEventListener("keydown", touche);
      document.removeEventListener("touchmove", bloquer);
    };
  }, [saisie]);

  const surPointeurBas = (e: EntreeCarte, ev: EvtPointeur<HTMLDivElement>) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    const prec = attente.current;
    if (prec?.minuteur) clearTimeout(prec.minuteur);
    aGlisse.current = false;
    const a = { id: ev.pointerId, entree: e, x: ev.clientX, y: ev.clientY, minuteur: undefined as ReturnType<typeof setTimeout> | undefined };
    // Doigt : appui long avant de saisir, pour garder le défilement. Souris : saisie dès que le pointeur a bougé un peu.
    if (ev.pointerType !== "mouse") {
      a.minuteur = setTimeout(() => {
        if (attente.current === a) {
          aGlisse.current = true;
          prendre(e);
        }
      }, DELAI_APPUI_LONG_MS);
    }
    attente.current = a;
  };
  const surPointeurBouge = (ev: EvtPointeur<HTMLDivElement>) => {
    const a = attente.current;
    if (!a || a.id !== ev.pointerId) return;
    const loin = Math.hypot(ev.clientX - a.x, ev.clientY - a.y) > SEUIL_SOURIS_PX;
    if (ev.pointerType === "mouse" && loin && !geste.current) {
      aGlisse.current = true;
      prendre(a.entree);
    } else if (ev.pointerType !== "mouse" && loin && !geste.current && a.minuteur) {
      // Le doigt a bougé avant la fin de l'appui long : c'est un défilement, pas un déplacement.
      clearTimeout(a.minuteur);
      attente.current = null;
    }
  };
  const surPointeurHaut = () => {
    const a = attente.current;
    if (a?.minuteur) clearTimeout(a.minuteur);
    attente.current = null;
  };
  const surClavier = (e: EntreeCarte, jours: readonly string[], ev: KeyboardEvent<HTMLDivElement>) => {
    if (!ev.altKey || (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") || ev.target !== ev.currentTarget.firstElementChild) return;
    ev.preventDefault();
    const jour = jourVoisin(e, ev.key === "ArrowLeft" ? -1 : 1, jours, aujourdhui, rangees);
    if (!jour) {
      setAnnonce("Impossible de déplacer plus loin : jour passé ou fin de la semaine.");
      return;
    }
    prendre(e);
    terminer({ reseau: e.reseau, jour, rangee: rangeeDe(e, rangees)?.id });
  };

  const envelopper = (e: EntreeCarte, jours: readonly string[], carte: ReactNode) => {
    const enMain = saisie?.cle === e.cle;
    return (
      <div
        key={e.cle}
        data-glissable={e.cle}
        onPointerDown={(ev) => surPointeurBas(e, ev)}
        onPointerMove={surPointeurBouge}
        onPointerUp={surPointeurHaut}
        onPointerCancel={surPointeurHaut}
        onKeyDown={(ev) => surClavier(e, jours, ev)}
        onClickCapture={(ev) => {
          if (aGlisse.current) {
            aGlisse.current = false;
            ev.preventDefault();
            ev.stopPropagation();
          }
        }}
        style={{ touchAction: enMain ? "none" : "pan-y" }}
        className={cn("min-h-[44px] cursor-grab select-none", enMain && "outline outline-2 outline-orange")}
      >
        {carte}
      </div>
    );
  };
  /** Carte qui ne peut pas bouger : ni poignée ni aria-grabbed ; Alt + flèche en dit la raison. */
  const fixe = (e: EntreeCarte, carte: ReactNode) => (
    <div key={e.cle} onKeyDown={(ev) => {
      if (ev.altKey && (ev.key === "ArrowLeft" || ev.key === "ArrowRight") && ev.target === ev.currentTarget.firstElementChild) {
        ev.preventDefault();
        setAnnonce(raisonFixe(e, aujourdhui));
      }
    }}>
      {carte}
    </div>
  );
  return { saisie, annonce, dernier, envelopper, fixe, annuler: () => {
    if (dernier) onAnnulerDeplacement?.(dernier.entree, dernier.avant);
    setAnnonce("Déplacement annulé : la publication est remise à sa place.");
    setDernier(null);
  }, fin: () => setDernier(null) };
}

type Glisse = ReturnType<typeof useGlisse>;

/** Sans onDeplacer : rendu d'avant, sans état. Avec : le geste vit dans un sous-composant (les hooks restent hors du rendu simple). */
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
  const rangeeDuPlus = new Map<IdReseau, string>();
  for (const r of rangees ?? []) if (!rangeeDuPlus.has(r.reseau)) rangeeDuPlus.set(r.reseau, r.id);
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

  const ajout = (jour: string, reseau: IdReseau, creneauVide: boolean) => {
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
      <Link href={lienAjout(jour, reseau)} aria-label={libelle} data-creneau-vide={creneauVide ? `${reseau}|${jour}` : undefined} className={classes}>
        {contenu}
      </Link>
    ) : (
      <button type="button" aria-label={libelle} data-creneau-vide={creneauVide ? `${reseau}|${jour}` : undefined} onClick={() => onAjouter?.(jour, reseau)} className={classes}>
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
          <p className="sr-only">{AIDE_GLISSER}</p>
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
            <div role="row" {...(r ? { "data-rangee": r.id } : { "data-couloir": reseau })} style={styleReseau(reseau)} className="contents">
              <div role="rowheader" aria-label={etiquette} className="sticky left-0 z-[1] flex items-center gap-1.5 border-l-[3px] border-l-[color:var(--c)] bg-fond py-2 pl-2 pr-1 text-sm font-extrabold text-texte">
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
                    {!estPasse && peutAjouter && (!r || rangeeDuPlus.get(reseau) === r.id) && ajout(jour, reseau, creneauVide)}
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
