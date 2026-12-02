/**
 * Bilan de la semaine par format et réseau : cible, programmé, manque, jours manqués.
 * Composant serveur pur : consomme le résultat de `bilanSemaine`, aucun accès base, aucune horloge.
 */
import { LIBELLES_FORMAT, type BilanSemaine as Bilan } from "@/domaine/calendrier/format-editorial";

const NOMS_RESEAUX: Readonly<Record<string, string>> = {
  pinterest: "Pinterest",
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  "youtube-shorts": "YouTube Shorts",
  tous: "Tous les réseaux",
};
export const nomReseau = (r: string): string => NOMS_RESEAUX[r] ?? r;

const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

/** « 2026-11-11 » devient « mer. 11/11 » (jour de la semaine calculé en UTC, sans fuseau). */
export function jourLisible(j: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) return j;
  const [a, m, d] = j.split("-").map(Number);
  const rang = (new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay() + 6) % 7;
  return `${JOURS[rang]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

export function BilanSemaine({ bilan }: { bilan: Bilan }) {
  return (
    <section aria-labelledby="bilan-semaine-titre">
      <h2 id="bilan-semaine-titre">Bilan de la semaine par format</h2>
      {bilan.lignes.length === 0 ? (
        <p>Aucune cible définie pour cette semaine.</p>
      ) : (
        <table>
          <caption>Cible, programmé et manque par format et par réseau</caption>
          <thead>
            <tr>
              <th scope="col">Format</th>
              <th scope="col">Réseau</th>
              <th scope="col">Cible</th>
              <th scope="col">Programmé</th>
              <th scope="col">Manque</th>
              <th scope="col">Jours manqués</th>
            </tr>
          </thead>
          <tbody>
            {bilan.lignes.map((l, i) => {
              const manque = l.manque > 0;
              return (
                <tr key={`${l.format}-${l.reseau}-${i}`}>
                  <th scope="row">{LIBELLES_FORMAT[l.format]}</th>
                  <td>{nomReseau(l.reseau)}</td>
                  <td>{l.cible}</td>
                  <td>{l.programme}</td>
                  <td data-manque={manque ? "oui" : "non"} style={manque ? { backgroundColor: "#fff1e6", color: "#c2410c", fontWeight: 600 } : undefined}>
                    {!l.autorise ? "Sans objet" : manque ? `Manque ${l.manque}` : "Complet"}
                  </td>
                  <td>
                    {!l.autorise ? "Format non permis sur ce réseau" : l.joursManques.length === 0 ? "Aucun" : l.joursManques.map(jourLisible).join(", ")}
                  </td>
                </tr>
              );
            })}
          </tbody>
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
