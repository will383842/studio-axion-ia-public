"use client";

/**
 * « MON STYLE » (D-20d), replié sous les réglages : ses choix en mots, « garder », revenir à un style d'avant après
 * confirmation, et ce qui a été retenu ou refusé (X-34). « Garder » change les vidéos SUIVANTES ; les vidéos faites ne
 * bougent jamais. « Mes mots » (X-36) et les logos (D-12b) s'y ajoutent par `children`.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { reglerVideoAction } from "@/app/(studio)/face-camera/actions-reglages";
import { retirerHabitudeAction } from "@/app/(studio)/videos/actions-facecam";
import type { VueMonStyle as VueComplete } from "@/services/mon-style-facecam";
import { resultatDe } from "./resultat-ecran";

/** La vue du service, ou, s'il ne répond pas, la phrase seule du style courant. */
export type VueMonStyle = Pick<VueComplete, "numero" | "precedents"> & Partial<VueComplete> & { phrase?: string };

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const BOUTON = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-charte-noir/40 px-4 text-sm font-semibold disabled:opacity-60 ${FOCUS}`;
const TITRE = "text-sm font-semibold";

interface Communes {
  teint?: boolean;
  claude?: boolean;
  children?: ReactNode;
}

export interface ProprietesMonStyle extends Communes {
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

/** Sans crochet : `MonStyle` l'appelle comme une fonction. */
export function EcranMonStyle({ vue, teint = vue.teintPossible === true, claude = vue.imagesClaude === "masquees", children, occupe, confirme, issue, onGarder, onTeint, onDemanderRetour, onRevenir, onRetirer }: ProprietesMonStyle) {
  const habitudes = (titre: string, liste: VueMonStyle["retenu"], geste: string) =>
    !!liste?.length && (
      <div className="space-y-1">
        <h3 className={TITRE}>{titre}</h3>
        <ul className="space-y-2">
          {liste.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0 break-words">{h.texte}</span>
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
        {vue.lignes ? (
          <ul className="text-sm">
            {vue.lignes.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        ) : (
          <p className="break-words text-sm">{vue.phrase}</p>
        )}
        {!!vue.charte?.length && (
          <ul className="text-sm">
            {vue.charte.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={occupe} className={BOUTON} onClick={onGarder}>
            Garder les choix de cette vidéo
          </button>
          {teint && (
            <button type="button" disabled={occupe} className={BOUTON} onClick={onTeint}>
              Garder ce teint
            </button>
          )}
        </div>
        {issue && (
          <p role={issue.echec ? "alert" : "status"} className="text-sm font-semibold">
            {issue.message}
          </p>
        )}
        {vue.precedents.length > 0 && (
          <div>
            <h3 className={TITRE}>Revenir à un style d’avant</h3>
            <ul>
              {vue.precedents.map((s) => (
                <li key={s.numero} className="flex flex-wrap items-center gap-2 py-1">
                  <span className="min-w-0 flex-1 break-words text-sm">
                    {`n° ${s.numero}${s.date ? `, du ${s.date}` : ""} : ${s.phrase}`}
                  </span>
                  <button type="button" disabled={occupe} aria-label={`Reprendre le style n° ${s.numero}`} className={BOUTON} onClick={() => onDemanderRetour(s.numero)}>
                    Reprendre
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {confirme !== undefined && (
          <div className="space-y-2">
            <p className="text-sm">Vos prochaines vidéos prendront le style n° {confirme}. Celles déjà faites ne changent pas.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={occupe} className={BOUTON} onClick={() => onRevenir(confirme)}>
                Oui, revenir
              </button>
              <button type="button" disabled={occupe} className={BOUTON} onClick={() => onDemanderRetour(undefined)}>
                Non
              </button>
            </div>
          </div>
        )}
        {habitudes("Ce que j’ai retenu", vue.retenu, "Retirer")}
        {habitudes("Ce que vous avez refusé", vue.refuses, "Me le reproposer")}
        <p className="text-sm">{claude ? "12 images au plus partent chez Claude, visage masqué." : "Aucune image de vous ne part chez Claude."}</p>
        {children}
      </div>
    </details>
  );
}

export function MonStyle({ videoId, vue, ...communes }: { videoId: string; vue: VueMonStyle } & Communes) {
  const router = useRouter();
  const [confirme, setConfirme] = useState<number>();
  const [issue, setIssue] = useState<ProprietesMonStyle["issue"]>(null);
  const [occupe, demarrer] = useTransition();

  function garder(geste: { garderPourMesVideos: true } | { garderCeTeint: true } | { reprendreStyle: number }) {
    demarrer(async () => {
      setIssue(null);
      const r = await resultatDe(() => reglerVideoAction(videoId, { ...geste, numeroLu: vue.numero }));
      if ("erreur" in r) return setIssue({ echec: true, message: r.erreur });
      const d = r.donnees;
      setIssue({ echec: false, message: "rien" in d ? "Rien à changer." : (d.style?.phrase ?? d.phrase) });
      setConfirme(undefined);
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

  return EcranMonStyle({
    ...communes,
    vue,
    occupe,
    confirme,
    issue,
    onGarder: () => garder({ garderPourMesVideos: true }),
    onTeint: () => garder({ garderCeTeint: true }),
    onDemanderRetour: setConfirme,
    onRevenir: (n) => garder({ reprendreStyle: n }),
    onRetirer: retirer,
  });
}
