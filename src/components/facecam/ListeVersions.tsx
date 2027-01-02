"use client";

/**
 * Les versions d'une vidéo face caméra (fiche X-21), repliées. « Regarder » ne change rien ; « Revenir » demande une
 * confirmation. Aucun effacement. Posé nulle part pour l'instant.
 */
import { useState } from "react";
import { lectureDeLaVersionAction, revenirAVersionAction, versionsDeLaVideoAction } from "@/app/(studio)/videos/actions-facecam";
import { cn } from "@/lib/cn";
import { formateurDate } from "@/lib/intl";
import { horloge } from "@/moteurs/montage-facecam/monteur/temps";
import type { LigneVersion, VueVersions } from "@/services/versions-facecam";

const FOCUS = "focus-visible:outline-3 focus-visible:outline-charte-orange";
const BOUTON = cn("min-h-11 min-w-11 rounded-carte border border-charte-noir px-3 text-sm font-semibold disabled:opacity-50", FOCUS);
const LIGNES_VUES = 10;

// Heure de Paris, au serveur comme à l'écran.
const JOUR = formateurDate("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" });
const HEURE = formateurDate("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

function quand(iso: string): string {
  const d = new Date(iso);
  const jour = JOUR.format(d) === JOUR.format(new Date()) ? "aujourd'hui" : JOUR.format(d);
  return `${jour} ${HEURE.format(d)}`;
}

export function ListeVersions({ videoId, vue }: { videoId: string; vue: VueVersions }) {
  const [courante, setCourante] = useState(vue);
  const [recue, setRecue] = useState(vue);
  const [regardee, setRegardee] = useState<{ numero: number; adresse: string } | null>(null);
  const [aConfirmer, setAConfirmer] = useState<string | null>(null);
  const [tout, setTout] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Une vue rafraîchie par le serveur remplace la précédente. Elle ne détaille que les premières lignes : liste repliée.
  if (vue !== recue) {
    setRecue(vue);
    setCourante(vue);
    setTout(false);
  }

  const { lignes, enFabrication, publiee } = courante;
  const choisie = lignes.find((l) => l.choisie);
  const vues = tout ? lignes : lignes.slice(0, LIGNES_VUES);
  const plusieurs = lignes.length > 1;

  async function agir(geste: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    setOccupe(true);
    setMessage(null);
    try {
      const r = await geste();
      if (!r.ok) setMessage(r.message);
    } catch {
      setMessage("La demande n'est pas partie. Rien n'a changé.");
    } finally {
      setOccupe(false);
    }
  }

  const regarder = (l: LigneVersion) =>
    agir(async () => {
      const r = await lectureDeLaVersionAction(videoId, l.id);
      if (r.ok) setRegardee(r.donnees);
      return r;
    });

  const revenir = (l: LigneVersion) =>
    agir(async () => {
      const r = await revenirAVersionAction(videoId, l.id);
      setAConfirmer(null);
      if (r.ok) {
        setCourante({ ...courante, lignes: lignes.map((x) => ({ ...x, choisie: x.id === l.id })) });
        setRegardee(null);
        setMessage(r.donnees.phrase);
      }
      return r;
    });

  const voirLesAutres = () =>
    agir(async () => {
      const r = await versionsDeLaVideoAction(videoId, true);
      if (r.ok) {
        setCourante(r.donnees);
        setTout(true);
      }
      return r;
    });

  return (
    <section aria-label="Versions de la vidéo" className="rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      <details>
        <summary className={cn("flex min-h-11 cursor-pointer items-center text-base font-semibold", FOCUS)}>{`${lignes.length} version${lignes.length > 1 ? "s" : ""}`}</summary>
        {regardee && (
          <div className="mt-2">
            <p role="status" className="text-sm font-semibold">{`Vous regardez la version ${regardee.numero}. La version choisie est la ${choisie?.numero}.`}</p>
            <p className="text-sm">{`Télécharger et Publier portent toujours sur la version ${choisie?.numero}.`}</p>
            <video src={regardee.adresse} controls controlsList="nodownload" playsInline aria-label={`Version ${regardee.numero}`} className="mt-2 max-h-96 w-full rounded-carte" />
            <button type="button" onClick={() => setRegardee(null)} className={cn(BOUTON, "mt-2")}>{`Revenir à la ${choisie?.numero}`}</button>
          </div>
        )}
        <ul>
          {vues.map((l) => (
            <li key={l.id} className="border-t border-charte-noir/15 py-3">
              <p className="text-sm font-semibold tabular-nums">
                {[`Version ${l.numero}`, quand(l.creeLe), ...(l.dureeSec ? [horloge(l.dureeSec)] : []), ...(l.choisie ? ["celle-ci"] : [])].join(", ")}
              </p>
              {l.changements.length > 0 && <p className="text-sm break-words">{[...l.changements, ...(l.autres ? [`et ${l.autres} autres`] : [])].join(" · ")}</p>}
              {l.refus ? (
                <p className="text-sm">{l.refus}</p>
              ) : aConfirmer === l.id ? (
                <div className="mt-2">
                  <p className="text-sm">
                    {[
                      `La version ${l.numero} redevient la vidéo choisie.${choisie ? ` La version ${choisie.numero} reste ici.` : ""}`,
                      enFabrication ? "Une nouvelle version est en fabrication : elle prendra la place à la fin." : `Vos prochaines modifications partiront de la version ${l.numero}.`,
                      ...(publiee ? ["La vidéo déjà publiée ne change pas."] : []),
                    ].join(" ")}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={occupe} onClick={() => revenir(l)} className={cn(BOUTON, "bg-charte-orange text-(--sur-orange)")}>{`Oui, revenir à la version ${l.numero}`}</button>
                    <button type="button" disabled={occupe} onClick={() => setAConfirmer(null)} className={BOUTON}>Non</button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" disabled={occupe} aria-label={`Regarder la version ${l.numero}`} onClick={() => regarder(l)} className={BOUTON}>Regarder</button>
                  {plusieurs && !l.choisie && (
                    <button type="button" disabled={occupe} aria-label={`Revenir à la version ${l.numero}`} onClick={() => setAConfirmer(l.id)} className={BOUTON}>Revenir à celle-ci</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {!tout && lignes.length > LIGNES_VUES && (
          <button type="button" disabled={occupe} onClick={voirLesAutres} className={BOUTON}>Voir les autres</button>
        )}
      </details>
      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    </section>
  );
}
