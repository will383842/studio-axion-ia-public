"use client";

/** X-19c, étape 6 : le carnet branché sur ses quatre actions. Après l'envoi, la page se rafraîchit et descend au fil. */
import { useRouter } from "next/navigation";
import { ajouterRemarqueAction, envoyerRemarquesAction, modifierRemarqueAction, retirerRemarqueAction } from "@/app/(studio)/videos/actions-remarques-facecam";
import type { Id } from "@/domaine/types";
import type { VueRemarque } from "@/services/remarques-facecam";
import { CarnetRetours } from "./CarnetRetours";

/** Posé par la page autour du fil du monteur. */
export const ANCRE_FIL = "fil-monteur";

export function CarnetRetoursLie({ videoId, versionId, remarques, possible, dictee }: { videoId: Id; versionId: Id; remarques: VueRemarque[]; possible: boolean; dictee: boolean }) {
  const router = useRouter();
  return (
    <CarnetRetours
      videoId={videoId}
      versionId={versionId}
      remarques={remarques}
      possible={possible}
      dictee={dictee}
      ajouter={(x) => ajouterRemarqueAction(videoId, x)}
      modifier={(id, texte) => modifierRemarqueAction(videoId, id, texte)}
      retirer={(id) => retirerRemarqueAction(videoId, id)}
      envoyerRemarques={(ids) => envoyerRemarquesAction(videoId, ids)}
      onEnvoyee={() => {
        router.refresh();
        document.getElementById(ANCRE_FIL)?.scrollIntoView({ block: "nearest" });
      }}
    />
  );
}
