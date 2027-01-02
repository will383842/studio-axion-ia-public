"use client";

/**
 * Compte rendu du montage (fiche X-20) : replié en une phrase ; « Pas pu faire » et le coût restent visibles. Le coût est
 * affiché tel quel. Un instant touché y mène.
 */
import { Icone } from "@/components/ui/Icone";
import { allerAuTemps } from "@/components/videos/tempsLecture";
import type { CompteRendu as Donnees } from "@/domaine/compte-rendu-montage";
import { cn } from "@/lib/cn";
import { horloge } from "@/moteurs/montage-facecam/monteur/temps";

const FOCUS = "focus-visible:outline-3 focus-visible:outline-charte-orange";
const LIEN = cn("inline-flex min-h-11 min-w-11 items-center justify-center rounded-carte px-2 text-sm font-semibold text-charte-orange underline", FOCUS);
const TITRE = "mt-3 text-sm font-semibold";

function instant(sec: number) {
  return (
    <button key={sec} type="button" aria-label={`Aller à ${horloge(sec)}`} onClick={() => allerAuTemps(sec)} className={cn(LIEN, "tabular-nums")}>
      {horloge(sec)}
    </button>
  );
}

/** `surEcouter` : ouvre la liste des passages à écouter, quand elle est à l'écran. */
export function CompteRendu({ compte, reessayer, surEcouter }: { compte: Donnees; reessayer: (passageId: string) => void; surEcouter?: () => void }) {
  const { coupe, ajoute, pasPuFaire, inconnu, notes = [], aSurveiller, cout, phrase } = compte;
  const aEcouter = coupe?.aVerifier ? `${coupe.aVerifier} ${coupe.aVerifier > 1 ? "passages à écouter" : "passage à écouter"}` : null;

  return (
    <section aria-label="Compte rendu du montage" className="rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      <details>
        <summary className={cn("flex min-h-11 cursor-pointer items-center text-base font-semibold", FOCUS)}>{phrase}</summary>
        {coupe && (
          <>
            <h4 className={TITRE}>Coupé</h4>
            <p className="text-sm tabular-nums">{`${horloge(coupe.avantSec)} → ${horloge(coupe.apresSec)}`}</p>
            {coupe.details.length > 0 && <p className="text-sm break-words">{coupe.details.join(" · ")}</p>}
            {aEcouter &&
              (surEcouter ? (
                <button type="button" onClick={surEcouter} className={LIEN}>
                  {aEcouter}
                </button>
              ) : (
                <p className="text-sm">{aEcouter}</p>
              ))}
          </>
        )}
        {ajoute.length > 0 && (
          <>
            <h4 className={TITRE}>Ajouté</h4>
            <ul>
              {ajoute.map((a) => (
                <li key={a.sorte} className="flex flex-wrap items-center gap-x-1 text-sm">
                  <span className="font-semibold">{a.libelle}</span>
                  {a.instantsSec.map(instant)}
                </li>
              ))}
            </ul>
          </>
        )}
        {[...notes, ...inconnu].map((i) => (
          <p key={i} className="mt-2 flex items-start gap-2 text-sm">
            <Icone nom="info" size={18} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{i}</span>
          </p>
        ))}
      </details>
      {pasPuFaire.length > 0 && (
        <>
          <h4 className={TITRE}>Pas pu faire</h4>
          <ul>
            {pasPuFaire.map((p, i) => (
              <li key={i} className="flex items-start gap-2 py-2">
                <Icone nom="attention" size={18} className="mt-0.5 shrink-0 text-ambre" />
                <span className="min-w-0 flex-1 text-sm break-words">
                  <span className="font-semibold">{p.quoi}</span>
                  <span className="block">{p.pourquoi}</span>
                </span>
                {p.instantSec !== undefined && instant(p.instantSec)}
                {p.reessayer && (
                  <button type="button" onClick={() => reessayer(p.reessayer!)} className={LIEN}>
                    Réessayer
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {aSurveiller.length > 0 && (
        <>
          <details>
            <summary className={cn("flex min-h-11 cursor-pointer items-center text-sm font-semibold", FOCUS)}>À surveiller</summary>
            <ul>
              {aSurveiller.map((a) => (
                <li key={`${a.instantSec} ${a.quoi}`} className="flex items-center gap-2 py-1">
                  <Icone nom="info" size={18} className="shrink-0" />
                  <span className="min-w-0 flex-1 text-sm break-words">{a.quoi}</span>
                  {instant(a.instantSec)}
                </li>
              ))}
            </ul>
          </details>
          <p className="text-sm">La vidéo est bonne à sortir quand même.</p>
        </>
      )}
      {cout && <p className="mt-2 text-sm">{cout}</p>}
    </section>
  );
}
