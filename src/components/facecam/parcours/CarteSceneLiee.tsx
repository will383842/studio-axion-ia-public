"use client";

/** D-16c : `CarteScene` branchée sur ses actions. Rien ne part sans un clic. */
import { useState } from "react";
import { proposerSceneAction, repondreSceneAction } from "@/app/(studio)/face-camera/actions-scene";
import type { VueScene } from "@/moteurs/montage-facecam/monteur/ordres-scene";
import { CarteScene } from "./CarteScene";
import { resultatDe } from "./resultat-ecran";

export function CarteSceneLiee({ videoId, initiale }: { videoId: string; initiale: VueScene }) {
  const [vue, setVue] = useState(initiale);
  const [enRecherche, setEnRecherche] = useState(false);
  const [enReponse, setEnReponse] = useState(false);
  const [erreur, setErreur] = useState<string>();
  const [phrase, setPhrase] = useState<string>();

  async function proposer() {
    setErreur(undefined);
    setPhrase(undefined);
    setEnRecherche(true);
    const r = await resultatDe(() => proposerSceneAction(videoId));
    setEnRecherche(false);
    if ("erreur" in r) setErreur(r.erreur);
    else setVue(r.donnees);
  }

  async function repondre(sceneId: string, reponse: "oui" | "non") {
    setErreur(undefined);
    setPhrase(undefined);
    setEnReponse(true);
    const r = await resultatDe(() => repondreSceneAction(videoId, sceneId, reponse));
    setEnReponse(false);
    if ("erreur" in r) return setErreur(r.erreur);
    setVue(r.donnees.vue);
    setPhrase(r.donnees.phrase);
  }

  return (
    <>
      <CarteScene vue={vue} enRecherche={enRecherche} enReponse={enReponse} erreur={erreur} onProposer={() => void proposer()} onRepondre={(id, r) => void repondre(id, r)} onRetirer={() => void (vue.id && repondre(vue.id, "non"))} />
      {phrase && (
        <p role="status" className="text-sm font-semibold text-(--charte-noir)">
          {phrase}
        </p>
      )}
    </>
  );
}
