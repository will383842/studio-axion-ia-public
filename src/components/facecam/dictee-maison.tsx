"use client";

/** X-19a et D-25 : ce que le serveur permet (lu à l'arrivée), et le micro maison branché sur sa transcription. */
import { useEffect, useState } from "react";
import { etatChatAction } from "@/app/(studio)/face-camera/actions-chat";
import { transcrireRemarqueAction } from "@/app/(studio)/videos/actions-facecam";
import { MicroMaison } from "./parcours/MicroMaison";

type EtatChat = Extract<Awaited<ReturnType<typeof etatChatAction>>, { ok: true }>["donnees"];
const AUCUN: EtatChat = { dictee: false, confirmation: false };

/** Tant que le serveur n'a pas répondu, ou s'il ne répond pas : ni micro ni confirmation. */
export function useEtatChat(videoId?: string) {
  const [etat, setEtat] = useState(AUCUN);
  useEffect(() => {
    let parti = false;
    void (async () => {
      const r = await etatChatAction(videoId).catch(() => null);
      if (!parti && r?.ok) setEtat(r.donnees);
    })();
    return () => {
      parti = true;
    };
  }, [videoId]);
  return etat;
}

/** Le texte dicté s'ajoute à ce qui est écrit, jamais à la place. */
export const ajouterTexte = (ecrit: string, dicte: string) => (ecrit.trim() ? `${ecrit.trimEnd()} ${dicte}` : dicte);

export function DicteeMaison({ videoId, onTexte, disabled }: { videoId?: string; onTexte: (texte: string) => void; disabled?: boolean }) {
  return (
    <MicroMaison
      disabled={disabled}
      onTexte={onTexte}
      transcrire={(son, dureeSec) => {
        const donnees = new FormData();
        donnees.set("son", son);
        donnees.set("dureeSec", String(dureeSec));
        if (videoId) donnees.set("videoId", videoId);
        return transcrireRemarqueAction(donnees);
      }}
    />
  );
}
