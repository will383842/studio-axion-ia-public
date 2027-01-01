"use client";

/**
 * La phrase d'état du montage, la file d'attente et les boutons d'un arrêt (X-10). Rien quand l'état de la vidéo suffit.
 * `onGeste` : à ne donner qu'à un seul des deux (cet écran ou « Votre prise ») quand ils sont posés ensemble.
 */
import { useEffect, useState } from "react";
import { LIBELLES_ETAT_FACECAM } from "@/domaine/facecam";
import { constatsDeLaPrise, etatDuTravail, phraseAttente } from "@/domaine/facecam-constats";
import { heurePrete } from "@/domaine/facecam-parcours";
import type { VueTravail } from "@/services/vues";
import { BoutonsPrise, type GestePrise, type IssueGeste } from "./VotrePrise";

export function EtatMontage({
  travail,
  maintenantMs,
  onGeste,
}: {
  travail: Pick<VueTravail, "statut" | "etapes" | "parametres" | "rang" | "debutVers" | "finEstimee">;
  /** Horloge injectée par les essais. */
  maintenantMs?: number;
  onGeste?: (geste: GestePrise) => Promise<IssueGeste>;
}) {
  const [horloge, setHorloge] = useState(() => Date.now());
  // Une page laissée ouverte doit finir par dire « Elle attend depuis N heures ».
  useEffect(() => {
    const minuterie = setInterval(() => setHorloge(Date.now()), 60_000);
    return () => clearInterval(minuterie);
  }, []);
  const maintenant = maintenantMs ?? horloge;
  const etat = etatDuTravail(travail);
  if (!etat) return null;
  const attente = phraseAttente(travail, maintenant);
  const heure = attente ? heurePrete(travail.finEstimee, maintenant) : null;
  const arret = constatsDeLaPrise(travail.parametres).find((c) => c.source === "arret" && c.id === etat);
  return (
    <div className="space-y-2 rounded-2xl bg-charte-ivoire p-4 text-charte-noir">
      <p className="text-base font-semibold">{LIBELLES_ETAT_FACECAM[etat].libelle}</p>
      {attente && <p className="text-sm">{heure ? `${attente} ${heure}.` : attente}</p>}
      {arret && onGeste && <BoutonsPrise gestes={arret.gestes} faire={onGeste} />}
    </div>
  );
}
