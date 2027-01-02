"use client";

/**
 * RÉGLAGES SIMPLES (D-20a, D-20b) : trois lignes, puis « Plus de choix ». Un champ fermé n'est pas affiché.
 * Sans `videoId` (avant l'envoi) : les choix remontent par `onChange`, rien n'attend. Avec : « Appliquer » les envoie.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reglerVideoAction } from "@/app/(studio)/face-camera/actions-reglages";
import { RATIOS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { NIVEAUX_ANIMATION } from "@/domaine/facecam-style/animation";
import type { CleReglage, ReglagesEcran } from "@/domaine/reglages-facecam-ecran";

type Simple = Exclude<keyof ReglagesEcran, "formats">;

const LIGNES: { cle: Simple; libelle: string; plus?: true; choix: readonly [string, string][] }[] = [
  { cle: "niveauAnimation", libelle: "Animations", choix: Object.entries(NIVEAUX_ANIMATION) },
  { cle: "retouche", libelle: "Visage", choix: [["aucun", "Aucun"], ["naturel", "Naturel"], ["soigne", "Soigné"]] },
  { cle: "placeSousTitres", libelle: "Sous-titres", choix: [["bas", "Sous la bouche"], ["milieu", "Au milieu"]] },
  { cle: "rythmeCoupes", libelle: "Rythme des coupes", plus: true, choix: [["actuel", "Comme d'habitude"], ["serre", "Plus serrées"], ["naturel", "Naturelles"], ["pose", "Posées"]] },
  { cle: "profilSon", libelle: "Son", plus: true, choix: [["actuel", "Comme d'habitude"], ["clair", "Clair"], ["naturel", "Naturel"], ["aucun", "Ma voix telle quelle"]] },
];

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const PASTILLE = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-sm font-semibold ${FOCUS}`;
const SIMPLE = `${PASTILLE} border-charte-noir/40 text-charte-noir`;
const PRIS = `${PASTILLE} border-charte-noir bg-charte-noir text-charte-ivoire`;

/** Les seuls champs de `choix` qui diffèrent de `valeurs`. */
export function changements(valeurs: ReglagesEcran, choix: ReglagesEcran): ReglagesEcran {
  return Object.fromEntries(Object.entries(choix).filter(([cle, v]) => JSON.stringify(v) !== JSON.stringify(valeurs[cle as keyof ReglagesEcran]))) as ReglagesEcran;
}

export function ReglagesSimples({ videoId, ouverts, valeurs, onChange }: { videoId?: string; ouverts: readonly CleReglage[]; valeurs: ReglagesEcran; onChange?: (choix: ReglagesEcran) => void }) {
  const router = useRouter();
  const [choix, setChoix] = useState<ReglagesEcran>({});
  const [issue, setIssue] = useState<{ echec: boolean; message: string } | null>(null);
  const [envoi, demarrer] = useTransition();
  if (!ouverts.length) return null;

  const montres = { ...valeurs, ...choix };
  const aAppliquer = changements(valeurs, choix);
  const nombre = Object.keys(aAppliquer).length;

  function choisir(suite: ReglagesEcran) {
    setChoix(suite);
    setIssue(null);
    onChange?.(changements(valeurs, suite));
  }

  function appliquer() {
    demarrer(async () => {
      setIssue(null);
      try {
        const r = await reglerVideoAction(videoId!, aAppliquer);
        if (!r.ok) return setIssue({ echec: true, message: r.message });
        const d = r.donnees;
        const suite = "rien" in d ? "Rien à changer." : [d.phrase, d.pretVers && `Prête vers ${d.pretVers}.`, "L'actuelle reste visible en attendant."].filter(Boolean).join(" ");
        setIssue({ echec: false, message: suite });
        router.refresh();
      } catch {
        setIssue({ echec: true, message: "La connexion a coupé." });
      }
    });
  }

  const ligne = (l: (typeof LIGNES)[number]) => (
    <fieldset key={l.cle} className="space-y-1">
      <legend className="text-sm font-semibold">{l.libelle}</legend>
      <div className="flex flex-wrap gap-2">
        {l.choix.map(([valeur, nom]) => (
          <button key={valeur} type="button" aria-pressed={montres[l.cle] === valeur} className={montres[l.cle] === valeur ? PRIS : SIMPLE} onClick={() => choisir({ ...choix, [l.cle]: valeur })}>
            {nom}
          </button>
        ))}
      </div>
      {l.cle === "rythmeCoupes" && <p className="text-sm">Vos choix sur les passages sont gardés.</p>}
    </fieldset>
  );

  const ouvertes = LIGNES.filter((l) => ouverts.includes(l.cle));
  const plus = ouvertes.filter((l) => l.plus);
  const formats = ouverts.includes("formats");
  const pris: readonly RatioFacecam[] = montres.formats ?? ["9:16"];

  return (
    <section aria-label="Réglages" className="space-y-3 rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      {ouvertes.filter((l) => !l.plus).map(ligne)}
      {(plus.length > 0 || formats) && (
        <details>
          <summary className={`flex min-h-11 cursor-pointer items-center text-sm font-semibold ${FOCUS}`}>Plus de choix</summary>
          <div className="space-y-3">
            {plus.map(ligne)}
            {formats && (
              <fieldset className="space-y-1">
                <legend className="text-sm font-semibold">Formats</legend>
                <div className="flex flex-wrap gap-2">
                  {RATIOS_FACECAM.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={pris.includes(r)}
                      disabled={r === "9:16"}
                      className={pris.includes(r) ? PRIS : SIMPLE}
                      onClick={() => choisir({ ...choix, formats: RATIOS_FACECAM.filter((x) => (x === r ? !pris.includes(r) : pris.includes(x) || x === "9:16")) })}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        </details>
      )}

      {videoId && (
        <div className="space-y-2">
          {nombre > 0 && (
            <p className="text-sm">
              {nombre > 1 ? `${nombre} changements à appliquer` : "1 changement à appliquer"}. Ils seront perdus si vous quittez la page sans les appliquer.
            </p>
          )}
          <button type="button" disabled={nombre === 0 || envoi} onClick={appliquer} className={`min-h-14 w-full rounded-full bg-charte-orange px-5 text-base font-semibold text-sur-orange disabled:opacity-60 ${FOCUS}`}>
            {issue?.echec ? "Réessayer" : "Appliquer"}
          </button>
        </div>
      )}
      {issue && (
        <p role={issue.echec ? "alert" : "status"} className={issue.echec ? "text-sm text-brique" : "text-sm"}>
          {issue.message}
        </p>
      )}
    </section>
  );
}
