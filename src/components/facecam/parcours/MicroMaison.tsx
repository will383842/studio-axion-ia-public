"use client";

/**
 * X-19a : le micro maison. Toucher pour commencer, toucher pour finir, une minute au plus. Le son part à NOTRE serveur,
 * jamais au service de reconnaissance du navigateur. Rien ne s'envoie si la personne annule, et rien n'est envoyé seul.
 */
import { useEffect, useRef, useState } from "react";
import type { ResultatDictee } from "@/services/dictee-facecam";
import type { Resultat } from "@/services/_commun";

export const PHRASES_DICTEE = Object.freeze({
  ecoute: "J'écoute",
  ecriture: "J'écris",
  incompris: "Je n'ai pas compris",
  occupe: "Le serveur est occupé, écrivez au clavier",
  refuse: "Micro refusé par le navigateur",
  lourd: "L'enregistrement est trop lourd : parlez moins longtemps.",
  interrompu: "L'enregistrement s'est arrêté.",
  coupe: "Texte coupé à 300 caractères.",
  panne: "La dictée n'a pas abouti, écrivez au clavier.",
});

const DUREE_MAX_SEC = 60;
const DECOMPTE_DES_SEC = 50;
const OCTETS_MAX = 900_000;
/** Un iPhone enregistre sinon à près d'1 Mo par minute, la limite d'une action serveur. */
const DEBIT = 32_000;

export type EtatMicro = { phase: "repos" | "ecoute" | "interrompu" | "ecriture"; message: string; reste?: number };

export interface PortsMicro {
  micro: () => Promise<MediaStream>;
  enregistreur: (flux: MediaStream, options: MediaRecorderOptions) => MediaRecorder;
  horloge: () => number;
  /** Appelle `f` chaque seconde ; rend de quoi arrêter. */
  chaqueSeconde: (f: () => void) => () => void;
  transcrire: (son: Blob, dureeSec: number) => Promise<Resultat<ResultatDictee>>;
  onTexte: (texte: string) => void;
  onEtat: (etat: EtatMicro) => void;
}

export function controleurDictee(p: PortsMicro) {
  let phase: EtatMicro["phase"] = "repos";
  let enregistreur: MediaRecorder | null = null;
  let flux: MediaStream | null = null;
  let arreterTic: (() => void) | null = null;
  let morceaux: Blob[] = [];
  let debut = 0;
  let duree = 0;
  let voulu = false;
  /** Change à chaque annulation : une réponse d'avant n'est plus écoutée. */
  let tour = 0;

  const dire = (nouvelle: EtatMicro["phase"], message = "", reste?: number) => {
    phase = nouvelle;
    p.onEtat({ phase, message, ...(reste !== undefined ? { reste } : {}) });
  };
  const relacher = () => {
    arreterTic?.();
    arreterTic = null;
    flux?.getTracks().forEach((piste) => piste.stop());
    flux = null;
  };

  async function envoyer(): Promise<void> {
    const son = new Blob(morceaux, { type: morceaux[0]?.type });
    morceaux = [];
    if (son.size > OCTETS_MAX) return dire("repos", PHRASES_DICTEE.lourd);
    const mien = tour;
    dire("ecriture", PHRASES_DICTEE.ecriture);
    const r = await p.transcrire(son, duree).catch(() => null);
    if (mien !== tour) return;
    if (!r) return dire("repos", PHRASES_DICTEE.panne);
    if (!r.ok) return dire("repos", r.message);
    const d = r.donnees;
    if (d.etat !== "texte") return dire("repos", PHRASES_DICTEE[d.etat]);
    p.onTexte(d.texte);
    dire("repos", d.coupe ? PHRASES_DICTEE.coupe : "");
  }

  function finir(): void {
    if (phase !== "ecoute" || !enregistreur) return;
    voulu = true;
    enregistreur.stop();
  }

  return {
    async commencer(): Promise<void> {
      if (phase === "ecoute" || phase === "ecriture") return;
      const mien = ++tour;
      morceaux = [];
      voulu = false;
      let obtenu: MediaStream;
      try {
        obtenu = await p.micro();
      } catch {
        return dire("repos", PHRASES_DICTEE.refuse);
      }
      // Annulé (ou page quittée) pendant la demande d'accès : le micro est relâché aussitôt.
      if (mien !== tour) return void obtenu.getTracks().forEach((piste) => piste.stop());
      flux = obtenu;
      let e: MediaRecorder;
      // Format refusé ou micro perdu : on relâche le micro et on le dit.
      const abandonner = () => {
        enregistreur = null;
        relacher();
        dire("repos", PHRASES_DICTEE.panne);
      };
      try {
        e = p.enregistreur(obtenu, { audioBitsPerSecond: DEBIT });
      } catch {
        return abandonner();
      }
      enregistreur = e;
      e.ondataavailable = (ev) => {
        if (mien === tour && ev.data.size) morceaux.push(ev.data);
      };
      e.onstop = () => {
        if (mien !== tour) return;
        duree = Math.min(DUREE_MAX_SEC, Math.max(1, Math.round((p.horloge() - debut) / 1000)));
        relacher();
        // Arrêté sans qu'on l'ait demandé (téléphone en veille) : la personne décide.
        if (!voulu) return dire("interrompu", PHRASES_DICTEE.interrompu);
        void envoyer();
      };
      try {
        e.start();
      } catch {
        return abandonner();
      }
      debut = p.horloge();
      dire("ecoute", PHRASES_DICTEE.ecoute);
      arreterTic = p.chaqueSeconde(() => {
        const passe = Math.round((p.horloge() - debut) / 1000);
        if (passe >= DUREE_MAX_SEC) return finir();
        if (passe >= DECOMPTE_DES_SEC) dire("ecoute", PHRASES_DICTEE.ecoute, DUREE_MAX_SEC - passe);
      });
    },
    finir,
    /** Après une interruption : envoyer ce qui est déjà enregistré. */
    envoyer(): void {
      if (phase === "interrompu") void envoyer();
    },
    annuler(): void {
      tour++;
      const e = enregistreur;
      enregistreur = null;
      morceaux = [];
      if (e && e.state !== "inactive") e.stop();
      relacher();
      dire("repos");
    },
  };
}

