"use client";

/** X-10, étape 8 : une vidéo sortie sans sous-titres se refait en entier d'un toucher. Rien sinon. */
import { relancerHabillageAction } from "@/app/(studio)/videos/actions-facecam";
import { BRIQUE_SANS_SOUS_TITRES } from "@/moteurs/montage-facecam/arret-clair-brique";
import { BoutonsPrise } from "./VotrePrise";

const GESTES = [{ id: "refaire-montage-complet", libelle: "Refaire le montage complet" }] as const;

export function BoutonMontageComplet({ videoId, sauts }: { videoId: string; sauts?: readonly { brique: string }[] }) {
  if (!sauts?.some((s) => s.brique === BRIQUE_SANS_SOUS_TITRES)) return null;
  return (
    <div className="space-y-2 rounded-2xl bg-charte-ivoire p-4 text-charte-noir">
      <p className="text-sm">Cette vidéo est sortie sans sous-titres.</p>
      <BoutonsPrise gestes={GESTES} faire={() => relancerHabillageAction(videoId)} />
    </div>
  );
}
