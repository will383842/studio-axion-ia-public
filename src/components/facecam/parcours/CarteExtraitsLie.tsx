"use client";

/** X-38 : `CarteExtraits` branchée sur ses actions. « Écouter » déplace le lecteur de la page. */
import { useState } from "react";
import { creerExtraitsAction, proposerExtraitsAction } from "@/app/(studio)/face-camera/actions-extraits";
import { allerAuTemps } from "@/components/videos/tempsLecture";
import type { VueExtraits } from "@/services/extraits-facecam";
import { CarteExtraits } from "./CarteExtraits";
import { resultatDe } from "./resultat-ecran";

export function CarteExtraitsLie({ videoId, initiale }: { videoId: string; initiale: VueExtraits }) {
  const [vue, setVue] = useState(initiale);
  const [enRecherche, setEnRecherche] = useState(false);
  const [enCreation, setEnCreation] = useState(false);
  const [erreur, setErreur] = useState<string>();
  const [echecs, setEchecs] = useState<string[]>([]);

  async function chercher() {
    setErreur(undefined);
    setEnRecherche(true);
    const r = await resultatDe(() => proposerExtraitsAction(videoId));
    setEnRecherche(false);
    if ("erreur" in r) setErreur(r.erreur);
    else setVue(r.donnees);
  }

  async function creer(ids: string[]) {
    setErreur(undefined);
    setEchecs([]);
    setEnCreation(true);
    const r = await resultatDe(() => creerExtraitsAction(videoId, ids));
    setEnCreation(false);
    if ("erreur" in r) return setErreur(r.erreur);
    setVue(r.donnees.vue);
    setEchecs(r.donnees.echecs);
  }

  return (
    <>
      <CarteExtraits vue={vue} enRecherche={enRecherche} enCreation={enCreation} erreur={erreur} onChercher={() => void chercher()} onCreer={(ids) => void creer(ids)} onEcouter={allerAuTemps} />
      {echecs.map((phrase, i) => (
        <p key={i} role="alert" className="text-sm font-semibold text-(--charte-noir)">
          {phrase}
        </p>
      ))}
    </>
  );
}
