"use client";

/** X-33 : `CarteOuverture` branchée sur ses actions. « Écouter » déplace le lecteur de la page. */
import { useState } from "react";
import { choisirOuvertureAction, proposerOuverturesAction } from "@/app/(studio)/videos/actions-ouverture-facecam";
import type { Resultat } from "@/services/_commun";
import type { VueOuvertures } from "@/services/ouverture-facecam";
import { CarteOuverture } from "./CarteOuverture";
import { resultatDe } from "./resultat-ecran";

export function CarteOuvertureLiee({ videoId, initiale }: { videoId: string; initiale: VueOuvertures }) {
  const [vue, setVue] = useState(initiale);
  const [enRecherche, setEnRecherche] = useState(false);
  const [erreur, setErreur] = useState<string>();

  async function agir(appel: () => Promise<Resultat<VueOuvertures>>, recherche: boolean) {
    setErreur(undefined);
    setEnRecherche(recherche);
    const r = await resultatDe(appel);
    setEnRecherche(false);
    if ("erreur" in r) setErreur(r.erreur);
    else setVue(r.donnees);
  }

  return (
    <CarteOuverture
      vue={vue}
      enRecherche={enRecherche}
      erreur={erreur}
      onChercher={() => void agir(() => proposerOuverturesAction(videoId), true)}
      onChoisir={(id) => void agir(() => choisirOuvertureAction(videoId, id), false)}
      onEcouter={(sec) => {
        const lecteur = document.querySelector("video");
        if (!lecteur) return;
        lecteur.currentTime = sec;
        void lecteur.play();
      }}
    />
  );
}
