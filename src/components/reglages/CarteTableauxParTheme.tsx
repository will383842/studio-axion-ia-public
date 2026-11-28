"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { definirTableauxParThemeAction } from "@/app/(studio)/reglages/actions-tableaux-theme";
import { Bouton } from "@/components/ui/Bouton";
import { notifier } from "@/components/ui/Toast";
import { lireCorrespondanceTexte } from "@/domaine/epingles/tableau-theme";

const ID_TEXTE = "tableaux-theme-texte";
const ID_AIDE = "tableaux-theme-aide";

/** Réglages › Pinterest : la correspondance « thème d'article → tableau ». Contrôle local avant envoi ; rien n'est envoyé si le texte est faux. */
export function CarteTableauxParTheme({
  texteInitial,
  tableauxConnus,
  erreurLecture,
}: {
  texteInitial: string;
  tableauxConnus: string[];
  erreurLecture?: string;
}) {
  const router = useRouter();
  const [texte, setTexte] = useState(texteInitial);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [enCours, demarrer] = useTransition();
  const enEnvoi = useRef(false);
  // Recalage sur la base après router.refresh().
  const [baseTexte, setBaseTexte] = useState(texteInitial);
  if (baseTexte !== texteInitial) {
    setBaseTexte(texteInitial);
    setTexte(texteInitial);
  }

  // Avertissement non bloquant : tableau saisi qui n'est pas un tableau public relié (comparaison en minuscules).
  const connus = new Set(tableauxConnus.map((t) => t.toLowerCase()));
  const lu = lireCorrespondanceTexte(texte);
  const avertissements = lu.ok
    ? [...lu.table.values()].filter(({ tableau }) => !connus.has(tableau.toLowerCase())).map(({ tableau }) => tableau)
    : [];
  const nomsAvertis = [...new Set(avertissements)];

  function enregistrer() {
    if (erreurLecture !== undefined || enEnvoi.current) return;
    const controle = lireCorrespondanceTexte(texte);
    if (!controle.ok) {
      setErreurs(controle.erreurs);
      return;
    }
    setErreurs([]);
    enEnvoi.current = true;
    demarrer(async () => {
      try {
        let r;
        try {
          r = await definirTableauxParThemeAction(texte);
        } catch {
          notifier.erreur("Les tableaux n'ont pas été enregistrés. Réessayez.");
          return;
        }
        if (!r.ok) {
          notifier.erreur(r.message);
          return;
        }
        notifier.succes("Tableaux enregistrés");
        router.refresh();
      } finally {
        enEnvoi.current = false;
      }
    });
  }

  return (
    <div className="space-y-5">
      <p className="text-texte-doux text-sm">
        Une ligne par thème d&apos;article : Thème = Nom du tableau. Un thème absent : aucune épingle pour cet article.
      </p>
      {erreurLecture !== undefined && (
        <p role="alert" className="text-brique text-sm">
          {erreurLecture}
        </p>
      )}
      <div className="space-y-1">
        <label htmlFor={ID_TEXTE} className="text-texte-doux text-sm font-semibold">
          Correspondance thème → tableau
        </label>
        <textarea
          id={ID_TEXTE}
          rows={8}
          value={texte}
          aria-describedby={ID_AIDE}
          onChange={(e) => {
            setTexte(e.target.value);
            setErreurs([]);
          }}
          className="rounded-champ border-trait bg-surface-1 text-texte w-full border p-3 font-mono text-xs font-normal"
        />
        <div id={ID_AIDE} className="text-texte-faible text-xs">
          {tableauxConnus.length === 0 ? (
            <p>Aucun tableau public relié : utilisez « Tester » dans « Vos comptes de publication ».</p>
          ) : (
            <>
              <p>Tableaux publics reliés :</p>
              <ul className="list-disc pl-5">
                {tableauxConnus.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        {erreurs.length > 0 && (
          <div role="alert" className="text-brique space-y-1 text-sm">
            {erreurs.map((e, i) => (
              <p key={`${i}-${e}`}>{e}</p>
            ))}
          </div>
        )}
        {nomsAvertis.map((nom) => (
          <p key={nom} role="status" className="text-ambre text-sm">
            « {nom} » n&apos;est pas un tableau public relié : les épingles de ce thème seront refusées à l&apos;import.
          </p>
        ))}
      </div>
      <div className="border-trait border-t pt-3">
        <Bouton variante="secondaire" disabled={enCours || erreurLecture !== undefined} onClick={enregistrer}>
          Enregistrer
        </Bouton>
      </div>
    </div>
  );
}
