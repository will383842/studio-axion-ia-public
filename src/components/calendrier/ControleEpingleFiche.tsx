"use client";

/**
 * Verdict du contrôle avant départ, dans la fiche d'une épingle Pinterest. Calculé UNIQUEMENT à l'ouverture de la fiche
 * (jamais en masse sur la grille) ; la réponse d'une fiche refermée ou changée est ignorée. Lecture seule : rien n'est
 * écrit ni envoyé. Chaque ligne porte un mot (« Prête », « À corriger », « Bloquant », « Avertissement ») : jamais la
 * couleur seule. Zone annoncée poliment aux lecteurs d'écran (role="status").
 */
import { useEffect, useState, type ReactNode } from "react";
import { controlerEpingleFicheAction } from "@/app/(studio)/calendrier/actions/controle-epingle";
import type { ResultatControleDepart } from "@/domaine/epingles/controle-avant-depart";

type Etat = { genre: "chargement" } | { genre: "verdict"; r: ResultatControleDepart } | { genre: "indisponible" } | { genre: "rien" };

export function ControleEpingleFiche({ creneauId }: { creneauId: string }): ReactNode {
  // L'état porte l'identifiant de la fiche qui l'a produit : une fiche changée SANS remontage retombe sur « chargement » (jamais le verdict de la précédente).
  const [brut, setEtat] = useState<{ id: string; etat: Etat }>({ id: creneauId, etat: { genre: "chargement" } });
  const etat: Etat = brut.id === creneauId ? brut.etat : { genre: "chargement" };
  useEffect(() => {
    let vivant = true;
    controlerEpingleFicheAction(creneauId)
      .then((x) => { if (vivant) setEtat({ id: creneauId, etat: !x.ok ? { genre: "indisponible" } : x.donnees ? { genre: "verdict", r: x.donnees } : { genre: "rien" } }); })
      .catch(() => { if (vivant) setEtat({ id: creneauId, etat: { genre: "indisponible" } }); });
    return () => { vivant = false; };
  }, [creneauId]);

  if (etat.genre === "rien") return null;
  return (
    <section aria-label="Contrôle avant départ" className="my-2 text-sm">
      <div role="status" aria-live="polite" className="flex flex-col gap-1">
        {etat.genre === "chargement" && <p className="text-texte-doux">Contrôle en cours…</p>}
        {etat.genre === "indisponible" && <p className="rounded-champ border border-ambre bg-ambre-doux px-3 py-2 text-ambre">Contrôle indisponible pour le moment. Rouvrez la fiche pour réessayer.</p>}
        {etat.genre === "verdict" && <Verdict r={etat.r} />}
      </div>
    </section>
  );
}

function Verdict({ r }: { r: ResultatControleDepart }): ReactNode {
  if (r.bloquants.length > 0) {
    return (
      <div className="flex flex-col gap-1 rounded-champ border border-brique bg-brique-doux px-3 py-2 text-brique">
        <p><span aria-hidden>⛔ </span><strong>À corriger</strong> : l&apos;épingle ne partira pas tant que ces points ne sont pas réglés.</p>
        <ul className="flex flex-col gap-1">
          {r.bloquants.map((c) => <li key={`b${c.regle}${c.message}`}><strong>Bloquant</strong> (règle {c.regle}) : {c.message}</li>)}
        </ul>
        {r.avertissements.length > 0 && (
          <ul className="flex flex-col gap-1">
            {r.avertissements.map((c) => <li key={`a${c.regle}${c.message}`}><strong>Avertissement</strong> (règle {c.regle}) : {c.message}</li>)}
          </ul>
        )}
      </div>
    );
  }
  if (r.avertissements.length > 0) {
    return (
      <div className="flex flex-col gap-1 rounded-champ border border-ambre bg-ambre-doux px-3 py-2 text-ambre">
        <p><span aria-hidden>✓ </span><strong>Prête</strong> : elle peut partir, avec des points à regarder.</p>
        <ul className="flex flex-col gap-1">
          {r.avertissements.map((c) => <li key={`a${c.regle}${c.message}`}><strong>Avertissement</strong> (règle {c.regle}) : {c.message}</li>)}
        </ul>
      </div>
    );
  }
  return <p className="rounded-champ border border-sauge bg-sauge-doux px-3 py-2 text-sauge"><span aria-hidden>✓ </span><strong>Prête</strong> : le contrôle avant départ ne relève rien.</p>;
}
