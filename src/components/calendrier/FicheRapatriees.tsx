"use client";

/**
 * Publications reprises du diffuseur, vues jour et mois : la carte est un bouton qui ouvre la même fiche que dans la semaine,
 * en LECTURE SEULE (aucune date modifiable, aucun envoi). Les autres cartes de la vue ne changent pas.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApercuPublication } from "./ApercuPublication";
import { CarteEntreeCalendrier, estVerrouillee, trierEntrees, type EntreeCarte } from "./CarteEntreeCalendrier";
import { LIBELLES_ENVOI, entreeVoisine, type EntreeApercu } from "./apercu-reseau";
import { VueJour, decisionDepotHeure, heureDeDepot, heureVoisine, type GlisseHeure } from "./VueJour";
import { raisonFixe } from "./GrilleSemaine";
import { adressePlanDuJour, estProposee } from "./entrees-proposees";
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

const SEUIL_SOURIS_PX = 6;

/** Le geste « carte vers une autre heure » (souris, Alt + flèche haut / bas) : il ne fait que PROPOSER l'heure à `deplacer`. */
function useGlisseHeure(aujourdhui: string, deplacer: (entree: EntreeCarte, heure: number) => void | Promise<unknown>): GlisseHeure {
  const [saisie, setSaisie] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const attente = useRef<{ id: number; x: number; y: number; entree: EntreeCarte } | null>(null);
  const refus = useRef<{ id: number; x: number; y: number } | null>(null);
  const aGlisse = useRef(false);
  const entreeSaisie = useRef<EntreeCarte | null>(null);
  const aujRef = useRef(aujourdhui);
  const deplacerRef = useRef(deplacer);
  useEffect(() => {
    aujRef.current = aujourdhui;
    deplacerRef.current = deplacer;
  });
  useEffect(() => {
    if (!saisie) return;
    const fini = () => {
      entreeSaisie.current = null;
      attente.current = null;
      setSaisie(null);
    };
    const fin = (ev: PointerEvent) => {
      const e = entreeSaisie.current;
      const h = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-case-heure]")?.dataset.caseHeure;
      fini();
      if (!e || !h || !decisionDepotHeure(e, Number(h), aujRef.current).ok) return;
      void deplacerRef.current(e, Number(h));
    };
    const touche = (ev: KeyboardEvent) => ev.key === "Escape" && fini();
    document.addEventListener("pointerup", fin);
    document.addEventListener("pointercancel", fini);
    document.addEventListener("keydown", touche);
    return () => {
      document.removeEventListener("pointerup", fin);
      document.removeEventListener("pointercancel", fini);
      document.removeEventListener("keydown", touche);
    };
  }, [saisie]);
  return {
    saisie,
    annonce,
    carte: (e, heures) => ({
      onDragStart: (ev) => ev.preventDefault(),
      onPointerDown: (ev) => {
        if (ev.pointerType !== "mouse" || ev.button !== 0) return;
        aGlisse.current = false;
        attente.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, entree: e };
      },
      onPointerMove: (ev) => {
        const a = attente.current;
        if (!a || a.id !== ev.pointerId || (ev.buttons & 1) !== 1 || saisie) return;
        if (Math.hypot(ev.clientX - a.x, ev.clientY - a.y) <= SEUIL_SOURIS_PX) return;
        aGlisse.current = true;
        entreeSaisie.current = a.entree;
        setAnnonce("");
        setSaisie(a.entree.cle);
      },
      onPointerUp: () => {
        attente.current = null;
      },
      onClickCapture: (ev) => {
        if (aGlisse.current) {
          aGlisse.current = false;
          ev.preventDefault();
          ev.stopPropagation();
        }
      },
      onKeyDown: (ev) => {
        if (!ev.altKey || (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") || ev.target !== ev.currentTarget.firstElementChild) return;
        ev.preventDefault();
        const h = Number((e.heure ?? "99").slice(0, 2));
        const voisine = heureVoisine(heures, h, ev.key === "ArrowUp" ? -1 : 1);
        const d = voisine === null ? null : decisionDepotHeure(e, voisine, aujourdhui);
        if (voisine === null || !d?.ok) {
          setAnnonce("Impossible de déplacer plus loin : pas d'autre heure dans la journée.");
          return;
        }
        setAnnonce(`Déplacée à ${d.heure.replace(":", " h ")}.`);
        void deplacer(e, voisine);
      },
    }),
    // Carte fixe : un appui suivi d'un déplacement à la souris dit pourquoi elle ne bouge pas.
    fixe: (e) => ({
      onDragStart: (ev) => ev.preventDefault(),
      onPointerDown: (ev) => {
        if (ev.pointerType === "mouse" && ev.button === 0) refus.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      },
      onPointerMove: (ev) => {
        const r = refus.current;
        if (!r || r.id !== ev.pointerId || (ev.buttons & 1) !== 1 || Math.hypot(ev.clientX - r.x, ev.clientY - r.y) <= SEUIL_SOURIS_PX) return;
        refus.current = null;
        setAnnonce(raisonFixe(e, aujourdhui));
      },
      onPointerUp: () => {
        refus.current = null;
      },
    }),
  };
}

/**
 * Vue du jour : TOUTES les cartes s'ouvrent dans le même tiroir que la semaine (le lien « Ouvrir la vidéo » y figure quand
 * il y a une vidéo). `ouverteAuDepart` : clé de la carte à ouvrir dès l'arrivée (venue de « À faire »). Le changement de
 * date est partagé avec la semaine (useChangerDate). `liens` (adresses de vidéo) reste accepté mais n'est plus lu : la carte ouvre
 * le tiroir, qui porte lui-même « Ouvrir la vidéo ».
 */
export function VueJourAvecFiche({ jour, aujourdhui, entrees, reseaux, ouverteAuDepart, proposees = [], suite = "" }: { proposees?: readonly EntreeCarte[]; suite?: string; jour: string; aujourdhui: string; entrees: readonly EntreeApercu[]; reseaux?: readonly IdReseau[]; liens?: Readonly<Record<string, string | null | undefined>>; ouverteAuDepart?: string | null }) {
  const { liste, changerDate, changerDateHeure, retour, effacerRetour } = useChangerDate({ entrees, aujourdhui, semaineDu: jour });
  const { ouvrir, fiche } = useFiche(liste, ouverteAuDepart);
  const deplacerHeure = (e: EntreeCarte, h: number) => changerDateHeure(e.cle, jour, heureDeDepot(e.heure, h));
  const glisse = useGlisseHeure(aujourdhui, deplacerHeure);
  return (
    <>
      {/* Glisser vers une autre heure : même action que « Enregistrer la date » (changerDateHeure), Zernio suit. */}
      <VueJour jour={jour} aujourdhui={aujourdhui} entrees={proposees.length ? [...liste, ...proposees] : liste} {...(proposees.length ? { lienEntree: (e: EntreeCarte) => (estProposee(e) ? adressePlanDuJour(e.jour, suite) : undefined) } : {})} reseaux={reseaux} onOuvrir={ouvrir} onDeplacerHeure={deplacerHeure} glisse={glisse} />
      {retour && (
        <p data-retour-depot-heure role="status" className={retour.ton === "alerte" ? "mt-2 max-w-[640px] rounded-lg border border-dashed border-trait-fort bg-surface-1 px-3 py-2 text-sm text-texte" : "mt-2 max-w-[640px] text-sm text-texte-doux"}>
          {retour.texte}
        </p>
      )}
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
