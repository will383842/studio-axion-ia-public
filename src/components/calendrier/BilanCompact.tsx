/**
 * Bilan de la semaine en version téléphone : une ligne par format et réseau (cible, programmé, manque), sans tableau
 * ni défilement horizontal. Composant serveur pur : mêmes chiffres que `BilanSemaine`, aucun code ajouté au navigateur.
 */
import { LIBELLES_FORMAT, type BilanSemaine as Bilan } from "@/domaine/calendrier/format-editorial";
import { jourLisible, nomReseau } from "./BilanSemaine";

export function BilanCompact({ bilan }: { bilan: Bilan }) {
  return (
    <section aria-labelledby="bilan-compact-titre" data-bilan-compact="" className="min-w-0">
      <h2 id="bilan-compact-titre" className="mb-2 text-base font-bold">
        Bilan de la semaine
      </h2>
      {bilan.lignes.length === 0 ? (
        <p className="text-sm text-texte-doux">Aucune cible définie pour cette semaine.</p>
      ) : (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
          {bilan.lignes.map((l, i) => {
            const nom = `${LIBELLES_FORMAT[l.format]}, ${nomReseau(l.reseau)}`;
            const etat = !l.autorise ? "Sans objet" : l.manque > 0 ? `Manque ${l.manque}` : "Complet";
            const jours = l.autorise && l.joursManques.length > 0 ? l.joursManques.map(jourLisible).join(", ") : "";
            return (
              <li
                key={`${l.format}-${l.reseau}-${i}`}
                data-ligne-bilan=""
                data-manque={l.autorise && l.manque > 0 ? "oui" : "non"}
                aria-label={`${nom} : cible ${l.cible}, programmé ${l.programme}, ${etat.toLowerCase()}${jours ? `, jours manqués ${jours}` : ""}`}
                className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border border-trait bg-surface-1 px-3 py-1.5 text-sm"
              >
                <span className="min-w-0 flex-1 break-words font-bold">{nom}</span>
                <span className="tabular-nums text-texte-doux">
                  {l.programme} / {l.cible}
                </span>
                <span className={l.autorise && l.manque > 0 ? "rounded-full bg-[#fff1e6] px-2 font-bold text-[#c2410c]" : "font-semibold text-texte-doux"}>{etat}</span>
                {jours && (
                  <span data-jours-manques="" className="w-full text-xs text-texte-doux">
                    Jours manqués : {jours}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {bilan.inconnus > 0 && <p className="mt-2 text-xs text-texte-faible">{bilan.inconnus} publication{bilan.inconnus > 1 ? "s" : ""} de format non reconnu non comptée{bilan.inconnus > 1 ? "s" : ""}.</p>}
    </section>
  );
}
