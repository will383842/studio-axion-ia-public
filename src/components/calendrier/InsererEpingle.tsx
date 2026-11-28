"use client";

/**
 * I1c · « Insérer ce jour-là et pousser les suivantes » sur une épingle Pinterest du plan du jour.
 * Même anti double clic que « Décaler » (I1b) : la clé du formulaire ne change qu'après un succès, donc une
 * relance après un échec termine l'insertion commencée. Le composant n'appelle que l'action serveur.
 */
import { useRef, useState } from "react";
import { insererEpingleAction } from "@/app/(studio)/calendrier/actions/inserer-epingle";
import type { ResultatInsertionEpingle, SaisieInsertion } from "@/services/epingles/inserer-epingle";

const BOUTON = "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-trait-fort bg-surface-1 px-3 text-sm font-bold text-texte hover:border-accent";
const CHAMP = "min-h-[44px] rounded-lg border border-trait-fort bg-fond px-2";

export function InsererEpingle({ id, jourActuel }: { id: string; jourActuel: string }) {
  const cle = useRef(crypto.randomUUID());
  const [jour, setJour] = useState(jourActuel);
  const [raison, setRaison] = useState("Insérée au milieu du calendrier");
  const [enCours, setEnCours] = useState(false);
  const [retour, setRetour] = useState<ResultatInsertionEpingle | null>(null);

  async function envoyer() {
    if (enCours) return;
    setEnCours(true);
    try {
      const saisie: SaisieInsertion = { id, jour, raison, cle: cle.current };
      const r = await insererEpingleAction(saisie);
      setRetour(r);
      if (r.ok) cle.current = crypto.randomUUID();
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void envoyer(); }} aria-label={`Insérer l'épingle ${id} à une autre date`} className="flex flex-col gap-1 text-sm text-texte">
      <label className="flex flex-col gap-1 text-sm text-texte">
        Jour voulu
        <input type="date" value={jour} onChange={(e) => setJour(e.target.value)} className={CHAMP} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-texte">
        Raison
        <input type="text" value={raison} onChange={(e) => setRaison(e.target.value)} className={CHAMP} />
      </label>
      <button type="submit" disabled={enCours} className={BOUTON}>
        Insérer et pousser les suivantes
      </button>
      <p className="mt-2 text-xs text-texte-doux">
        Les épingles suivantes encore modifiables sont poussées d&apos;un ou plusieurs jours, à la même heure. Celles déjà confiées au diffuseur ne bougent pas.
      </p>
      {retour?.ok === false && <p role="alert" className="text-sm text-texte">{retour.message}</p>}
      {retour?.ok === true && (
        <p role="status" className="text-sm text-texte">
          Insérée le {retour.jour} : {retour.deplaces > 0 ? `${retour.deplaces} épingle(s) déplacée(s).` : "Rien à déplacer."}
        </p>
      )}
    </form>
  );
}
