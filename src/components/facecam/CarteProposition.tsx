"use client";

/**
 * « Voici ce que j'ai compris » (fiche D-25) : trois listes, « Retirer » par ligne, « Lancer » une fois, « Oublier ».
 * Sans état propre : tout arrive par les propriétés. Pas encore posé dans le fil.
 */
import type { LigneProposition, Proposition } from "@/domaine/proposition-monteur";
import { cn } from "@/lib/cn";

export interface ProprietesCarteProposition {
  proposition: Proposition;
  onLancer: () => void;
  onRetirer: (ligneId: string) => void;
  onOublier: () => void;
  /** Lancement en cours : plus aucun clic. */
  enCours?: boolean;
  /** Le lancement a échoué : la raison, et « Réessayer ». */
  echec?: string;
  /** Phrase de la durée, seulement si elle est connue. */
  pretVers?: string;
  /** Réglage éteint avec une proposition en attente : on la lit, on ne la lance pas. */
  lectureSeule?: boolean;
}

const LISTES: readonly [LigneProposition["sorte"], string][] = [
  ["fait", "Je fais"],
  ["impossible", "Je ne peux pas"],
  ["preciser", "Précisez"],
];

const FINIES: Partial<Record<Proposition["etat"], string>> = {
  lancee: "Nouvelle version en route.",
  remplacee: "Remplacée par une proposition plus récente.",
  perimee: "La vidéo a changé : cette proposition n'est plus à jour.",
};

const BOUTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-sm font-semibold disabled:opacity-60 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const SIMPLE = `${BOUTON} border-charte-noir text-charte-noir`;
const FORT = `${BOUTON} border-charte-orange bg-charte-orange text-sur-orange`;

export function CarteProposition({ proposition, onLancer, onRetirer, onOublier, enCours, echec, pretVers, lectureSeule }: ProprietesCarteProposition) {
  const finie = FINIES[proposition.etat];
  const gestes = !finie && !lectureSeule;
  const lignes = proposition.lignes.filter((l) => !l.retiree);
  const aFaire = lignes.some((l) => l.sorte === "fait");

  return (
    <section aria-label="Voici ce que j'ai compris" className="rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      <h4 className="text-base font-semibold">Voici ce que j&apos;ai compris</h4>
      {LISTES.map(([sorte, titre]) => {
        const liste = lignes.filter((l) => l.sorte === sorte);
        if (!liste.length) return null;
        return (
          <div key={sorte}>
            <h5 className="mt-3 text-sm font-semibold">{titre}</h5>
            <ul>
              {liste.map((l) => (
                <li key={l.id} className="flex items-center gap-2 py-1">
                  <span className="min-w-0 flex-1 text-sm break-words">{l.texte}</span>
                  {gestes && sorte === "fait" && (
                    <button type="button" disabled={enCours} aria-label={`Retirer : ${l.texte}`} onClick={() => onRetirer(l.id)} className={cn(SIMPLE, "shrink-0")}>
                      Retirer
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {finie && <p className="mt-3 text-sm font-semibold">{finie}</p>}
      {gestes && (
        <>
          {pretVers && aFaire && <p className="mt-3 text-sm">{pretVers}</p>}
          {echec && (
            <p role="alert" className="mt-3 text-sm font-semibold">
              {echec}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {aFaire && (
              <button type="button" disabled={enCours} onClick={onLancer} className={FORT}>
                {enCours ? "Je lance…" : echec ? "Réessayer" : "Lancer"}
              </button>
            )}
            <button type="button" disabled={enCours} onClick={onOublier} className={SIMPLE}>
              Oublier
            </button>
          </div>
        </>
      )}
    </section>
  );
}
