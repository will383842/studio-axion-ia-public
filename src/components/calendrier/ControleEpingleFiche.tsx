"use client";

/**
 * Contrôle avant départ, dans la fiche de l'épingle : les raisons bloquantes en rouge (l'épingle ne part pas), les
 * avertissements en orange (elle part). Chaque ligne commence par un signe et le mot « Bloquant » ou « Avertissement » :
 * jamais la couleur seule. Lecture seule ; une panne de lecture n'affiche rien.
 */
import { useEffect, useState, type ReactNode } from "react";
import { controlerEpingleFicheAction } from "@/app/(studio)/calendrier/actions/controle-epingle";
import type { ResultatControleDepart } from "@/domaine/epingles/controle-avant-depart";

export function ControleEpingleFiche({ creneauId }: { creneauId: string }): ReactNode {
  const [r, setR] = useState<ResultatControleDepart | null>(null);
  useEffect(() => {
    let vivant = true;
    setR(null);
    controlerEpingleFicheAction(creneauId).then((x) => { if (vivant && x.ok) setR(x.donnees); }).catch(() => undefined);
    return () => { vivant = false; };
  }, [creneauId]);
  if (!r || (r.bloquants.length === 0 && r.avertissements.length === 0)) return null;
  return (
    <section aria-label="Contrôle avant départ" className="my-2 flex flex-col gap-1 text-sm">
      {r.bloquants.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 rounded-champ border border-brique bg-surface-2 px-3 py-2 text-brique">
          {r.bloquants.map((c) => <li key={`b${c.regle}${c.message}`}><span aria-hidden>⛔ </span><strong>Bloquant</strong> (règle {c.regle}) : {c.message}</li>)}
        </ul>
      )}
      {r.avertissements.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-champ border border-orange/30 bg-orange-doux px-3 py-2 text-orange-vif">
          {r.avertissements.map((c) => <li key={`a${c.regle}${c.message}`}><span aria-hidden>⚠ </span><strong>Avertissement</strong> (règle {c.regle}) : {c.message}</li>)}
        </ul>
      )}
    </section>
  );
}
