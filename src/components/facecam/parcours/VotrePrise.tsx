"use client";

/**
 * Encart « Votre prise » (X-10) : tous les soucis de la prise au même endroit, deux boutons au plus.
 * Sans réponse, la vidéo se fait quand même (sauf un arrêt du montage). Aucun constat : rien n'est rendu.
 */
import { useRef, useState } from "react";
import { trierConstats, type ConstatPrise } from "@/domaine/facecam-constats";

export type GestePrise = ConstatPrise["gestes"][number];
export type IssueGeste = { ok: boolean; message?: string };

const BOUTON =
  "inline-flex items-center justify-center rounded-full px-5 text-base font-semibold disabled:opacity-60 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";

/** Les boutons d'un écran de la prise : grisés pendant l'action, erreur dite, jamais deux départs. */
export function BoutonsPrise({ gestes, faire }: { gestes: readonly GestePrise[]; faire: (geste: GestePrise) => Promise<IssueGeste> }) {
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState<{ geste: GestePrise; message: string } | null>(null);
  // La référence bloque un second clic avant même le nouveau rendu.
  const parti = useRef(false);

  async function lancer(geste: GestePrise) {
    if (parti.current) return;
    parti.current = true;
    setEnCours(true);
    setEchec(null);
    const pasAbouti = "L'action n'a pas abouti.";
    try {
      const r = await faire(geste);
      if (!r.ok) setEchec({ geste, message: r.message || pasAbouti });
    } catch {
      setEchec({ geste, message: pasAbouti });
    } finally {
      parti.current = false;
      setEnCours(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {gestes.slice(0, 2).map((g, i) => (
          <button
            key={g.id}
            type="button"
            disabled={enCours}
            onClick={() => void lancer(g)}
            className={`${BOUTON} ${i === 0 ? "min-h-14 bg-charte-orange text-sur-orange" : "min-h-11 border border-charte-noir text-charte-noir"}`}
          >
            {g.libelle}
          </button>
        ))}
      </div>
      {echec && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-brique">
          <p>{echec.message}</p>
          <button type="button" disabled={enCours} onClick={() => void lancer(echec.geste)} className={`${BOUTON} min-h-11 border border-brique text-brique`}>
            Réessayer
          </button>
        </div>
      )}
    </div>
  );
}

/** `onGeste` absent (action pas encore branchée) : les messages sont dits, sans bouton muet. */
export function VotrePrise({ constats, onGeste }: { constats: readonly ConstatPrise[]; onGeste?: (geste: GestePrise, constat: ConstatPrise) => Promise<IssueGeste> }) {
  if (!constats.length) return null;
  const ranges = trierConstats(constats);
  const premier = ranges.find((c) => c.gestes.length > 0);
  return (
    <aside aria-label="Votre prise" className="space-y-3 rounded-2xl border border-ambre bg-charte-ivoire p-4 text-charte-noir">
      <h2 className="text-base font-semibold">Votre prise</h2>
      <ul className="space-y-2 text-base">
        {ranges.map((c) => (
          <li key={c.id}>{c.message}</li>
        ))}
      </ul>
      {onGeste && premier && <BoutonsPrise gestes={premier.gestes} faire={(g) => onGeste(g, premier)} />}
      {!ranges.some((c) => c.source === "arret") && <p className="text-sm">Sans réponse, votre vidéo se fait quand même.</p>}
    </aside>
  );
}
