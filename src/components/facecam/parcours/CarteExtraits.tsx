"use client";

/** X-38 : « En tirer des extraits ». Aucune action serveur : l'écran qui la pose décide quoi faire. */
import Link from "next/link";
import { useState } from "react";
import type { VueExtraits } from "@/services/extraits-facecam";

export interface ProprietesCarteExtraits {
  vue: VueExtraits;
  enRecherche?: boolean;
  enCreation?: boolean;
  erreur?: string;
  onChercher: () => void;
  onCreer: (ids: string[]) => void;
  /** Déplace le lecteur au début du passage (temps de la vidéo montée). */
  onEcouter: (debutMonteeSec: number) => void;
}

const BOUTON = "min-h-11 w-full rounded-xl border border-(--charte-noir) bg-(--charte-ivoire) px-4 text-base font-semibold text-(--charte-noir) disabled:opacity-60";
const TEXTE = "text-sm text-(--charte-noir)";

const duree = (sec: number) => `${Math.floor(Math.round(sec) / 60)}:${String(Math.round(sec) % 60).padStart(2, "0")}`;

export const libelleCreer = (n: number) => (n === 0 ? "Cochez les extraits voulus" : `Créer ${n} vidéo${n > 1 ? "s" : ""}`);

export function CarteExtraits({ vue, enRecherche, enCreation, erreur, onChercher, onCreer, onEcouter }: ProprietesCarteExtraits) {
  const [coches, setCoches] = useState<string[]>([]);
  if (vue.etat === "prise-courte") return null;
  const aCreer = vue.etat === "prets" ? vue.propositions.filter((e) => !e.videoId) : [];
  const choisis = aCreer.filter((e) => coches.includes(e.id)).map((e) => e.id);
  const bouton = (libelle: string) => (
    <button type="button" className={BOUTON} onClick={onChercher}>
      {libelle}
    </button>
  );
  const passage = (e: VueExtraits["propositions"][number]) => {
    const cochable = vue.etat === "prets" && !e.videoId;
    return (
      <div key={e.id} className="space-y-1 rounded-xl border border-(--charte-noir) p-3">
        <label className={`flex min-h-11 gap-3 ${TEXTE}`}>
          {cochable && <input type="checkbox" checked={coches.includes(e.id)} onChange={(x) => setCoches(x.target.checked ? [...coches, e.id] : coches.filter((i) => i !== e.id))} />}
          <span>
            <span className="block font-semibold">Durée : {duree(e.dureeMonteeSec)}</span>
            <span className="block">Du début : « {e.debut} »</span>
            <span className="block">À la fin : « {e.fin} »</span>
            <span className="block">{e.raison}</span>
          </span>
        </label>
        {e.videoId && (
          <Link className="inline-block min-h-11 py-3 text-sm text-(--charte-noir) underline" href={`/face-camera/${e.videoId}`}>
            Voir la vidéo créée
          </Link>
        )}
        {vue.etat === "prets" && (
          <button type="button" className={BOUTON} onClick={() => onEcouter(e.debutMonteeSec)}>
            Écouter
          </button>
        )}
      </div>
    );
  };
  const corps = () => {
    if (enRecherche) return <p className={TEXTE}>Recherche en cours…</p>;
    if (erreur)
      return (
        <>
          <p className={TEXTE}>{erreur}</p>
          {bouton("Réessayer")}
        </>
      );
    if (vue.etat === "aucun") return bouton("En tirer des extraits");
    if (vue.etat === "rien-de-clair")
      return (
        <>
          <p className={TEXTE}>Aucun passage ne se comprend assez bien tout seul.</p>
          {bouton("Chercher à nouveau")}
        </>
      );
    if (vue.etat === "perimes")
      return (
        <>
          <p className={TEXTE}>La vidéo a changé depuis cette recherche.</p>
          {vue.propositions.filter((e) => e.videoId).map(passage)}
          {bouton("Chercher à nouveau")}
        </>
      );
    return (
      <>
        {vue.propositions.map(passage)}
        {aCreer.length > 0 && (
          <>
            <button type="button" className={BOUTON} disabled={!choisis.length || enCreation} onClick={() => onCreer(choisis)}>
              {libelleCreer(choisis.length)}
            </button>
            <p className={TEXTE}>Chaque extrait est une vidéo de plus à fabriquer. Votre vidéo ne change pas.</p>
          </>
        )}
      </>
    );
  };
  return (
    <section aria-live="polite" className="space-y-3">
      <h2 className="text-base font-semibold text-(--charte-noir)">Extraits courts</h2>
      {corps()}
    </section>
  );
}
