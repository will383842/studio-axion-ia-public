"use client";

import { useState } from "react";
import type { ResultatEssaiRetouche } from "@/app/(studio)/retouche-prise/essai/actions";
import { demanderEssaiRetoucheAction } from "@/app/(studio)/retouche-prise/essai/actions";
import { Bouton } from "@/components/ui/Bouton";
import { LecteurVideo } from "@/components/ui/LecteurVideo";

/** Une prise proposée à l'essai : son identifiant de fichier (jamais la clé de stockage) et son nom. */
export interface PriseEssai {
  id: string;
  nom: string;
}

type Reponse = { priseId: string; resultat: ResultatEssaiRetouche } | null;
type Erreur = { priseId: string; message: string } | null;

/**
 * P-12B pièce B : « Tester la retouche » sur une prise. Rien ne part avant un clic.
 * « Retouche en cours » + « Actualiser » (aucune minuterie) ; prêt : lecteurs « Avant » et « Après » ; échec : la
 * phrase du service. L'essai reste ÉTEINT dans la chaîne existante : ce composant ne fait que demander l'état.
 */
export function EssaiRetouche({ prises }: { prises: PriseEssai[] }) {
  const [reponse, setReponse] = useState<Reponse>(null);
  const [erreur, setErreur] = useState<Erreur>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  async function demander(priseId: string) {
    setEnCours(priseId);
    setErreur(null);
    // Un essai d'une autre prise ne reste pas affiché pendant la demande.
    setReponse((r) => (r && r.priseId !== priseId ? null : r));
    try {
      const r = await demanderEssaiRetoucheAction(priseId);
      if (r.ok) setReponse({ priseId, resultat: r.donnees });
      else {
        setReponse(null);
        setErreur({ priseId, message: r.message });
      }
    } catch {
      setReponse(null);
      setErreur({ priseId, message: "L'essai de retouche n'a pas pu être lancé. Réessayez." });
    } finally {
      setEnCours(null);
    }
  }

  return (
    <ul className="flex flex-col gap-3">
      {prises.map((prise) => {
        const resultat = reponse?.priseId === prise.id ? reponse.resultat : null;
        const messageErreur = erreur?.priseId === prise.id ? erreur.message : null;
        const occupe = enCours === prise.id;
        return (
          <li key={prise.id} className="rounded-2xl border border-trait bg-surface-1 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-semibold text-texte">{prise.nom}</p>
              <Bouton variante="secondaire" onClick={() => demander(prise.id)} disabled={occupe} chargement={occupe}>
                Tester
              </Bouton>
            </div>

            {resultat?.etat === "en_cours" && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-trait p-3">
                <p className="text-sm text-texte-doux">Retouche en cours</p>
                <Bouton variante="contour" onClick={() => demander(prise.id)} disabled={occupe}>
                  Actualiser
                </Bouton>
              </div>
            )}

            {resultat?.etat === "pret" && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm font-semibold text-texte">Avant</p>
                  <LecteurVideo src={resultat.avantUrl} titre="Avant" />
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-texte">Après</p>
                  <LecteurVideo src={resultat.apresUrl} titre="Après" />
                </div>
              </div>
            )}

            {resultat?.etat === "echec" && <p className="mt-4 text-sm text-brique">{resultat.message}</p>}
            {messageErreur && <p className="mt-4 text-sm text-brique">{messageErreur}</p>}
          </li>
        );
      })}
    </ul>
  );
}
