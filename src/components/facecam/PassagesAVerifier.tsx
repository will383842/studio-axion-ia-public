"use client";

/**
 * « À VÉRIFIER » (B-11c) : écouter chaque passage douteux, choisir Couper, Garder ou Décaler, puis valider UNE fois.
 * Posé sur « Ma vidéo » (D-20b). `actions` : les deux actions serveur par défaut, remplaçables dans les essais.
 */
import { useEffect, useRef, useState } from "react";
import { trierPassagesAction } from "@/app/(studio)/videos/actions-facecam";
import { adresseSonLegerAction } from "@/app/(studio)/videos/actions-son-leger";
import {
  choixAEnvoyer,
  decaler,
  memesBornes,
  raisonEnClair,
  trancheAvant,
  tranchesApres,
  type ChoixEnCours,
} from "@/domaine/passages-a-verifier";
import type { ChoixPassage, PassageAVerifier, RefusPassage } from "@/moteurs/montage-facecam/monteur/choix-passages";
import { horloge } from "@/moteurs/montage-facecam/monteur/temps";
import type { Resultat } from "@/services/_commun";

export interface ActionsPassages {
  /** `null` : cette vidéo n'a pas de son léger. */
  adresseSonLeger: (videoId: string) => Promise<Resultat<{ url: string; expireLe: string; dureeSec: number } | null>>;
  trierPassages: (
    videoId: string,
    choix: ChoixPassage[],
    versionId?: string,
  ) => Promise<Resultat<{ travailId: string | null; versionId?: string; passages: PassageAVerifier[]; refus: RefusPassage[] }>>;
}

type Adresse = { url: string; expireLe: string; dureeSec: number };
type Sens = "avant" | "apres";

const MARGE_EXPIRATION_MS = 60_000;
const REFUS_LECTURE = "Touchez encore pour écouter.";
const encoreValable = (a: Adresse) => Date.parse(a.expireLe) - Date.now() >= MARGE_EXPIRATION_MS;

const BOUTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-sm font-semibold disabled:opacity-60 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const SIMPLE = `${BOUTON} border-charte-noir text-charte-noir`;
const PRIS = `${BOUTON} border-charte-noir bg-charte-noir text-charte-ivoire`;

const DECALAGES = [
  { bord: "debut", sens: -1, texte: "Début plus tôt", nom: "Début 0,05 s plus tôt" },
  { bord: "debut", sens: 1, texte: "Début plus tard", nom: "Début 0,05 s plus tard" },
  { bord: "fin", sens: -1, texte: "Fin plus tôt", nom: "Fin 0,05 s plus tôt" },
  { bord: "fin", sens: 1, texte: "Fin plus tard", nom: "Fin 0,05 s plus tard" },
] as const;

const moment = (sec: number) => {
  const [min, s] = horloge(sec).split(":");
  return `${min} min ${s}`;
};

