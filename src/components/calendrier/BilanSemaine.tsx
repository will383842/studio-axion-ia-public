/**
 * Bilan de la semaine par réseau puis par format : cible, programmé, progression, manque, jours manqués.
 * Composant serveur pur : consomme le résultat de `bilanSemaine`, aucun accès base, aucune horloge.
 */
import type { BilanSemaine as Bilan } from "@/domaine/calendrier/format-editorial";
import type { IdReseau } from "@/domaine/types";
import { formatDeLigne, pourcentage, regrouperBilan } from "./bilan-par-reseau";
import { MonogrammeReseau, nomReseau as nomReseauConnu, reseauConnu, styleReseau } from "./CarteEntreeCalendrier";
import { PastilleFormat } from "./PastilleFormat";

/** Nom du réseau ; un réseau inconnu garde son nom brut (rien d'inventé). */
export const nomReseau = (r: string): string => (reseauConnu(r) ? nomReseauConnu(r) : r);

const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

/** « 2026-11-11 » devient « mer. 11/11 » (jour de la semaine calculé en UTC, sans fuseau). */
export function jourLisible(j: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) return j;
  const [a, m, d] = j.split("-").map(Number);
  const rang = (new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay() + 6) % 7;
  return `${JOURS[rang]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** Classes du signal « manque » (texte ET fond : jamais la couleur seule). */
export const CLASSES_MANQUE = "bg-orange-doux text-orange-vif";

/** Barre de progression décorative (le chiffre est écrit à côté). */
export function BarreProgression({ programme, cible }: { programme: number; cible: number }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
      <span className="block h-full rounded-full bg-[color:var(--c)]" style={{ width: `${pourcentage(programme, cible)}%` }} />
    </span>
  );
}

export function BilanSemaine({ bilan }: { bilan: Bilan }) {
  const groupes = regrouperBilan(bilan);
  return (
    <section aria-labelledby="bilan-semaine-titre">
      <h2 id="bilan-semaine-titre">Bilan de la semaine par format</h2>
      {bilan.lignes.length === 0 ? (
        <p>Aucune cible définie pour cette semaine.</p>
      ) : (
        <table className="w-full border-separate border-spacing-0 text-left text-sm">
          <caption>Cible, programmé et manque par réseau puis par format</caption>
          <thead>
            <tr>
              <th scope="col">Format</th>
              <th scope="col">Cible</th>
              <th scope="col">Programmé</th>
              <th scope="col">Progression</th>
              <th scope="col">Manque / jours manqués</th>
            </tr>
          </thead>
          {groupes.map((g) => (
            <tbody key={g.reseau} data-groupe-bilan={g.reseau} style={styleReseau(g.reseau)}>
              <tr>
                <th scope="rowgroup" colSpan={5} className="border-l-[5px] border-l-[color:var(--c)] bg-surface-2 px-2 py-1.5 text-left">
                  <span className="inline-flex flex-wrap items-center gap-2 font-extrabold text-texte">
                    {reseauConnu(g.reseau) && <MonogrammeReseau reseau={g.reseau as IdReseau} />}
                    {nomReseau(g.reseau)}
                    <span className="font-bold tabular-nums text-texte-doux">
                      {g.programme} / {g.cible}
                    </span>
                  </span>
                  <BarreProgression programme={g.programme} cible={g.cible} />
                </th>
              </tr>
              {g.lignes.map((l, i) => {
                const manque = l.manque > 0;
                return (
                  <tr key={`${l.format}-${l.reseau}-${i}`}>
                    <th scope="row">
                      <PastilleFormat format={formatDeLigne(l)} />
                    </th>
                    <td>{l.cible}</td>
                    <td>{l.programme}</td>
                    <td>
                      <BarreProgression programme={l.programme} cible={l.cible} />
                    </td>
                    <td data-manque={manque ? "oui" : "non"} className={manque ? `font-semibold ${CLASSES_MANQUE}` : undefined}>
                      {!l.autorise ? "Sans objet" : manque ? `Manque ${l.manque}` : "Complet"}
                      {" · "}
                      {!l.autorise ? "Format non permis sur ce réseau" : l.joursManques.length === 0 ? "Aucun" : l.joursManques.map(jourLisible).join(", ")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      )}
      {bilan.inconnus > 0 && (
        <p>
          {bilan.inconnus} {bilan.inconnus > 1 ? "publications de format non reconnu ne sont pas comptées" : "publication de format non reconnu n'est pas comptée"} dans le tableau.
        </p>
      )}
    </section>
  );
}
