"use client";

import { useState, useTransition } from "react";
import { CLES_CIBLES_FORMAT, type CiblesFormat as CiblesFormatType } from "@/domaine/cadence/cibles-format";
import type { Resultat } from "@/services/_commun";
import { CiblesFormat } from "./CiblesFormat";
import { CIBLES_EN_ATTENTE, CIBLES_SUIVIES_AILLEURS } from "./rangees-calendrier";

const NOTES: Partial<Record<keyof CiblesFormatType, string>> = {
  ...Object.fromEntries(CIBLES_EN_ATTENTE.map((c) => [c, "(pas encore comptée)"])),
};
/** Les cibles de stories se règlent dans Réglages > Cadence : pas de champ orphelin ici. */
const CLES_MONTREES = CLES_CIBLES_FORMAT.filter((c) => !CIBLES_SUIVIES_AILLEURS.includes(c));

export type EnregistrerCibles = (valeurs: CiblesFormatType) => Promise<Resultat<CiblesFormatType>>;

/** « Régler les cibles » : le formulaire des cibles dans un volet, avec Enregistrer. Rien ne bloque ce qui est planifié. */
export function ReglerCiblesFormat({ valeursInitiales, enregistrer }: { valeursInitiales: CiblesFormatType; enregistrer: EnregistrerCibles }) {
  const [valeurs, setValeurs] = useState<CiblesFormatType>(valeursInitiales);
  const [retour, setRetour] = useState<{ texte: string; ok: boolean } | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <details className="mt-3 rounded-xl border border-trait bg-surface-1 p-3">
      <summary className="min-h-11 cursor-pointer text-sm font-bold">Régler les cibles</summary>
      <form
        className="mt-2 grid gap-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          demarrer(async () => {
            try {
              const r = await enregistrer(valeurs);
              setRetour(r.ok ? { texte: "Cibles enregistrées.", ok: true } : { texte: r.message || "Les cibles n'ont pas pu être enregistrées.", ok: false });
              if (r.ok) setValeurs(r.donnees);
            } catch {
              setRetour({ texte: "Les cibles n'ont pas pu être enregistrées. Réessayez.", ok: false });
            }
          });
        }}
      >
        <p className="text-sm text-texte-doux">Les stories se règlent dans Réglages &gt; Cadence.</p>
        <CiblesFormat cles={CLES_MONTREES} notes={NOTES} valeurs={valeurs} onChange={(cle, valeur) => setValeurs((v) => ({ ...v, [cle]: valeur }))} />
        <div className="flex items-center gap-3">
          <button type="submit" disabled={enCours} className="inline-flex min-h-[38px] items-center rounded-[10px] bg-accent px-3 text-sm font-bold text-sur-accent disabled:opacity-60">
            {enCours ? "Enregistrement…" : "Enregistrer les cibles"}
          </button>
          <p role="status" className={retour && !retour.ok ? "text-sm font-bold text-[#c2410c]" : "text-sm text-texte-doux"}>
            {retour?.texte}
          </p>
        </div>
      </form>
    </details>
  );
}