export function PassagesAVerifier({
  videoId,
  versionId,
  passages,
  possible,
  onFini,
  actions = { adresseSonLeger: adresseSonLegerAction, trierPassages: trierPassagesAction },
}: {
  videoId: string;
  versionId: string;
  passages: readonly PassageAVerifier[];
  possible: boolean;
  onFini?: (r: { travailId: string | null; versionId?: string }) => void;
  actions?: ActionsPassages;
}) {
  // La liste rendue par l'action remplace celle reçue.
  const [rendus, setRendus] = useState<{ depuis: string; passages: readonly PassageAVerifier[]; versionId: string } | null>(null);
  const [choix, setChoix] = useState<ChoixEnCours>({});
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [refus, setRefus] = useState<Record<string, string>>({});
  const [enCours, setEnCours] = useState(false);
  const [issue, setIssue] = useState<{ echec: boolean; message: string } | null>(null);
  const [ecoute, setEcoute] = useState("");
  const parti = useRef(false);
  const audio = useRef<HTMLAudioElement>(null);
  const adresse = useRef<Adresse | null>(null);
  const arreter = useRef<() => void>(() => {});
  // Chaque appui (et le départ de la liste) a son numéro : une réponse en retard ne lance rien.
  const tour = useRef(0);

  useEffect(
    () => () => {
      tour.current++;
      arreter.current();
    },
    [],
  );

  // Une autre version reçue d'en haut : elle fait foi.
  const suite = rendus?.depuis === versionId ? rendus : null;
  const liste = suite?.passages ?? passages;
  const aEnvoyer = choixAEnvoyer(liste, choix);

  function jouer(son: HTMLAudioElement, source: Adresse, p: { debutSec: number; finSec: number }, sens: Sens, moi: number) {
    const tranches = sens === "avant" ? [trancheAvant(p, source.dureeSec)] : tranchesApres(p, source.dureeSec);
    let i = 0;
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    let enSaut = false;
    let neuve = false;

    const finDeTranche = () => {
      if (moi !== tour.current || enSaut) return;
      clearTimeout(minuterie);
      son.pause();
      if (++i < tranches.length) aller(tranches[i].debutSec);
      else arreter.current();
    };
    // L'évènement seul arrive jusqu'à 0,25 s trop tard : une minuterie le double.
    const minuter = () => {
      clearTimeout(minuterie);
      minuterie = setTimeout(finDeTranche, Math.max(0, tranches[i].finSec - son.currentTime) * 1000);
    };
    const surTemps = () => {
      if (!enSaut && son.currentTime >= tranches[i].finSec) finDeTranche();
    };
    // Seul un refus du navigateur se dit ; une lecture interrompue (pause, autre son) n'en est pas un.
    const refusee = (e: unknown) => {
      if (moi === tour.current && (e as { name?: string } | null)?.name === "NotAllowedError") setEcoute(REFUS_LECTURE);
    };
    const lancer = () => {
      enSaut = false;
      son.play().then(() => {
        if (moi !== tour.current) return;
        setEcoute((m) => (m === REFUS_LECTURE ? "" : m));
        minuter();
      }, refusee);
    };
    const aller = (sec: number) => {
      enSaut = true;
      son.addEventListener("seeked", lancer, { once: true });
      son.currentTime = sec;
      // Au tout début, et rien de chargé : aucun saut, donc aucun « seeked » à attendre.
      if (sec === 0 && son.readyState === 0) {
        son.removeEventListener("seeked", lancer);
        lancer();
      }
    };
    const surErreur = () => {
      const reprise = son.currentTime || tranches[i].debutSec;
      clearTimeout(minuterie);
      if (neuve) {
        arreter.current();
        return setEcoute("L'écoute n'a pas abouti.");
      }
      neuve = true;
      enSaut = true;
      adresse.current = null;
      void demander().then((a) => {
        if (moi !== tour.current) return;
        if (!a) return arreter.current();
        son.src = a.url;
        aller(reprise);
      });
    };

    son.addEventListener("timeupdate", surTemps);
    son.addEventListener("error", surErreur);
    arreter.current = () => {
      clearTimeout(minuterie);
      son.removeEventListener("timeupdate", surTemps);
      son.removeEventListener("error", surErreur);
      son.removeEventListener("seeked", lancer);
      son.pause();
    };
    if (son.src !== source.url) son.src = source.url;
    aller(tranches[0].debutSec);
    // iPhone : le premier `play()` doit partir de l'appui lui-même.
    son.play().then(() => {}, refusee);
  }

  async function demander(): Promise<Adresse | null> {
    try {
      const r = await actions.adresseSonLeger(videoId);
      if (!r.ok) setEcoute(r.message);
      else if (!r.donnees) setEcoute("Écoute indisponible pour cette vidéo.");
      else return (adresse.current = r.donnees);
    } catch {
      setEcoute("L'écoute n'a pas abouti.");
    }
    return null;
  }

  function ecouter(p: { debutSec: number; finSec: number }, sens: Sens) {
    const son = audio.current;
    if (!son) return;
    const moi = ++tour.current;
    arreter.current();
    setEcoute("");
    const gardee = adresse.current;
    if (gardee && encoreValable(gardee)) return jouer(son, gardee, p, sens, moi);
    void demander().then((a) => {
      if (a && moi === tour.current) jouer(son, a, p, sens, moi);
    });
  }

  function choisir(id: string, c: ChoixPassage | null) {
    setIssue(null);
    setRefus((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id)));
    setChoix((x) => {
      const suivant = Object.fromEntries(Object.entries(x).filter(([k]) => k !== id));
      if (c) suivant[id] = c;
      return suivant;
    });
  }

  async function appliquer() {
    if (parti.current || !possible || !aEnvoyer.length) return;
    parti.current = true;
    setEnCours(true);
    setIssue(null);
    try {
      const r = await actions.trierPassages(videoId, aEnvoyer, suite?.versionId ?? versionId);
      if (!r.ok) return setIssue({ echec: true, message: r.message });
      const { travailId, versionId: neuve, passages: restants } = r.donnees;
      const refuses = Object.fromEntries(r.donnees.refus.map((x) => [x.id, x.message]));
      setRendus({ depuis: versionId, passages: restants, versionId: neuve ?? suite?.versionId ?? versionId });
      setRefus(refuses);
      setChoix((x) => Object.fromEntries(Object.entries(x).filter(([id]) => Object.hasOwn(refuses, id))));
      setOuvert(null);
      const acceptes = aEnvoyer.length - r.donnees.refus.length;
      if (acceptes > 0) {
        setIssue({ echec: false, message: travailId === null ? "Vos choix sont gardés." : "Votre vidéo se refait, une seule fois." });
        onFini?.({ travailId, ...(neuve ? { versionId: neuve } : {}) });
      }
    } catch {
      setIssue({ echec: true, message: "L'action n'a pas abouti." });
    } finally {
      parti.current = false;
      setEnCours(false);
    }
  }

  const ligne = (p: PassageAVerifier) => {
    const c = choix[p.id];
    const bornes = c?.choix === "decaler" ? c : p;
    const ici = `le passage à ${moment(p.debutSec)}`;
    const bouton = (texte: string, nom: string, pris: boolean, agir: () => void, deplie?: boolean) => (
      <button
        type="button"
        aria-label={nom}
        aria-pressed={pris}
        aria-expanded={deplie}
        disabled={!possible || enCours}
        onClick={agir}
        className={pris ? PRIS : SIMPLE}
      >
        {pris ? `✓ ${texte}` : texte}
      </button>
    );
    const ecouteBouton = (texte: string, sens: Sens) => (
      <button type="button" aria-label={`${texte}, passage à ${moment(p.debutSec)}`} onClick={() => ecouter(bornes, sens)} className={SIMPLE}>
        {texte}
      </button>
    );
    return (
      <li key={p.id} className="space-y-2 rounded-2xl border border-charte-noir/20 p-3">
        {p.libelle && <p className="text-base font-semibold">{p.libelle}</p>}
        <p className="text-sm">
          <span className="tabular-nums">{horloge(p.debutSec)}</span> · {raisonEnClair(p)}
        </p>
        <div className="flex flex-wrap gap-2">
          {ecouteBouton("Écouter avant", "avant")}
          {ecouteBouton("Écouter après", "apres")}
        </div>
        <div className="flex flex-wrap gap-2">
          {bouton("Couper", `Couper ${ici}`, c?.choix === "couper", () => choisir(p.id, c?.choix === "couper" ? null : { id: p.id, choix: "couper" }))}
          {bouton("Garder", `Garder ${ici}`, c?.choix === "garder", () => choisir(p.id, c?.choix === "garder" ? null : { id: p.id, choix: "garder" }))}
          {bouton(
            "Décaler",
            `Décaler ${ici}`,
            c?.choix === "decaler",
            () => {
              // Refermer SON décalage l'annule ; rouvrir un passage déjà décalé le garde.
              if (c?.choix === "decaler" && ouvert === p.id) choisir(p.id, null);
              setOuvert(ouvert === p.id ? null : p.id);
            },
            ouvert === p.id,
          )}
        </div>
        {ouvert === p.id && (
          <div className="flex flex-wrap gap-2">
            {DECALAGES.map((d) => (
              <button
                key={d.nom}
                type="button"
                aria-label={`${d.nom}, passage à ${moment(p.debutSec)}`}
                disabled={!possible || enCours}
                onClick={() => {
                  const suite = decaler(bornes, d.bord, d.sens);
                  // Revenu aux bornes de départ : plus rien à changer.
                  choisir(p.id, memesBornes(suite, p) ? null : { id: p.id, choix: "decaler", ...suite });
                }}
                className={SIMPLE}
              >
                {d.texte}
              </button>
            ))}
          </div>
        )}
        {refus[p.id] && (
          <p role="alert" className="text-sm text-brique">
            {refus[p.id]}
          </p>
        )}
      </li>
    );
  };

  const doutes = liste.filter((p) => p.niveau !== "sur");
  const sures = liste.filter((p) => p.niveau === "sur");

  return (
    <section aria-label="À vérifier" className="space-y-3 bg-charte-ivoire text-charte-noir">
      <h2 className="text-base font-semibold">À vérifier</h2>
      {!liste.length ? (
        <p className="text-sm">Rien à vérifier.</p>
      ) : (
        <>
          <p className="text-sm">Sans choix de votre part, ces passages restent dans la vidéo.</p>
          <audio ref={audio} preload="none" />
          <ul className="space-y-2">{doutes.map(ligne)}</ul>
          {sures.length > 0 && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold focus-visible:outline-[3px] focus-visible:outline-charte-orange">
                {`Coupes déjà faites (${sures.length})`}
              </summary>
              <ul className="space-y-2">{sures.map(ligne)}</ul>
            </details>
          )}
          <div className="sticky bottom-0 space-y-2 bg-charte-ivoire py-3">
            <div aria-live="polite" className="text-sm">
              {ecoute && <p>{ecoute}</p>}
              {issue && <p className={issue.echec ? "text-brique" : undefined}>{issue.message}</p>}
            </div>
            {issue?.echec && (
              <button type="button" disabled={enCours || !possible} onClick={() => void appliquer()} className={SIMPLE}>
                Réessayer
              </button>
            )}
            <button
              type="button"
              disabled={!possible || enCours || !aEnvoyer.length}
              aria-busy={enCours || undefined}
              onClick={() => void appliquer()}
              className={`${BOUTON} min-h-14 w-full border-charte-orange bg-charte-orange text-base text-sur-orange`}
            >
              {`Appliquer ${aEnvoyer.length} choix`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
