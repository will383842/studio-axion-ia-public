"use client";

import { useId, useState } from "react";
import { Bouton } from "@/components/ui/Bouton";
import type { IdReseau } from "@/domaine/types";
import { AjouterEntreeProposant } from "./AjouterEntreeProposant";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";


/**
 * Ajout d'un créneau dans la vue Jour : bouton « + Ajouter ce jour-là » puis le formulaire, où les réseaux se cochent (celui de `?ajout=` est déjà coché).
 * Le créneau naît « Proposée » : rien ne part d'ici. Le bouton n'est pas orange plein (un seul principal par écran).
 */
export function AjouterDuJour({ jour, aujourdhui, reseaux, comptes, ajout }: { jour: string; aujourdhui: string; reseaux: IdReseau[]; comptes: Partial<Record<IdReseau, string>>; ajout?: string }) {
  const demande = reseaux.find((r) => r === ajout);
  // `?ajout=<réseau>` : le formulaire s'ouvre tout de suite, le réseau déjà coché.
  const [ouvert, setOuvert] = useState(Boolean(demande));
  const idZone = useId();
  if (jour < aujourdhui || reseaux.length === 0) return null;
  const reseau = demande ?? reseaux[0];
  return (
    <section aria-label="Ajouter un créneau" className="mt-4">
      <Bouton type="button" variante="contour" taille="lg" aria-expanded={ouvert} aria-controls={idZone} onClick={() => setOuvert((o) => !o)}>
        + Ajouter ce jour-là
      </Bouton>
      {ouvert && (
        <div id={idZone} className="mt-3">
          <AjouterEntreeProposant jour={jour} compteCible={comptes[reseau] ?? COMPTE_PAR_DEFAUT} reseau={reseau} />
        </div>
      )}
    </section>
  );
}
