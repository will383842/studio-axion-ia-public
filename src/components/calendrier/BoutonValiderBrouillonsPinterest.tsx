"use client";

/**
 * Bouton « Valider les brouillons Pinterest (7 prochains jours) ».
 *
 * Petit geste du fondateur : un clic appelle l'action serveur fournie par l'hôte (jamais un appel réseau direct depuis
 * le navigateur), puis affiche un compte rendu en français simple : « N épingles validées, M laissées (raison) ».
 * L'envoi chez Zernio n'est pas fait ici : il reste le travail des tours existants.
 */
import { useRef, useState } from "react";
import type { ResultatValidationBrouillonsPinterest } from "@/app/(studio)/calendrier/actions/valider-brouillons-pinterest";

export interface PropsBoutonValiderBrouillonsPinterest {
  /** Fournie par l'hôte (action serveur). Aucun appel direct depuis le navigateur. */
  valider: () => Promise<ResultatValidationBrouillonsPinterest>;
}

const BOUTON = "inline-flex min-h-[44px] max-w-full items-center justify-center rounded-lg border border-trait-fort bg-surface-1 px-4 text-sm font-bold text-texte hover:bg-surface-2 disabled:opacity-60";
export const PHRASE_PANNE_VALIDATION = "La validation n'a pas pu être faite. Réessayez dans un instant.";

/** « N épingles validées, M laissées (raison). » — les raisons identiques ne sont écrites qu'une fois. */
export function phraseValidation(r: ResultatValidationBrouillonsPinterest): string {
  const n = r.validees;
  const m = r.laissees.length;
  const debut = `${n} ${n > 1 ? "épingles validées" : "épingle validée"}, ${m} ${m > 1 ? "laissées" : "laissée"}`;
  const raisons = [...new Set(r.laissees.map((l) => l.raison.trim().replace(/\.$/, "")).filter(Boolean))];
  return raisons.length ? `${debut} (${raisons.join(" ; ")}).` : `${debut}.`;
}

export function BoutonValiderBrouillonsPinterest({ valider }: PropsBoutonValiderBrouillonsPinterest) {
  const [enCours, setEnCours] = useState(false);
  // Garde synchrone : deux clics rapides arrivent avant que l'état se mette à jour.
  const occupe = useRef(false);
  const [message, setMessage] = useState<string | null>(null);

  async function demander() {
    if (occupe.current) return;
    occupe.current = true;
    setEnCours(true);
    setMessage(null);
    try {
      setMessage(phraseValidation(await valider()));
    } catch {
      setMessage(PHRASE_PANNE_VALIDATION);
    } finally {
      occupe.current = false;
      setEnCours(false);
    }
  }

  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      <button type="button" className={BOUTON} disabled={enCours} aria-busy={enCours} onClick={() => void demander()}>
        {enCours ? "Validation en cours…" : "Valider les brouillons Pinterest (7 prochains jours)"}
      </button>
      {message && (
        <p role="status" className="text-sm text-texte-doux">
          {message}
        </p>
      )}
    </div>
  );
}
