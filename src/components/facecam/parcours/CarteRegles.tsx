"use client";

/** X-34 : « À retenir pour la suite ? ». Aucune action serveur : l'écran qui la pose décide quoi faire. */
import type { RegleApprise } from "@/moteurs/montage-facecam/monteur/apprentissage";

export interface ProprietesCarteRegles {
  proposees: readonly RegleApprise[];
  /** Un « Oui » vient d'être pris en compte. */
  retenu?: boolean;
  erreur?: string;
  onRepondre: (regleId: string, reponse: "oui" | "non") => void;
  onReessayer: () => void;
}

const BOUTON = "min-h-11 w-full rounded-xl border border-(--charte-noir) bg-(--charte-ivoire) px-4 text-base font-semibold text-(--charte-noir)";
const TEXTE = "text-sm text-(--charte-noir)";

export function CarteRegles({ proposees, retenu, erreur, onRepondre, onReessayer }: ProprietesCarteRegles) {
  if (!proposees.length && !retenu && !erreur) return null;
  return (
    <section aria-live="polite" className="space-y-3">
      <h2 className="text-base font-semibold text-(--charte-noir)">À retenir pour la suite ?</h2>
      {retenu ? <p className={TEXTE}>Retenu pour vos prochaines vidéos. Cette vidéo ne change pas.</p> : null}
      {erreur ? (
        <>
          <p className={TEXTE}>{erreur}</p>
          <button type="button" className={BOUTON} onClick={onReessayer}>
            Réessayer
          </button>
        </>
      ) : null}
      {proposees.map((r) => (
        <div key={r.id} className="space-y-2 rounded-xl border border-(--charte-noir) p-3">
          <p className={TEXTE}>{r.phrase}</p>
          <button type="button" className={BOUTON} onClick={() => onRepondre(r.id, "oui")}>
            Oui, retenir
          </button>
          <button type="button" className={BOUTON} onClick={() => onRepondre(r.id, "non")}>
            Non, ne plus proposer
          </button>
        </div>
      ))}
    </section>
  );
}
