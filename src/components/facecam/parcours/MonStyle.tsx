"use client";

/** D-20d : « Mon style », replié. « Garder » change les vidéos SUIVANTES ; les vidéos faites ne bougent jamais. */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reglerVideoAction } from "@/app/(studio)/face-camera/actions-reglages";
import { retirerHabitudeAction } from "@/app/(studio)/videos/actions-facecam";
import type { VueMonStyle } from "@/services/mon-style-facecam";
import { resultatDe } from "./resultat-ecran";

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const BOUTON = `min-h-11 rounded-full border border-charte-noir/40 px-4 text-sm font-semibold text-charte-noir disabled:opacity-60 ${FOCUS}`;
const TITRE = "text-sm font-semibold";

export interface ProprietesMonStyle {
  vue: VueMonStyle;
  occupe: boolean;
  /** Numéro du style d'avant en attente de confirmation. */
  confirme?: number;
  issue?: { echec: boolean; message: string } | null;
  onGarder: () => void;
  onTeint: () => void;
  onDemanderRetour: (numero: number | undefined) => void;
  onRevenir: (numero: number) => void;
  onRetirer: (id: string) => void;
}

export function EcranMonStyle({ vue, occupe, confirme, issue, onGarder, onTeint, onDemanderRetour, onRevenir, onRetirer }: ProprietesMonStyle) {
  const habitudes = (titre: string, liste: VueMonStyle["retenu"], geste: string) =>
    liste.length > 0 && (
      <div className="space-y-1">
        <h3 className={TITRE}>{titre}</h3>
        <ul className="space-y-2">
          {liste.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{h.texte}</span>
              <button type="button" className={BOUTON} disabled={occupe} onClick={() => onRetirer(h.id)}>
                {geste}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <details className="rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      <summary className={`flex min-h-11 cursor-pointer items-center text-sm font-semibold ${FOCUS}`}>Mon style, n° {vue.numero}</summary>
      <div className="space-y-3">
        <ul className="text-sm">
          {vue.lignes.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BOUTON} disabled={occupe} onClick={onGarder}>
            Garder les choix de cette vidéo
          </button>
          {vue.teintPossible && (
            <button type="button" className={BOUTON} disabled={occupe} onClick={onTeint}>
              Garder ce teint
            </button>
          )}
        </div>
        {vue.precedents.length > 0 && (
          <div className="space-y-1">
            <h3 className={TITRE}>Revenir à un style d’avant</h3>
            <ul className="space-y-2">
              {vue.precedents.map((p) => (
                <li key={p.numero} className="space-y-1 text-sm">
                  <button type="button" className={BOUTON} disabled={occupe} onClick={() => onDemanderRetour(p.numero)}>
                    Style n° {p.numero}
                  </button>
                  <p>{p.phrase}</p>
                  {confirme === p.numero && (
                    <div className="space-y-1">
                      <p>Vos prochaines vidéos prendront le style n° {p.numero}. Celles déjà faites ne changent pas.</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={BOUTON} disabled={occupe} onClick={() => onRevenir(p.numero)}>
                          Confirmer
                        </button>
                        <button type="button" className={BOUTON} onClick={() => onDemanderRetour(undefined)}>
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {habitudes("Ce que j’ai retenu", vue.retenu, "Retirer")}
        {habitudes("Ce que vous avez refusé", vue.refuses, "Me le reproposer")}
        <p className="text-sm">{vue.imagesClaude === "aucune" ? "Aucune image de vous ne part chez Claude." : "12 images au plus partent, visage masqué."}</p>
        {issue && (
          <p role={issue.echec ? "alert" : "status"} className={issue.echec ? "text-sm text-brique" : "text-sm"}>
            {issue.message}
          </p>
        )}
      </div>
    </details>
  );
}

export function MonStyle({ videoId, vue }: { videoId: string; vue: VueMonStyle }) {
  const router = useRouter();
  const [confirme, setConfirme] = useState<number>();
  const [issue, setIssue] = useState<ProprietesMonStyle["issue"]>(null);
  const [occupe, demarrer] = useTransition();

  function garder(geste: Record<string, unknown>) {
    demarrer(async () => {
      setIssue(null);
      const r = await resultatDe(() => reglerVideoAction(videoId, { ...geste, numeroLu: vue.numero }));
      if ("erreur" in r) return setIssue({ echec: true, message: r.erreur });
      setConfirme(undefined);
      setIssue({ echec: false, message: "style" in r.donnees && r.donnees.style ? r.donnees.style.phrase : "Rien à changer." });
      router.refresh();
    });
  }

  function retirer(id: string) {
    demarrer(async () => {
      setIssue(null);
      const r = await resultatDe(() => retirerHabitudeAction(id));
      if ("erreur" in r) return setIssue({ echec: true, message: r.erreur });
      router.refresh();
    });
  }

  return (
    <EcranMonStyle
      vue={vue}
      occupe={occupe}
      confirme={confirme}
      issue={issue}
      onGarder={() => garder({ garderPourMesVideos: true })}
      onTeint={() => garder({ garderCeTeint: true })}
      onDemanderRetour={setConfirme}
      onRevenir={(n) => garder({ reprendreStyle: n })}
      onRetirer={retirer}
    />
  );
}
