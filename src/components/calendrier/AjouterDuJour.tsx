"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Bouton } from "@/components/ui/Bouton";
import type { IdReseau } from "@/domaine/types";
import { AjouterEntreeProposant } from "./AjouterEntreeProposant";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";


/**
 * Ajout d'un créneau dans la vue Jour : bouton « + Ajouter ce jour-là » puis le formulaire, où les réseaux se cochent (celui de `?ajout=` est déjà coché).
 * Le créneau naît « Proposée » : rien ne part d'ici. Le bouton n'est pas orange plein (un seul principal par écran).
 */
export function AjouterDuJour({ jour, aujourdhui, reseaux, comptes, comptesReseau, guides, compte, ajout }: { jour: string; aujourdhui: string; reseaux: IdReseau[]; comptes: Partial<Record<IdReseau, string>>; comptesReseau?: Parameters<typeof AjouterEntreeProposant>[0]["comptesReseau"]; guides?: Parameters<typeof AjouterEntreeProposant>[0]["guides"]; compte?: string; ajout?: string }) {
  const demande = reseaux.find((r) => r === ajout);
  // `?ajout=<réseau>` : le formulaire s'ouvre tout de suite, le réseau déjà coché. Toute autre valeur (`?ajout=1`, inconnue) l'ouvre sans réseau coché.
  const [ouvertMemo, setOuvert] = useState(Boolean(ajout));
  const [ajoutVu, setAjoutVu] = useState(ajout);
  const routeur = useRouter();
  // Le composant reste monté quand `?ajout=` change (clic « + Ajouter », Annuler) : l'état ouvert suit la valeur.
  let ouvert = ouvertMemo;
  if (ajoutVu !== ajout) { setAjoutVu(ajout); setOuvert(Boolean(ajout)); ouvert = Boolean(ajout); }
  const idZone = useId();
  if (jour < aujourdhui || reseaux.length === 0) return null;
  const reseau = demande ?? reseaux[0];
  const fermer = () => {
    setOuvert(false);
    // Retire `ajout` de l'adresse par le routeur Next (sans défilement) : le prochain « + Ajouter » change vraiment la valeur.
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("ajout")) { u.searchParams.delete("ajout"); routeur.replace(u.pathname + u.search + u.hash, { scroll: false }); }
    } catch { /* adresse inchangée */ }
  };
  return (
    <section aria-label="Ajouter un créneau" className="mt-4">
      <Bouton type="button" variante="contour" taille="lg" aria-expanded={ouvert} aria-controls={idZone} onClick={() => setOuvert((o) => !o)}>
        + Ajouter ce jour-là
      </Bouton>
      {ouvert && (
        <div id={idZone} className="mt-3">
          <AjouterEntreeProposant jour={jour} compteCible={comptes[reseau] ?? COMPTE_PAR_DEFAUT} reseau={reseau} comptesReseau={comptesReseau} guides={guides} compteCoche={compte} aucunReseau={!demande} onFermer={fermer} />
        </div>
      )}
    </section>
  );
}
