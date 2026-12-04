/**
 * Bilan visuel de la semaine : résumé global, puis une carte par réseau (une ligne par format).
 * Composant serveur pur : consomme le résultat de `bilanSemaine`, aucun accès base, aucune horloge.
 */
import type { BilanSemaine as Bilan } from "@/domaine/calendrier/format-editorial";
import { regrouperBilan } from "./bilan-par-reseau";
import type { CompteRangee } from "./rangees-calendrier";
import { PastilleCompte } from "./CarteEntreeCalendrier";
import { BadgeDepassement, BarreProgression, CarteBilanReseau, etatBilan } from "./CarteBilanReseau";

export { jourLisible, nomReseau } from "./CarteBilanReseau";

/** Classes du signal « manque » (texte ET fond : jamais la couleur seule). */
export const CLASSES_MANQUE = "bg-ambre-doux text-ambre";

/**
 * Corps du bilan (résumé + cartes), partagé entre l'ordinateur et le téléphone.
 * `total` : nombre de publications de la semaine, calculé par `nombreDePublications` (le même que la ligne de période, le bandeau
 * Aujourd'hui et l'en-tête de réseau). Les cartes, elles, comparent chaque format à sa cible.
 */
export function CorpsBilan({ bilan, total }: { bilan: Bilan; total?: number }) {
  const groupes = regrouperBilan(bilan);
  const programme = groupes.reduce((n, g) => n + g.programme, 0);
  const cible = groupes.reduce((n, g) => n + g.cible, 0);
  const joursPasses = groupes.some((g) => g.lignes.some((l) => l.autorise && l.joursManques.length > 0));
  return (
    <>
      <div data-resume-bilan="" className="mb-3 flex min-w-0 flex-col gap-1.5">
        <p className="m-0 flex flex-wrap items-center gap-x-2 text-sm text-texte">
          {total !== undefined && (
            <span data-total-semaine="">
              <strong className="tabular-nums">{total}</strong> publication{total > 1 ? "s" : ""} cette semaine
              <span aria-hidden> · </span>
            </span>
          )}
          <span>
            <strong className="tabular-nums">{programme}</strong> sur <strong className="tabular-nums">{cible}</strong> visée{cible > 1 ? "s" : ""} par format
          </span>
          <BadgeDepassement programme={programme} cible={cible} />
        </p>
        <BarreProgression programme={programme} cible={cible} etat={etatBilan(programme, cible, joursPasses)} nom="Progression de la semaine" />
      </div>
      <div data-grille-bilan="" className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 min-[1700px]:grid-cols-6">
        {groupes.map((g) => (
          <CarteBilanReseau key={g.reseau} groupe={g} />
        ))}
      </div>
    </>
  );
}

export function BilanSemaine({ bilan, total }: { bilan: Bilan; total?: number }) {
  return (
    <section aria-labelledby="bilan-semaine-titre" className="min-w-0">
      <h2 id="bilan-semaine-titre" className="mb-2 text-base font-bold">
        Bilan de la semaine par format
      </h2>
      {bilan.lignes.length === 0 ? <p className="text-sm text-texte-doux">Aucune cible définie pour cette semaine.</p> : <CorpsBilan bilan={bilan} {...(total !== undefined ? { total } : {})} />}
      {bilan.inconnus > 0 && (
        <p className="mt-2 text-xs text-texte-doux">
          {bilan.inconnus} {bilan.inconnus > 1 ? "publications de format non reconnu ne sont pas comptées" : "publication de format non reconnu n'est pas comptée"} dans le bilan.
        </p>
      )}
    </section>
  );
}

/**
 * D5 : une ligne par compte LinkedIn et Facebook (« 3/7 »), seulement s'il y a au moins 2 comptes sur un même réseau.
 * Un compte sous son objectif : « il manque N » en `--brique` (texte, pas de rouge vif). Lecture seule : tout vient de `comptesPourSemaine`.
 */
export function BilanParCompte({ comptes }: { comptes: readonly CompteRangee[] }) {
  const reseaux = (["linkedin", "facebook"] as const).filter((r) => comptes.filter((c) => c.service === r).length >= 2);
  if (reseaux.length === 0) return null;
  return (
    <section aria-label="Bilan par compte" data-bilan-par-compte="" className="mt-3 min-w-0">
      <h3 className="mb-1 text-sm font-bold text-texte">Par compte</h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-texte">
        {comptes
          .filter((c) => reseaux.includes(c.service))
          .map((c) => (
            <li key={c.compteId} data-compte-ligne={c.compteId} className="flex flex-wrap items-center gap-x-2">
              <PastilleCompte famille={c.famille} initiales={c.initiales} />
              <span className="font-bold">{c.nom}</span>
              <span className="tabular-nums text-texte-doux">{c.service === "linkedin" ? "LinkedIn" : "Facebook"} {c.programme}/{c.objectif}</span>
              {c.programme < c.objectif && <span style={{ color: "var(--brique)" }}>il manque {c.objectif - c.programme}</span>}
            </li>
          ))}
      </ul>
    </section>
  );
}
