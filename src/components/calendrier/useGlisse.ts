"use client";

/**
 * Le geste de déplacement d'une carte (souris, doigt, clavier) : règles de dépôt, machine d'état et hook de la grille Semaine.
 * Extrait de GrilleSemaine.tsx (V1-A) ; GrilleSemaine.tsx ré-exporte tout pour ne casser aucun import.
 * Le dépôt ne fait que PROPOSER un jour (`onDeplacer`) : l'enregistrement passe par useChangerDate, le même chemin que « Enregistrer la date ».
 */
import { createElement, useEffect, useRef, useState, type ReactNode, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent as EvtPointeur } from "react";
import type { IdReseau } from "@/domaine/types";
import { cn } from "@/lib/cn";
import { libelleJour } from "./BarreVue";
import { estVerrouillee, heureLisible, jourLisible, type EntreeCarte } from "./CarteEntreeCalendrier";
import type { ProprietesGrilleSemaine, RangeeGrille } from "./GrilleSemaine";

export const MESSAGE_AUTRE_RESEAU = "Pour un autre réseau, ouvrez la publication et choisissez Dupliquer.";
const MESSAGE_PASSE = "Ce jour est passé : choisissez un jour à venir.";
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
  // D7 : une rapatriée replanifiable (programmée par le Studio) se glisse malgré « chez Zernio » ; une carte de créneau reste soumise à chezDiffuseur.
  return deplacable && (!entree.chezDiffuseur || (entree.replanifiable === true && !entree.cle?.startsWith("creneau:"))) && !estVerrouillee(entree, aujourdhui);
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

type Attente = { id: number; entree: EntreeCarte; x: number; y: number; minuteur?: ReturnType<typeof setTimeout>; cible?: Element | null };

/** Saisir à la souris : seulement si le bouton gauche est ENCORE appuyé (un simple survol après un lâcher ne re-saisit rien), assez loin, sans geste déjà en cours. */
export function doitSaisir(p: { type: string; boutons: number; distance: number; gesteEnCours: boolean; attente: unknown }): boolean {
  return p.type === "mouse" && (p.boutons & 1) === 1 && p.distance > SEUIL_SOURIS_PX && !p.gesteEnCours && p.attente !== null && p.attente !== undefined;
}

/** Oublie l'appui en attente (et son minuteur) : à la fin de tout geste, plus rien ne peut re-saisir une carte. */
export function viderAttente(ref: { current: { minuteur?: ReturnType<typeof setTimeout> } | null }) {
  if (ref.current?.minuteur) clearTimeout(ref.current.minuteur);
  ref.current = null;
}

/** Pourquoi une carte ne bouge pas (à dire à celui qui essaie de la glisser) ; null si elle bouge. */
export function raisonAuGeste(e: Parameters<typeof raisonFixe>[0] & Parameters<typeof peutGlisser>[0], aujourdhui: string): string | null {
  return peutGlisser(e, aujourdhui) ? null : raisonFixe(e, aujourdhui);
}