const CLASSE_BOUTON = "min-h-11 rounded-2xl border border-[#2A2520]/20 bg-[#FAF8F3] px-3.5 text-[15px] font-semibold text-[#14100E] hover:border-[#2A2520] disabled:opacity-50";

export function MicroMaison(p: { onTexte: (t: string) => void; transcrire: (son: Blob, dureeSec: number) => Promise<Resultat<ResultatDictee>>; disabled?: boolean }) {
  const [etat, setEtat] = useState<EtatMicro>({ phase: "repos", message: "" });
  const props = useRef(p);
  useEffect(() => {
    props.current = p;
  });
  const controleur = useRef<ReturnType<typeof controleurDictee> | null>(null);
  const obtenir = () =>
    (controleur.current ??= controleurDictee({
      micro: () => navigator.mediaDevices.getUserMedia({ audio: true }),
      enregistreur: (flux, options) => new MediaRecorder(flux, options),
      horloge: () => Date.now(),
      chaqueSeconde: (f) => {
        const id = setInterval(f, 1000);
        return () => clearInterval(id);
      },
      transcrire: (son, dureeSec) => props.current.transcrire(son, dureeSec),
      onTexte: (t) => props.current.onTexte(t),
      onEtat: setEtat,
    }));
  // Page fermée ou composant retiré : le micro du téléphone est relâché.
  useEffect(() => {
    const quitter = () => controleur.current?.annuler();
    window.addEventListener("pagehide", quitter);
    return () => {
      window.removeEventListener("pagehide", quitter);
      quitter();
    };
  }, []);

  const ecoute = etat.phase === "ecoute";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {etat.phase === "interrompu" ? (
        <button type="button" className={CLASSE_BOUTON} onClick={() => obtenir().envoyer()}>
          Envoyer ce qui est enregistré
        </button>
      ) : (
        <button
          type="button"
          className={CLASSE_BOUTON}
          aria-label={ecoute ? "Terminer la dictée" : "Dicter"}
          disabled={p.disabled || etat.phase === "ecriture"}
          onClick={() => (ecoute ? obtenir().finir() : void obtenir().commencer())}
        >
          {ecoute ? "Terminer" : "Dicter"}
        </button>
      )}
      {(ecoute || etat.phase === "interrompu") && (
        <button type="button" className={CLASSE_BOUTON} onClick={() => obtenir().annuler()}>
          Annuler
        </button>
      )}
      <p role="status" aria-live="polite" className="text-sm text-[#2A2520]">
        {etat.message}
        {etat.reste !== undefined ? ` · encore ${etat.reste} s` : ""}
      </p>
    </div>
  );
}
