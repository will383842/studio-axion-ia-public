import { useId } from "react";
import type { CreneauDuJour } from "@/app/(studio)/calendrier/charger-plan";
import { DecalerEntree } from "./DecalerEntree";
import { InsererEpingle } from "./InsererEpingle";
import { nomReseau } from "./CarteEntreeCalendrier";
import { RetirerProposee } from "./RetirerProposee";
import { ANCRE_PLAN_DU_JOUR } from "./entrees-proposees";

/** Créneaux du plan d'un jour, à part de la grille : chacun peut être décalé. Rien à montrer quand la liste est vide. */
export function PlanDuJour({ creneaux }: { creneaux: readonly CreneauDuJour[]; aujourdhui?: string }) {
  const idTitre = useId();
  if (creneaux.length === 0) return null;
  return (
    <section aria-labelledby={idTitre} id={ANCRE_PLAN_DU_JOUR} data-plan-du-jour className="flex flex-col gap-2 rounded-xl border border-trait bg-surface-1 p-3">
      <h2 id={idTitre} className="text-sm font-extrabold text-texte">Plan du jour</h2>
      <ul className="flex flex-col gap-3">
        {creneaux.map((c) => (
          <li key={c.id} className="flex flex-col gap-1 rounded-lg border border-dashed border-trait-fort bg-surface-1 p-3 text-sm text-texte">
            <span className="font-bold">{c.titre}</span>
            {c.statut === "propose" && <span className="w-fit rounded-full bg-orange-doux px-2 py-0.5 text-xs font-semibold text-orange-vif">Proposée</span>}
            <span className="text-texte-doux">
              {c.reseaux.map((r) => nomReseau(r)).join(", ")}
              {c.heure ? ` · ${c.heure}` : ""}
            </span>
            <DecalerEntree id={c.id} jourActuel={c.jourVise} />
            {c.statut === "propose" && <RetirerProposee id={c.id} titre={c.titre} />}
            {c.reseaux.includes("pinterest") && <InsererEpingle id={c.id} jourActuel={c.jourVise} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
