"use client";

/** X-36 : « Mes mots » (la liste), et sur la page d'une vidéo les mots douteux à corriger par le monteur. */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ajouterMotAction, retirerMotAction } from "@/app/(studio)/face-camera/actions-mots";
import { discuterAvecMonteurAction } from "@/app/(studio)/videos/actions-facecam";

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const BOUTON = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#2A2520]/40 px-4 text-sm font-semibold disabled:opacity-60 ${FOCUS}`;

export function MesMots({ mots: recus }: { mots: string[] }) {
  const [mots, setMots] = useState(recus);
  const [saisie, setSaisie] = useState("");
  const [echec, setEchec] = useState("");
  const [envoi, demarrer] = useTransition();

  function changer(action: () => ReturnType<typeof ajouterMotAction>, apres?: () => void) {
    demarrer(async () => {
      setEchec("");
      try {
        const r = await action();
        if (!r.ok) return setEchec(r.message);
        setMots(r.donnees);
        apres?.();
      } catch {
        setEchec("La connexion a coupé.");
      }
    });
  }

  return (
    <section aria-label="Mes mots" className="space-y-2">
      <h3 className="text-sm font-semibold">Mes mots</h3>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (saisie.trim()) changer(() => ajouterMotAction(saisie), () => setSaisie(""));
        }}
      >
        <input aria-label="Un mot à bien écrire" value={saisie} onChange={(e) => setSaisie(e.target.value)} className={`min-h-11 min-w-0 flex-1 rounded-full border border-[#2A2520]/40 bg-[#FAF8F3] px-4 text-base text-[#14100E] ${FOCUS}`} />
        <button type="submit" disabled={envoi || !saisie.trim()} className={BOUTON}>
          {envoi ? "J'envoie…" : "Ajouter"}
        </button>
      </form>
      {echec && (
        <p role="alert" className="text-sm font-semibold">
          {echec}
        </p>
      )}
      {mots.length === 0 ? (
        <p className="text-sm">Aucun mot pour l&apos;instant.</p>
      ) : (
        <ul>
          {mots.map((m) => (
            <li key={m} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 break-words text-sm">{m}</span>
              <button type="button" disabled={envoi} aria-label={`Retirer : ${m}`} className={BOUTON} onClick={() => changer(() => retirerMotAction(m))}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const instant = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function MotsAVerifier({ videoId, douteux }: { videoId: string; douteux: { lu: string; propose: string; debutSec: number }[] }) {
  const router = useRouter();
  const [ecartes, setEcartes] = useState<string[]>([]);
  const [echec, setEchec] = useState("");
  const [annonce, setAnnonce] = useState("");
  const [envoi, demarrer] = useTransition();
  const cle = (m: { lu: string; debutSec: number }) => `${m.lu} ${m.debutSec}`;
  const restants = douteux.filter((m) => !ecartes.includes(cle(m)));
  if (!restants.length && !annonce) return null;

  function corriger(m: (typeof restants)[number]) {
    demarrer(async () => {
      setEchec("");
      setAnnonce("");
      try {
        const r = await discuterAvecMonteurAction(videoId, `écris « ${m.propose} » et pas « ${m.lu} »`);
        if (!r.ok) return setEchec(r.message);
        const { texte, versionId, proposition } = r.donnees.monteur;
        setAnnonce(proposition ? `${texte} Touchez « Lancer » dans la discussion.` : texte);
        // Sans version en route, rien n'est corrigé : la question reste.
        if (versionId) setEcartes((e) => [...e, cle(m)]);
        router.refresh();
      } catch {
        setEchec("La connexion a coupé.");
      }
    });
  }

  return (
    <section aria-label="Mots à vérifier" className="space-y-2 rounded-carte border border-[#2A2520]/20 bg-[#FAF8F3] p-4 text-[#14100E]">
      <h2 className="text-base font-semibold">À vérifier</h2>
      <ul className="space-y-2">
        {restants.map((m) => (
          <li key={cle(m)} className="space-y-1">
            <p className="break-words text-sm">
              J&apos;ai lu « {m.lu} » à {instant(m.debutSec)}. Vouliez-vous « {m.propose} » ?
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={envoi} className={BOUTON} onClick={() => corriger(m)}>
                Oui, corriger
              </button>
              <button type="button" disabled={envoi} className={BOUTON} onClick={() => setEcartes((e) => [...e, cle(m)])}>
                Non
              </button>
            </div>
          </li>
        ))}
      </ul>
      {annonce && (
        <p role="status" className="text-sm font-semibold">
          {annonce}
        </p>
      )}
      {echec && (
        <p role="alert" className="text-sm font-semibold">
          {echec}
        </p>
      )}
    </section>
  );
}
