"use client";

/**
 * C-07 : `AvantApres` branché sur ses actions. La planche n'est demandée qu'à l'affichage voulu (`montrer`, ou le
 * bouton) ; tant qu'elle se prépare, elle est relue toutes les 5 s, écran ouvert seulement.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { garderNiveauVisageAction, plancheVisageAction } from "@/app/(studio)/videos/actions-planche-visage";
import type { VuePlanche } from "@/domaine/planche-visage";
import type { NiveauRetouche } from "@/domaine/retouche-visage";
import { AvantApres } from "./AvantApres";
import { resultatDe } from "./resultat-ecran";

const RELECTURE_MS = 5_000;
const PREPARATION: VuePlanche = { etat: "preparation" };

export function AvantApresLie({ videoId, numeroStyle, montrer = false }: { videoId: string; numeroStyle: number; montrer?: boolean }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(montrer);
  const [vue, setVue] = useState<VuePlanche>(PREPARATION);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<string>();

  const charger = useCallback(async () => {
    const r = await resultatDe(() => plancheVisageAction(videoId));
    if ("erreur" in r) {
      setMessage(r.erreur);
      setVue({ etat: "sans-planche", raison: "echec" });
    } else setVue(r.donnees);
  }, [videoId]);

  // Une nouvelle vue « en préparation » relance la minuterie ; toute autre l'arrête.
  useEffect(() => {
    if (!ouvert || vue.etat !== "preparation") return;
    const minuterie = setTimeout(() => void charger(), vue === PREPARATION ? 0 : RELECTURE_MS);
    return () => clearTimeout(minuterie);
  }, [ouvert, vue, charger]);

  async function garder(niveau: NiveauRetouche) {
    setOccupe(true);
    const r = await resultatDe(() => garderNiveauVisageAction(videoId, niveau, numeroStyle));
    setOccupe(false);
    if ("erreur" in r) return setMessage(r.erreur);
    setMessage("Gardé pour vos prochaines vidéos. Celle-ci ne change pas.");
    router.refresh();
  }

  if (!ouvert)
    return (
      <button type="button" className="min-h-11 w-full rounded-full border border-charte-noir/40 bg-charte-ivoire px-4 text-sm font-semibold text-charte-noir" onClick={() => setOuvert(true)}>
        Voir avant / après
      </button>
    );
  return (
    <div className="space-y-2 rounded-carte bg-charte-ivoire p-4 text-charte-noir">
      <AvantApres
        vue={vue}
        occupe={occupe}
        onChoisir={() => setMessage(undefined)}
        onGarder={(n) => void garder(n)}
        onReessayer={() => {
          setMessage(undefined);
          setVue(PREPARATION);
        }}
      />
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
