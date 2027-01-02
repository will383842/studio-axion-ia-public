"use client";

/** X-34 : `CarteRegles` branchée sur ses actions. « Réessayer » relit les règles, sans rien écrire. */
import { useState } from "react";
import { proposerReglesAction, repondreRegleAction } from "@/app/(studio)/videos/actions-apprentissage-facecam";
import type { VueRegles } from "@/services/apprentissage-facecam";
import type { Resultat } from "@/services/_commun";
import { CarteRegles } from "./CarteRegles";
import { resultatDe } from "./resultat-ecran";

export function CarteReglesLiee({ videoId, initiale }: { videoId: string; initiale: VueRegles }) {
  const [vue, setVue] = useState(initiale);
  const [retenu, setRetenu] = useState(false);
  const [erreur, setErreur] = useState<string>();

  async function agir(appel: () => Promise<Resultat<VueRegles>>, oui: boolean) {
    setErreur(undefined);
    const r = await resultatDe(appel);
    if ("erreur" in r) return setErreur(r.erreur);
    setVue(r.donnees);
    setRetenu(oui);
  }

  return (
    <CarteRegles
      proposees={vue.proposees}
      retenu={retenu}
      erreur={erreur}
      onRepondre={(id, reponse) => void agir(() => repondreRegleAction(videoId, id, reponse, vue.numeroDuStyle), reponse === "oui")}
      onReessayer={() => void agir(() => proposerReglesAction(videoId), false)}
    />
  );
}
