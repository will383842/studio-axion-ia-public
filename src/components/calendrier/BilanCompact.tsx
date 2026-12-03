/**
 * Bilan de la semaine en version téléphone : un bloc par réseau, une ligne par format (cible, programmé, manque), sans tableau
 * ni défilement horizontal. Composant serveur pur : mêmes chiffres que `BilanSemaine`, aucun code ajouté au navigateur.
 */
import { Icone } from "@/components/ui/Icone";
import type { BilanSemaine as Bilan } from "@/domaine/calendrier/format-editorial";
import type { IdReseau } from "@/domaine/types";
import { BarreProgression, CLASSES_MANQUE, jourLisible, nomReseau } from "./BilanSemaine";
import { formatDeLigne, regrouperBilan } from "./bilan-par-reseau";
import { MonogrammeReseau, reseauConnu, styleReseau } from "./CarteEntreeCalendrier";
import { FORMATS_AFFICHES } from "./formats-visuels";
import { PastilleFormat } from "./PastilleFormat";

export function BilanCompact({ bilan }: { bilan: Bilan }) {
  const groupes = regrouperBilan(bilan);
  return (
    <section aria-labelledby="bilan-compact-titre" data-bilan-compact="" className="min-w-0">
      <h2 id="bilan-compact-titre" className="mb-2 text-base font-bold">
        Bilan de la semaine
      </h2>
      {bilan.lignes.length === 0 ? (
        <p className="text-sm text-texte-doux">Aucune cible définie pour cette semaine.</p>
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          {groupes.map((g) => (
            <section key={g.reseau} data-groupe-bilan={g.reseau} aria-label={`Bilan ${nomReseau(g.reseau)}`} style={styleReseau(g.reseau)} className="min-w-0 rounded-lg border-l-[5px] border-l-[color:var(--c)] bg-surface-2 p-2">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-sm font-extrabold text-texte">
                {reseauConnu(g.reseau) && <MonogrammeReseau reseau={g.reseau as IdReseau} />}
                {nomReseau(g.reseau)}
                <span className="font-bold tabular-nums text-texte-doux">
                  {g.programme} / {g.cible}
                </span>
              </div>
              <BarreProgression programme={g.programme} cible={g.cible} />
              <ul className="m-0 mt-2 flex min-w-0 list-none flex-col gap-2 p-0">
                {g.lignes.map((l, i) => {
                  const f = formatDeLigne(l);
                  const nom = `${nomReseau(l.reseau)}, ${FORMATS_AFFICHES[f].libelle}`;
                  const manque = l.autorise && l.manque > 0;
                  const etat = !l.autorise ? "Sans objet" : manque ? `Manque ${l.manque}` : "Complet";
                  const jours = l.autorise && l.joursManques.length > 0 ? l.joursManques.map(jourLisible).join(", ") : "";
                  return (
                    <li
                      key={`${l.format}-${l.reseau}-${i}`}
                      data-ligne-bilan=""
                      data-manque={manque ? "oui" : "non"}
                      aria-label={`${nom} : cible ${l.cible}, programmé ${l.programme}, ${etat.toLowerCase()}${jours ? `, jours manqués ${jours}` : ""}`}
                      className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border border-trait bg-surface-1 px-3 py-1.5 text-sm"
                    >
                      <span className="min-w-0 flex-1">
                        <PastilleFormat format={f} />
                      </span>
                      <span className="tabular-nums text-texte-doux">
                        {l.programme} / {l.cible}
                      </span>
                      <span className={manque ? `inline-flex items-center gap-1 rounded-full px-2 font-bold ${CLASSES_MANQUE}` : "inline-flex items-center gap-1 font-semibold text-texte-doux"}>
                        {l.autorise && !manque && <Icone nom="coche" size={12} aria-hidden="true" />}
                        {etat}
                      </span>
                      <span className="w-full">
                        <BarreProgression programme={l.programme} cible={l.cible} />
                      </span>
                      {jours && (
                        <span data-jours-manques="" className="w-full text-xs text-texte-doux">
                          Jours manqués : {jours}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {bilan.inconnus > 0 && <p className="mt-2 text-xs text-texte-faible">{bilan.inconnus} publication{bilan.inconnus > 1 ? "s" : ""} de format non reconnu non comptée{bilan.inconnus > 1 ? "s" : ""}.</p>}
    </section>
  );
}
