"use client";

/**
 * « MON STYLE » (D-20d), replié sous les réglages : ses choix en mots, « garder », et revenir à un style d'avant après
 * confirmation. « Mes mots » (X-36) et les logos (D-12b) s'y ajoutent par `children`.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { reglerVideoAction } from "@/app/(studio)/face-camera/actions-reglages";

export interface VueMonStyle {
  numero: number;
  phrase: string;
  precedents: { numero: number; phrase: string }[];
}

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const BOUTON = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-charte-noir/40 px-4 text-sm font-semibold disabled:opacity-60 ${FOCUS}`;

export function MonStyle({ videoId, vue, teint, claude, children }: { videoId: string; vue: VueMonStyle; teint: boolean; claude: boolean; children?: ReactNode }) {
  const router = useRouter();
  const [confirmer, setConfirmer] = useState<number | null>(null);
  const [issue, setIssue] = useState<{ echec: boolean; message: string } | null>(null);
  const [envoi, demarrer] = useTransition();

  function geste(g: { garderPourMesVideos: true } | { garderCeTeint: true } | { reprendreStyle: number }) {
    demarrer(async () => {
      setIssue(null);
      try {
        const r = await reglerVideoAction(videoId, { ...g, numeroLu: vue.numero });
        if (!r.ok) return setIssue({ echec: true, message: r.message });
        const d = r.donnees;
        setIssue({ echec: false, message: "rien" in d ? "Rien à changer." : (d.style?.phrase ?? d.phrase) });
        setConfirmer(null);
        router.refresh();
      } catch {
        setIssue({ echec: true, message: "La connexion a coupé." });
      }
    });
  }

  return (
    <details className="rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      <summary className={`flex min-h-11 cursor-pointer items-center text-sm font-semibold ${FOCUS}`}>Mon style, n° {vue.numero}</summary>
      <div className="space-y-3">
        <p className="break-words text-sm">{vue.phrase}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={envoi} className={BOUTON} onClick={() => geste({ garderPourMesVideos: true })}>
            Garder les choix de cette vidéo
          </button>
          {teint && (
            <button type="button" disabled={envoi} className={BOUTON} onClick={() => geste({ garderCeTeint: true })}>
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
            <h3 className="text-sm font-semibold">Revenir à un style d&apos;avant</h3>
            <ul>
              {vue.precedents.map((s) => (
                <li key={s.numero} className="flex flex-wrap items-center gap-2 py-1">
                  <span className="min-w-0 flex-1 break-words text-sm">
                    n° {s.numero} : {s.phrase}
                  </span>
                  <button type="button" disabled={envoi} aria-label={`Reprendre le style n° ${s.numero}`} className={BOUTON} onClick={() => setConfirmer(s.numero)}>
                    Reprendre
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {confirmer !== null && (
          <div className="space-y-2">
            <p className="text-sm">Vos prochaines vidéos prendront le style n° {confirmer}. Celles déjà faites ne changent pas.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={envoi} className={BOUTON} onClick={() => geste({ reprendreStyle: confirmer })}>
                Oui, revenir
              </button>
              <button type="button" disabled={envoi} className={BOUTON} onClick={() => setConfirmer(null)}>
                Non
              </button>
            </div>
          </div>
        )}
        <p className="text-sm">{claude ? "12 images au plus partent chez Claude, visage masqué." : "Aucune image de vous ne part chez Claude."}</p>
        {children}
      </div>
    </details>
  );
}
