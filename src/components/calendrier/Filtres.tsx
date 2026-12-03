"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { basculer, nombreFiltres, type CriteresFiltre } from "@/domaine/calendrier/regroupement";
import { TYPES_CONTENU, type TypeContenu } from "./CarteEntreeCalendrier";
import { ETATS_CALENDRIER, libelleEtat, type TableLibelles } from "./PastilleStatutPlan";

/** Les quatre types de la maquette, dans son ordre. */
export const TYPES_FILTRE: readonly { cle: TypeContenu; libelle: string }[] = (Object.keys(TYPES_CONTENU) as TypeContenu[]).map((cle) => ({ cle, libelle: TYPES_CONTENU[cle].libelle }));

export interface ProprietesFiltres {
  criteres: CriteresFiltre;
  /** Reçoit les nouveaux critères à chaque case cochée ou décochée, et à « Effacer ». */
  onChanger: (criteres: CriteresFiltre) => void;
  /** États en plus des six par défaut (table CAL-10) : leurs clés s'ajoutent au groupe État. */
  libellesEtat?: TableLibelles;
  className?: string;
  /** Liens ou textes ajoutés en bas du panneau (ex. « Mes textes »), pour garder une seule commande « Filtrer » en haut d'écran. */
  enPlus?: ReactNode;
  /** Vrai : « Effacer les filtres (N) » se range dans le panneau au lieu de s'ajouter à la barre (au plus six commandes). */
  effacerDansLePanneau?: boolean;
}

/** Les filtres (hors réseaux) sous forme de suite d'adresse « &types=…&etats=…&q=… » ; chaîne vide s'il n'y en a aucun. */
export function suiteFiltres(criteres: Pick<CriteresFiltre, "types" | "etats" | "motCle">): string {
  const mot = (criteres.motCle ?? "").trim();
  return `${criteres.types.length ? `&types=${criteres.types.join(",")}` : ""}${criteres.etats.length ? `&etats=${criteres.etats.join(",")}` : ""}${mot ? `&q=${encodeURIComponent(mot)}` : ""}`;
}

/** Les états en quatre groupes (les autres états connus se rangent dans « Autres »). */
const GROUPES_ETATS: readonly { cle: string; titre: string; etats: readonly string[] }[] = [
  { cle: "a-faire", titre: "À faire", etats: ["a_corriger", "a_valider", "brouillon"] },
  { cle: "prevues", titre: "Prévues", etats: ["programme"] },
  { cle: "parties", titre: "Parties", etats: ["publie"] },
];
const ETATS_GROUPES = GROUPES_ETATS.flatMap((g) => g.etats);

/** Ferme le panneau à Échap (le focus revient au bouton) et au clic ou au toucher en dehors. */
function PanneauFiltres({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const fermer = () => d.removeAttribute("open");
    const touche = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && d.open) {
        fermer();
        d.querySelector("summary")?.focus();
      }
    };
    const dehors = (ev: Event) => {
      if (d.open && ev.target instanceof Node && !d.contains(ev.target)) fermer();
    };
    document.addEventListener("keydown", touche);
    document.addEventListener("pointerdown", dehors);
    return () => {
      document.removeEventListener("keydown", touche);
      document.removeEventListener("pointerdown", dehors);
    };
  }, []);
  return (
    <details ref={ref} className="sm:relative">
      <summary className={BOUTON}>Filtrer</summary>
      {children}
    </details>
  );
}

const CASE = "inline-flex min-h-[44px] items-center gap-1.5 rounded-[9px] border border-trait-fort px-2.5 text-sm font-semibold text-texte sm:min-h-[38px]";
const BOUTON = "inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-trait-fort bg-surface-1 px-3 text-sm font-bold text-texte hover:bg-surface-2 sm:min-h-[38px]";

/**
 * Bouton « Filtrer » qui ouvre deux groupes de cases, Type et État, combinables, plus un mot cherché.
 * Dès qu'un filtre est actif, « Effacer les filtres (N) » apparaît et remet tout à zéro (les réseaux ne bougent pas).
 */
export function Filtres({ criteres, onChanger, libellesEtat, className, enPlus, effacerDansLePanneau = false }: ProprietesFiltres) {
  const etats = [...ETATS_CALENDRIER, ...Object.keys(libellesEtat ?? {}).filter((cle) => !(ETATS_CALENDRIER as readonly string[]).includes(cle))];
  const groupes = [...GROUPES_ETATS, { cle: "autres", titre: "Autres", etats: etats.filter((e) => !ETATS_GROUPES.includes(e)) }].filter((g) => g.etats.length > 0);
  const nombre = nombreFiltres(criteres);
  const libelleEffacer = `Effacer les filtres (${nombre})`;
  const effacer = () => onChanger({ ...criteres, types: [], etats: [], motCle: "" });
  const boutonEffacer = (
    <button type="button" aria-label={libelleEffacer} onClick={effacer} className={BOUTON}>
      {libelleEffacer}
    </button>
  );
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <PanneauFiltres>
        <div className="fixed inset-x-4 z-30 mt-1 max-h-[80vh] overflow-y-auto sm:absolute sm:inset-x-auto sm:w-[260px] sm:max-w-[90vw] rounded-xl border border-trait-fort bg-surface-2 p-3 shadow-carte">
          <fieldset className="m-0 border-0 p-0">
            <legend className="font-bold text-texte">Type</legend>
            <div className="mb-2.5 mt-1.5 flex flex-wrap gap-1.5">
              {TYPES_FILTRE.map((t) => (
                <label key={t.cle} className={CASE}>
                  <input type="checkbox" data-ft={t.cle} checked={criteres.types.includes(t.cle)} onChange={() => onChanger({ ...criteres, types: basculer(criteres.types, t.cle) })} />
                  {t.libelle}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="m-0 border-0 p-0">
            <legend className="font-bold text-texte">État</legend>
            {groupes.map((g) => (
              <div key={g.cle} data-groupe-etat={g.cle} className="mb-2 mt-1.5">
                <p className="text-xs font-bold text-texte-doux">{g.titre}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {g.etats.map((etat) => (
                    <label key={etat} className={CASE}>
                      <input type="checkbox" data-fe={etat} checked={criteres.etats.includes(etat)} onChange={() => onChanger({ ...criteres, etats: basculer(criteres.etats, etat) })} />
                      {libelleEtat(etat, libellesEtat).libelle}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
          <label className="block text-sm font-bold text-texte">
            Mot cherché
            <input type="search" value={criteres.motCle ?? ""} onChange={(ev) => onChanger({ ...criteres, motCle: ev.target.value })} className="mt-1 block min-h-[44px] w-full rounded-[9px] border border-trait-fort bg-surface-1 px-2 font-normal text-texte sm:min-h-[38px]" />
          </label>
          {nombre > 0 && effacerDansLePanneau && <div className="mt-2">{boutonEffacer}</div>}
          {enPlus}
        </div>
      </PanneauFiltres>
      {nombre > 0 && !effacerDansLePanneau && boutonEffacer}
    </span>
  );
}
