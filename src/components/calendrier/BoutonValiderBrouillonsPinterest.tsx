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
  /** Brouillons Pinterest des 7 prochains jours. 0 : le bouton n'est pas montré. Absent : bouton montré, sans nombre. */
  nombre?: number;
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

/** « Valider 12 épingles en brouillon » ; sans nombre connu, le libellé d'origine. */
export const libelleValidation = (nombre?: number): string => (nombre === undefined ? "Valider les brouillons Pinterest (7 prochains jours)" : `Valider ${nombre} ${nombre > 1 ? "épingles" : "épingle"} en brouillon`);

export function BoutonValiderBrouillonsPinterest({ valider, nombre }: PropsBoutonValiderBrouillonsPinterest) {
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

  // Rien à valider et aucun compte rendu à montrer : pas de bouton.
  if (nombre === 0 && !message && !enCours) return null;
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      <button type="button" className={BOUTON} disabled={enCours} aria-busy={enCours} onClick={() => void demander()}>
        {enCours ? "Validation en cours…" : libelleValidation(nombre)}
      </button>
      {message && (
        <p role="status" className="text-sm text-texte-doux">
          {message}
        </p>
      )}
    </div>
  );
}
