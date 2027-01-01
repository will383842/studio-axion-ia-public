"use client";

/**
 * « LECTURE » plein écran pour iPad / Safari : gros texte blanc sur noir, défilement réglable en vitesse, miroir
 * optionnel (iPad posé sous une vitre de téléprompteur). Le texte est donné par la page « Je lis » ; sans lui, il
 * vient du fragment du lien (`texteDepuisLien`). Un toucher, le clavier ou une télécommande lancent ou mettent en
 * pause. Les réglages restent sur l'appareil. Aucune dépendance, aucun appel réseau.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from "react";
import {
  defilementPx,
  fermetureLecture,
  gesteDeLaTouche,
  LIEN_FERMETURE_LECTURE,
  lireReglagesLecture,
  PAUSE,
  TAILLE_MAX,
  TAILLE_MIN,
  texteDepuisLien,
  VITESSE_MAX,
  VITESSE_MIN,
  vitesseBornee,
  type GesteLecture,
  type ReglagesLecture,
} from "@/domaine/teleprompteur";

const CLE_REGLAGES = "studio.lecture.reglages";
const SECONDES_AVANT_DEPART = 3;
/** Part de l'écran parcourue par « reculer » et « avancer ». */
const SAUT = 0.6;

const NOMS_TOUCHES: Readonly<Record<string, string>> = {
  " ": "Espace",
  Enter: "Entrée",
  ArrowUp: "Flèche haut",
  ArrowDown: "Flèche bas",
  ArrowLeft: "Flèche gauche",
  ArrowRight: "Flèche droite",
  PageUp: "Page précédente",
  PageDown: "Page suivante",
};
const NOMS_GESTES: Readonly<Record<GesteLecture, string>> = {
  bascule: "lire ou pause",
  reculer: "reculer",
  avancer: "avancer",
  "plus-lent": "plus lent",
  "plus-vite": "plus vite",
};

function sabonner(rappel: () => void) {
  window.addEventListener("hashchange", rappel);
  return () => window.removeEventListener("hashchange", rappel);
}
const fragment = () => window.location.hash;

const sansAbonnement = () => () => undefined;
function reglagesBruts(): string | null {
  try {
    return window.localStorage.getItem(CLE_REGLAGES);
  } catch {
    return null;
  }
}

/** Un curseur ou un bouton qui a le focus traite la touche lui-même : sinon Entrée compterait deux fois. */
function surUnReglage(cible: EventTarget | null): boolean {
  const balise = (cible as { tagName?: string } | null)?.tagName ?? "";
  return ["BUTTON", "INPUT", "SUMMARY", "A", "SELECT", "TEXTAREA"].includes(balise);
}

/** Après un toucher ou un clic, le focus est rendu : la télécommande reste écoutée. */
function rendreLeFocus(e: SyntheticEvent<HTMLElement> & { detail?: number }) {
  if (e.detail !== 0) e.currentTarget?.blur?.();
}

