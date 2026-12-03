"use client";

// Point d'entrée minimal : charge le livre d'un mot par la route /api/guides/livre et l'affiche avec « Valider ».
import { useCallback, useEffect, useState } from "react";
import type { VueGuideMot } from "@/services/guides-fabrique";
import { ApercuLivre, type ResultatValidationLivre } from "./apercu-livre";

const ERREUR = "Le Studio n'a pas pu lire le livre. Réessayez.";

export function ApercuLivreConnecte({ mot, onChange }: { mot: string; onChange?: () => void }) {
  const [vue, setVue] = useState<VueGuideMot | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      const r = await fetch(`/api/guides/livre?mot=${encodeURIComponent(mot)}`, { cache: "no-store" });
      const j = (await r.json()) as { ok?: boolean; phrase?: string; vue?: VueGuideMot };
      if (j.ok && j.vue) {
        setVue(j.vue);
        setErreur(null);
      } else setErreur(j.phrase || ERREUR);
    } catch {
      setErreur(ERREUR);
    }
  }, [mot]);
  useEffect(() => {
    void charger();
  }, [charger]);

  async function valider(version: number, empreinte: string, toutLu: boolean): Promise<ResultatValidationLivre> {
    const r = await fetch("/api/guides/livre", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mot, version, empreinte, toutLu }) });
    const j = (await r.json()) as Partial<ResultatValidationLivre>;
    if (j.ok) await charger();
    return { ok: j.ok === true, phrase: j.phrase || ERREUR };
  }

  if (erreur) return <p role="alert" className="text-sm text-brique">{erreur}</p>;
  if (!vue?.livre) return null;
  return <ApercuLivre livre={vue.livre} statut={vue.derniere?.statut ?? ""} pages={vue.fabrique?.version === vue.livre.version ? vue.fabrique.pages : null} valider={valider} onChange={onChange} />;
}
