"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { IdReseau } from "@/domaine/types";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import { AjouterEntreeProposant } from "./AjouterEntreeProposant";

/**
 * « + Ajouter » dans les vues Semaine et Mois : le formulaire s'ouvre au-dessus de la grille, la vue ne change pas.
 * `ajout` = « 1 » (aucun réseau coché) ou un réseau (coché d'avance) ; le jour est modifiable dans le formulaire.
 * « Fermer » (comme Échap ou Annuler) retire `ajout` de l'adresse.
 */
export function PanneauAjout({ jour, reseaux, comptes, comptesReseau, guides, compte, ajout }: { jour: string; reseaux: IdReseau[]; comptes: Partial<Record<IdReseau, string>>; comptesReseau?: Parameters<typeof AjouterEntreeProposant>[0]["comptesReseau"]; guides?: Parameters<typeof AjouterEntreeProposant>[0]["guides"]; compte?: string; ajout?: string }) {
  const routeur = useRouter();
  const titre = useRef<HTMLHeadingElement | null>(null);
  // Le focus va sur le titre à l'ouverture : le clavier et le lecteur d'écran arrivent sur le formulaire.
  useEffect(() => { titre.current?.focus(); }, []);
  if (reseaux.length === 0) return null;
  const demande = reseaux.find((r) => r === ajout);
  const reseau = demande ?? reseaux[0];
  const fermer = () => {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("ajout")) { u.searchParams.delete("ajout"); routeur.replace(u.pathname + u.search + u.hash, { scroll: false }); }
    } catch { /* adresse inchangée */ }
  };
  return (
    <section aria-label="Ajouter une publication" className="mb-4 rounded-xl border border-trait bg-surface-2 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 ref={titre} tabIndex={-1} className="text-base font-extrabold text-texte outline-none">Ajouter une publication</h2>
        <button type="button" data-fermer onClick={fermer} className="inline-flex min-h-11 items-center rounded-lg border border-trait-fort bg-surface-1 px-4 text-sm font-semibold text-texte hover:border-orange">Fermer</button>
      </div>
      <AjouterEntreeProposant jour={jour} compteCible={comptes[reseau] ?? COMPTE_PAR_DEFAUT} reseau={reseau} comptesReseau={comptesReseau} guides={guides} compteCoche={compte} aucunReseau={!demande} onFermer={fermer} />
    </section>
  );
}