export function LecturePrompteur({ texte: donne, titre: nom, retour }: { texte?: string; titre?: string; retour?: string } = {}) {
  const hash = useSyncExternalStore(sabonner, fragment, () => "");
  const duLien = texteDepuisLien(hash);
  const texte = donne ?? duLien.texte;
  const titre = nom ?? duLien.titre;

  // Lus après l'affichage (le rendu du serveur ne connaît pas l'appareil), écrits à chaque changement.
  const garde = useSyncExternalStore(sansAbonnement, reglagesBruts, () => null);
  const [choisis, setChoisis] = useState<ReglagesLecture | null>(null);
  const reglages = choisis ?? lireReglagesLecture(garde);
  const { vitesse, taille, miroir } = reglages;

  function regler(changement: Partial<ReglagesLecture>) {
    const suivants = { ...reglages, ...changement };
    setChoisis(suivants);
    try {
      window.localStorage.setItem(CLE_REGLAGES, JSON.stringify(suivants));
    } catch {
      // Stockage fermé : les réglages valent pour cette fois seulement.
    }
  }

  const [lecture, setLecture] = useState(false);
  const [compte, setCompte] = useState(0);
  const [recue, setRecue] = useState("");
  const [sansVeille, setSansVeille] = useState(false);
  const enCours = lecture || compte > 0;
  const routeur = useRouter();

  /** Adresse de retour donnée : on y va. Sinon historique : retour ; onglet ouvert seul : on le ferme, et s'il reste ouvert on revient à l'assistant. */
  function fermer() {
    if (retour) return routeur.push(retour);
    if (fermetureLecture(window.history.length) === "retour") return routeur.back();
    window.close();
    setTimeout(() => {
      if (!window.closed) routeur.push(LIEN_FERMETURE_LECTURE);
    }, 150);
  }
  const zone = useRef<HTMLDivElement>(null);
  const vitesseRef = useRef(vitesse);
  useEffect(() => {
    vitesseRef.current = vitesse;
  }, [vitesse]);

  // Écran gardé allumé : demandé dans le geste « Lecture », rendu en pause, redemandé au retour sur l'onglet.
  const ecranVoulu = useRef(false);
  const verrou = useRef<WakeLockSentinel | null>(null);
  async function garderAllume() {
    ecranVoulu.current = true;
    try {
      const pris = await navigator.wakeLock.request("screen");
      if (!ecranVoulu.current) return void pris.release().catch(() => undefined);
      verrou.current = pris;
    } catch {
      setSansVeille(true);
    }
  }
  function rendreEcran() {
    ecranVoulu.current = false;
    void verrou.current?.release().catch(() => undefined);
    verrou.current = null;
  }
  useEffect(() => {
    if (!enCours) rendreEcran();
  }, [enCours]);
  useEffect(() => rendreEcran, []);

  function arreter() {
    setLecture(false);
    setCompte(0);
  }

  /** Depuis le début : 3, 2, 1 puis le texte défile. Une reprise au milieu repart tout de suite. */
  function basculer() {
    if (enCours) return arreter();
    if (!texte.trim()) return;
    void garderAllume();
    if ((zone.current?.scrollTop ?? 0) < 1) setCompte(SECONDES_AVANT_DEPART);
    else setLecture(true);
  }

  useEffect(() => {
    if (compte <= 0) return;
    const minuterie = setTimeout(() => {
      setCompte(compte - 1);
      if (compte === 1) setLecture(true);
    }, 1000);
    return () => clearTimeout(minuterie);
  }, [compte]);

  function faire(geste: GesteLecture) {
    if (geste === "bascule") return basculer();
    // Un geste pendant le compte à rebours l'annule ; il n'arrête pas une lecture lancée.
    setCompte(0);
    if (geste === "plus-lent") return regler({ vitesse: vitesseBornee(vitesse - 1) });
    if (geste === "plus-vite") return regler({ vitesse: vitesseBornee(vitesse + 1) });
    const el = zone.current;
    if (el) el.scrollTop += (geste === "avancer" ? 1 : -1) * Math.round(el.clientHeight * SAUT);
  }

  useEffect(() => {
    function surTouche(e: KeyboardEvent) {
      if (document.visibilityState === "hidden") return;
      const compris = gesteDeLaTouche({ key: e.key, repeat: false });
      const nomTouche = NOMS_TOUCHES[e.key] ?? e.key;
      setRecue(compris ? `Touche reçue : ${nomTouche} → ${NOMS_GESTES[compris]}` : `Touche reçue : ${nomTouche}, sans effet ici`);
      if (!compris || surUnReglage(e.target)) return;
      e.preventDefault();
      const geste = gesteDeLaTouche(e);
      if (geste) faire(geste);
    }
    function surRetour() {
      if (document.visibilityState === "visible" && ecranVoulu.current) void garderAllume();
    }
    window.addEventListener("keydown", surTouche);
    document.addEventListener("visibilitychange", surRetour);
    return () => {
      window.removeEventListener("keydown", surTouche);
      document.removeEventListener("visibilitychange", surRetour);
    };
  });

  // Défilement : Safari arrondit `scrollTop`, on cumule donc les fractions de pixel.
  useEffect(() => {
    if (!lecture) return;
    let image = 0;
    let avant = performance.now();
    let reste = 0;
    const pas = (maintenant: number) => {
      const el = zone.current;
      if (el) {
        reste += defilementPx(vitesseRef.current, maintenant - avant);
        const entier = Math.floor(reste);
        if (entier > 0) {
          el.scrollTop += entier;
          reste -= entier;
        }
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) return setLecture(false);
      }
      avant = maintenant;
      image = requestAnimationFrame(pas);
    };
    image = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(image);
  }, [lecture]);

  function debut() {
    zone.current?.scrollTo({ top: 0 });
    arreter();
  }

  const paragraphes = texte.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-fond text-texte">
      <div
        ref={zone}
        onClick={basculer}
        className="min-h-0 flex-1 cursor-pointer overflow-y-auto px-[6vw] py-[40vh]"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {paragraphes.length === 0 ? (
          <p className="text-center text-2xl text-texte">Aucun texte à lire. Ouvrez cette page depuis « {titre || "Lire sur l'iPad"} » de l&apos;écran du texte.</p>
        ) : (
          <div style={{ transform: miroir ? "scaleX(-1)" : undefined, fontSize: taille, lineHeight: 1.35 }} className="mx-auto max-w-[1100px] font-bold">
            {paragraphes.map((p, i) =>
              p === PAUSE ? (
                <p key={i} className="my-[0.8em] text-center text-[0.5em] font-semibold uppercase tracking-widest text-ambre">
                  — pause —
                </p>
              ) : (
                <p key={i} className="mb-[0.9em] text-texte">
                  {p}
                </p>
              ),
            )}
          </div>
        )}
      </div>

      {compte > 0 && (
        <div role="status" aria-label="Départ dans" style={{ transform: miroir ? "scaleX(-1)" : undefined }} className="pointer-events-none absolute inset-0 grid place-items-center text-[40vh] font-bold leading-none text-texte">
          {compte}
        </div>
      )}

      <div role="group" aria-label="Réglages de lecture" className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-trait-fort bg-fond px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={(e) => {
            rendreLeFocus(e);
            basculer();
          }}
          className="min-h-12 min-w-28 rounded-full bg-texte px-5 text-lg font-bold text-fond"
        >
          {enCours ? "Pause" : "Lecture"}
        </button>
        <button
          type="button"
          onClick={(e) => {
            rendreLeFocus(e);
            debut();
          }}
          className="min-h-12 rounded-full border border-texte px-4 text-base font-semibold text-texte"
        >
          Début
        </button>
        <label className="flex items-center gap-2 text-base font-semibold text-texte">
          Vitesse
          <input type="range" min={VITESSE_MIN} max={VITESSE_MAX} step={1} value={vitesse} onChange={(e) => regler({ vitesse: Number(e.target.value) })} onPointerUp={(e) => e.currentTarget.blur()} className="h-8 w-36 accent-ambre" />
          <span className="w-5 tabular-nums">{vitesse}</span>
        </label>
        <label className="flex items-center gap-2 text-base font-semibold text-texte">
          Taille
          <input type="range" min={TAILLE_MIN} max={TAILLE_MAX} step={4} value={taille} onChange={(e) => regler({ taille: Number(e.target.value) })} onPointerUp={(e) => e.currentTarget.blur()} className="h-8 w-28 accent-ambre" />
        </label>
        <label className="flex min-h-12 items-center gap-2 text-base font-semibold text-texte">
          <input type="checkbox" checked={miroir} onChange={(e) => regler({ miroir: e.target.checked })} onClick={rendreLeFocus} className="size-6 accent-ambre" />
          Miroir
        </label>
        <button
          type="button"
          onClick={fermer}
          className="ml-auto min-h-12 content-center rounded-full border border-texte px-4 text-base font-semibold text-texte"
        >
          Fermer
        </button>
        <details className="w-full text-sm text-texte">
          <summary onClick={rendreLeFocus} className="min-h-11 cursor-pointer content-center">
            Tester ma télécommande
          </summary>
          <p role="status">{recue || "Appuyez sur une touche."}</p>
        </details>
        {sansVeille && <p className="w-full text-sm text-texte">Réglez la veille de la tablette sur « jamais »</p>}
      </div>
    </div>
  );
}