export function useGlisse(aujourdhui: string, onDeplacer: ProprietesGrilleSemaine["onDeplacer"], onAnnulerDeplacement: ProprietesGrilleSemaine["onAnnulerDeplacement"], rangees?: readonly RangeeGrille[]) {
  const [saisie, setSaisie] = useState<EntreeCarte | null>(null);
  const [annonce, setAnnonce] = useState("");
  const [dernier, setDernier] = useState<{ entree: EntreeCarte; avant: string; vers: string; n: number } | null>(null);
  const geste = useRef<GesteDeplacement | null>(null);
  const attente = useRef<Attente | null>(null);
  const refus = useRef<{ id: number; x: number; y: number } | null>(null);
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
    viderAttente(attente);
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
    // La souris reste « attachée » à la carte pendant tout le geste (même si elle sort de la fenêtre).
    const a = attente.current;
    try {
      if (a?.cible && a.entree === entree) (a.cible as Element).setPointerCapture(a.id);
    } catch {
      /* pas de capture possible : le geste suit quand même le pointeur sur la page */
    }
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
    const a: Attente = { id: ev.pointerId, entree: e, x: ev.clientX, y: ev.clientY, cible: ev.currentTarget };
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
    const distance = Math.hypot(ev.clientX - a.x, ev.clientY - a.y);
    const loin = distance > SEUIL_SOURIS_PX;
    if (doitSaisir({ type: ev.pointerType, boutons: ev.buttons, distance, gesteEnCours: geste.current !== null, attente: a })) {
      aGlisse.current = true;
      prendre(a.entree);
    } else if (ev.pointerType === "mouse" && ev.buttons === 0) {
      // Bouton relâché sans que nous l'ayons vu (hors de la page) : l'appui est fini.
      viderAttente(attente);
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
    return createElement(
      "div",
      {
        key: e.cle,
        "data-glissable": e.cle,
        // Le navigateur ne lance jamais son propre glisser (image, lien) dans une carte : il annulerait notre geste en silence.
        onDragStart: (ev: DragEvent<HTMLDivElement>) => ev.preventDefault(),
        onPointerDown: (ev: EvtPointeur<HTMLDivElement>) => surPointeurBas(e, ev),
        onPointerMove: surPointeurBouge,
        onPointerUp: surPointeurHaut,
        onPointerCancel: surPointeurHaut,
        onKeyDown: (ev: KeyboardEvent<HTMLDivElement>) => surClavier(e, jours, ev),
        onClickCapture: (ev: MouseEvent<HTMLDivElement>) => {
          if (aGlisse.current) {
            aGlisse.current = false;
            ev.preventDefault();
            ev.stopPropagation();
          }
        },
        style: { touchAction: enMain ? "none" : "pan-y" },
        className: cn("min-h-[44px] cursor-grab select-none", enMain && "outline outline-2 outline-orange"),
      },
      carte,
    );
  };
  /** Carte qui ne peut pas bouger : ni poignée ni aria-grabbed ; Alt + flèche, ou un appui suivi d'un déplacement à la souris, en dit la raison. */
  const fixe = (e: EntreeCarte, carte: ReactNode) =>
    createElement(
      "div",
      {
        key: e.cle,
        "data-fixe": e.cle,
        className: "cursor-not-allowed",
        onPointerDown: (ev: EvtPointeur<HTMLDivElement>) => {
          if (ev.pointerType === "mouse" && ev.button === 0) refus.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
        },
        onPointerMove: (ev: EvtPointeur<HTMLDivElement>) => {
          const r = refus.current;
          if (!r || r.id !== ev.pointerId || (ev.buttons & 1) !== 1) return;
          if (Math.hypot(ev.clientX - r.x, ev.clientY - r.y) <= SEUIL_SOURIS_PX) return;
          refus.current = null;
          setAnnonce(raisonFixe(e, aujourdhui));
        },
        onPointerUp: () => { refus.current = null; },
        onPointerCancel: () => { refus.current = null; },
        onDragStart: (ev: DragEvent<HTMLDivElement>) => ev.preventDefault(),
        onKeyDown: (ev: KeyboardEvent<HTMLDivElement>) => {
          if (ev.altKey && (ev.key === "ArrowLeft" || ev.key === "ArrowRight") && ev.target === ev.currentTarget.firstElementChild) {
            ev.preventDefault();
            setAnnonce(raisonFixe(e, aujourdhui));
          }
        },
      },
      carte,
    );
  return { saisie, annonce, dernier, envelopper, fixe, annuler: () => {
    if (dernier) onAnnulerDeplacement?.(dernier.entree, dernier.avant);
    setAnnonce("Déplacement annulé : la publication est remise à sa place.");
    setDernier(null);
  }, fin: () => setDernier(null) };
}
