"use client";

/** X-33 : « Commencer plus fort ». Aucune action serveur : l'écran qui la pose décide quoi faire. */
import { useId } from "react";
import type { VueOuvertures } from "@/services/ouverture-facecam";

export interface ProprietesCarteOuverture {
  vue: Pick<VueOuvertures, "etat" | "propositions" | "choisie" | "phrase">;
  enRecherche?: boolean;
  erreur?: string;
  onChercher: () => void;
  onChoisir: (id: string | "origine") => void;
  /** Déplace le lecteur au début de la phrase (temps de la vidéo montée). */
  onEcouter: (debutMonteeSec: number) => void;
}

const BOUTON = "min-h-11 w-full rounded-xl border border-(--charte-noir) bg-(--charte-ivoire) px-4 text-base font-semibold text-(--charte-noir)";
const TEXTE = "text-sm text-(--charte-noir)";

const moment = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

export function CarteOuverture({ vue, enRecherche, erreur, onChercher, onChoisir, onEcouter }: ProprietesCarteOuverture) {
  const groupe = useId();
  const choisie = vue.propositions.some((o) => o.id === vue.choisie) ? vue.choisie : "origine";
  const bouton = (libelle: string) => (
    <button type="button" className={BOUTON} onClick={onChercher}>
      {libelle}
    </button>
  );
  const corps = () => {
    if (enRecherche) return <p className={TEXTE}>Recherche en cours…</p>;
    if (erreur)
      return (
        <>
          <p className={TEXTE}>{erreur}</p>
          {bouton("Réessayer")}
        </>
      );
    if (vue.etat === "aucune") return bouton("Chercher une phrase");
    if (vue.etat === "rien-de-mieux") return <p className={TEXTE}>Rien de plus fort que votre début.</p>;
    if (vue.etat === "perimees")
      return (
        <>
          <p className={TEXTE}>La vidéo a changé depuis cette recherche.</p>
          {bouton("Chercher à nouveau")}
        </>
      );
    return (
      <fieldset className="space-y-2">
        <legend className="sr-only">Choisissez le début de la vidéo</legend>
        <label className={`flex min-h-11 items-center gap-3 ${TEXTE}`}>
          <input type="radio" name={groupe} checked={choisie === "origine"} onChange={() => onChoisir("origine")} />
          Garder mon début
        </label>
        {vue.propositions.map((o) => (
          <div key={o.id} className="space-y-1 rounded-xl border border-(--charte-noir) p-3">
            <label className={`flex gap-3 ${TEXTE}`}>
              <input type="radio" name={groupe} checked={choisie === o.id} onChange={() => onChoisir(o.id)} />
              <span>
                <span className="block">« {o.phrase} »</span>
                <span className="block font-semibold">Titre : {o.titre}</span>
                <span className="block">Dite à {moment(o.debutPriseSec)} dans votre prise</span>
              </span>
            </label>
            <button type="button" className={BOUTON} onClick={() => onEcouter(o.debutMonteeSec)}>
              Écouter
            </button>
          </div>
        ))}
      </fieldset>
    );
  };
  return (
    <section aria-live="polite" className="space-y-3">
      <h2 className="text-base font-semibold text-(--charte-noir)">Commencer plus fort</h2>
      {corps()}
      {vue.phrase && <p className={TEXTE}>{vue.phrase}</p>}
    </section>
  );
}
