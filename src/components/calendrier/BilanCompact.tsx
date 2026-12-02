/**
 * Bilan de la semaine en version téléphone : une ligne par format et réseau (cible, programmé, manque), sans tableau
 * ni défilement horizontal. Composant serveur pur : mêmes chiffres que `BilanSemaine`, aucun code ajouté au navigateur.
 */
import { LIBELLES_FORMAT, type BilanSemaine as Bilan } from "@/domaine/calendrier/format-editorial";

const NOMS: Readonly<Record<string, string>> = { pinterest: "Pinterest", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube", "youtube-shorts": "YouTube Shorts", tous: "Tous les réseaux" };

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
            const nom = `${LIBELLES_FORMAT[l.format]}, ${NOMS[l.reseau] ?? l.reseau}`;
            const etat = !l.autorise ? "Sans objet" : l.manque > 0 ? `Manque ${l.manque}` : "Complet";
            return (
              <li
                key={`${l.format}-${l.reseau}-${i}`}
                data-ligne-bilan=""
                data-manque={l.autorise && l.manque > 0 ? "oui" : "non"}
                aria-label={`${nom} : cible ${l.cible}, programmé ${l.programme}, ${etat.toLowerCase()}`}
                className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border border-trait bg-surface-1 px-3 py-1.5 text-sm"
              >
                <span className="min-w-0 flex-1 break-words font-bold">{nom}</span>
                <span className="tabular-nums text-texte-doux">
                  {l.programme} / {l.cible}
                </span>
                <span className={l.autorise && l.manque > 0 ? "rounded-full bg-[#fff1e6] px-2 font-bold text-[#c2410c]" : "font-semibold text-texte-doux"}>{etat}</span>
              </li>
            );
          })}
        </ul>
      )}
      {bilan.inconnus > 0 && <p className="mt-2 text-xs text-texte-faible">{bilan.inconnus} publication{bilan.inconnus > 1 ? "s" : ""} de format non reconnu non comptée{bilan.inconnus > 1 ? "s" : ""}.</p>}
    </section>
  );
}
