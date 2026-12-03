"use client";

// Point d'entrée minimal : charge le livre d'un mot par la route /api/guides/livre et l'affiche avec « Valider ».
import { useCallback, useEffect, useState } from "react";
import type { VueGuideMot } from "@/services/guides-fabrique";
import { ApercuLivre, type ResultatValidationLivre } from "./apercu-livre";

const ERREUR = "Le Studio n'a pas pu lire le livre. Réessayez.";

export function ApercuLivreConnecte({ mot, onChange }: { mot: string; onChange?: () => void }) {
  const [vue, setVue] = useState<VueGuideMot | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const [rechargement, setRechargement] = useState(0);
  const charger = useCallback(() => setRechargement((n) => n + 1), []);
  useEffect(() => {
    let actif = true;
    fetch(`/api/guides/livre?mot=${encodeURIComponent(mot)}`, { cache: "no-store" })
      .then((r) => r.json() as Promise<{ ok?: boolean; phrase?: string; vue?: VueGuideMot }>)
      .then((j) => {
        if (!actif) return;
        if (j.ok && j.vue) {
          setVue(j.vue);
          setErreur(null);
        } else setErreur(j.phrase || ERREUR);
      })
      .catch(() => actif && setErreur(ERREUR));
    return () => {
      actif = false;
    };
  }, [mot, rechargement]);

  async function valider(version: number, empreinte: string, toutLu: boolean): Promise<ResultatValidationLivre> {
    const r = await fetch("/api/guides/livre", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mot, version, empreinte, toutLu }) });
    const j = (await r.json()) as Partial<ResultatValidationLivre>;
    if (j.ok) charger();
    return { ok: j.ok === true, phrase: j.phrase || ERREUR };
  }

  if (erreur) return <p role="alert" className="text-sm text-brique">{erreur}</p>;
  if (!vue?.livre) return null;
  return <ApercuLivre key={vue.livre.empreinte} livre={vue.livre} statut={vue.derniere?.statut ?? ""} pages={vue.fabrique?.version === vue.livre.version ? vue.fabrique.pages : null} valider={valider} onChange={onChange} />;
}
