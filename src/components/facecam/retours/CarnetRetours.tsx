"use client";

/**
 * X-19c : le carnet de remarques. Les gestes sont reçus en propriétés : aucune action n'est importée ici, et aucune
 * réponse du monteur n'est affichée (elle arrive dans le fil). Posé dans la page par une étape suivante.
 */
import { useEffect, useRef, useState } from "react";
import { ajouterTexte, DicteeMaison } from "@/components/facecam/dictee-maison";
import { lireTemps, mettreEnPause } from "@/components/videos/tempsLecture";
import { REMARQUES } from "@/domaine/remarques-facecam";
import type { Id } from "@/domaine/types";
import type { Resultat } from "@/services/_commun";
import type { VueRemarque } from "@/services/remarques-facecam";
import { BarreRetours, instant } from "./BarreRetours";

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const BOUTON = `inline-flex min-h-11 items-center justify-center rounded-full border border-charte-noir/40 px-4 text-sm font-semibold text-charte-noir disabled:opacity-60 ${FOCUS}`;
const PRINCIPAL = `inline-flex min-h-14 w-full items-center justify-center rounded-full bg-charte-orange px-5 text-base font-semibold text-sur-orange disabled:opacity-60 ${FOCUS}`;
const ZONE = `block w-full resize-none rounded-champ border border-charte-noir/40 bg-charte-ivoire p-3 text-base text-charte-noir ${FOCUS}`;

/** Une remarque coupée n'a plus de place : elle garde son rang d'origine. */
const rang = (r: VueRemarque) => ("sec" in r.place ? r.place.sec : r.dansMontageSec);

export interface ProprietesCarnetRetours {
  versionId: Id;
  remarques: VueRemarque[];
  ajouter: (x: { versionId: Id; dansMontageSec: number; texte: string }) => Promise<Resultat<VueRemarque[]>>;
  modifier: (id: Id, texte: string) => Promise<Resultat<VueRemarque[]>>;
  retirer: (id: Id) => Promise<Resultat<VueRemarque[]>>;
  envoyerRemarques: (ids: Id[]) => Promise<Resultat<{ remarques: VueRemarque[] }>>;
  possible: boolean;
  /** La dictée est permise par le serveur. */
  dictee?: boolean;
  videoId?: Id;
  onEnvoyee?: () => void;
}

export function CarnetRetours(p: ProprietesCarnetRetours) {
  const [liste, setListe] = useState(p.remarques);
  const [recues, setRecues] = useState(p.remarques);
  if (recues !== p.remarques) {
    setRecues(p.remarques);
    setListe(p.remarques);
  }
  /** `id` absent : remarque neuve, à l'instant figé `sec`. */
  const [saisie, setSaisie] = useState<{ id?: Id; sec: number; texte: string } | null>(null);
  const [evidence, setEvidence] = useState<Id[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const verrou = useRef(false);
  const parti = useRef(false);
  const gestes = useRef<HTMLDivElement>(null);
  useEffect(() => {
    parti.current = false;
    return () => {
      parti.current = true;
    };
  }, []);

  /** Un geste à la fois : le double appui est sans effet. */
  async function faire<T>(geste: () => Promise<Resultat<T>>, reussi: (d: T) => void) {
    if (verrou.current) return;
    verrou.current = true;
    setOccupe(true);
    setErreur("");
    try {
      const r = await geste();
      if (r.ok) reussi(r.donnees);
      else setErreur(r.message);
    } catch {
      setErreur("La connexion a coupé.");
    }
    verrou.current = false;
    setOccupe(false);
  }

  function noter() {
    mettreEnPause();
    setErreur("");
    setSaisie({ sec: lireTemps(), texte: "" });
  }

  function enregistrer() {
    if (!saisie?.texte.trim()) return;
    const { id, sec, texte } = saisie;
    void faire(
      () => (id ? p.modifier(id, texte) : p.ajouter({ versionId: p.versionId, dansMontageSec: sec, texte })),
      (d) => {
        setListe(d);
        setSaisie(null);
      },
    );
  }

  const aEnvoyer = liste.filter((r) => r.etat === "a_envoyer");

  return (
    <section aria-label="Mes remarques" className="space-y-3 rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      <BarreRetours remarques={liste} onToucher={setEvidence} />

      {saisie ? (
        <div className="space-y-2">
          <label className="block space-y-1 text-sm font-semibold">
            <span>Votre remarque à {instant(saisie.sec)}</span>
            <textarea
              className={ZONE}
              rows={3}
              autoFocus
              value={saisie.texte}
              onChange={(e) => setSaisie({ ...saisie, texte: e.target.value })}
              // Le clavier du téléphone monte après le focus : les boutons sont ramenés à l'écran.
              onFocus={() => setTimeout(() => gestes.current?.scrollIntoView({ block: "nearest" }), 300)}
            />
          </label>
          <p className="text-sm tabular-nums">
            {saisie.texte.length} / {REMARQUES.texteMax}
          </p>
          <div ref={gestes} className="flex flex-wrap gap-2">
            {p.dictee && <DicteeMaison videoId={p.videoId} disabled={occupe} onTexte={(t) => setSaisie((s) => s && { ...s, texte: ajouterTexte(s.texte, t) })} />}
            <button type="button" className={BOUTON} disabled={occupe || !saisie.texte.trim()} onClick={enregistrer}>
              {saisie.id ? "Enregistrer" : "Ajouter"}
            </button>
            <button type="button" className={BOUTON} disabled={occupe} onClick={() => setSaisie(null)}>
              Annuler
            </button>
          </div>
        </div>
      ) : p.possible ? (
        <button type="button" className={BOUTON} disabled={occupe} onClick={noter}>
          Une remarque ici
        </button>
      ) : (
        <p className="text-sm">Disponible quand la vidéo est prête.</p>
      )}

      {erreur && (
        <p role="alert" className="text-sm font-semibold">
          {erreur}
        </p>
      )}

      {liste.length === 0 ? (
        <p className="text-sm">Aucune remarque</p>
      ) : (
        <ul className="space-y-2">
          {[...liste]
            .sort((a, b) => rang(a) - rang(b))
            .map((r) => (
              <li key={r.id} aria-current={evidence.includes(r.id) || undefined} className={`space-y-1 rounded-xl border p-2 ${evidence.includes(r.id) ? "border-2 border-charte-orange" : "border-charte-noir/15"}`}>
                <p className="break-words text-sm">
                  <span className="font-semibold tabular-nums">{"sec" in r.place ? instant(r.place.sec) : "Ce passage n'est plus dans la vidéo"}</span> · {r.texte}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {r.etat === "envoyee" ? (
                    <span className="text-sm">Envoyée</span>
                  ) : (
                    <button type="button" className={BOUTON} disabled={occupe || !p.possible} onClick={() => setSaisie({ id: r.id, sec: rang(r), texte: r.texte })}>
                      Modifier
                    </button>
                  )}
                  <button type="button" className={BOUTON} disabled={occupe} onClick={() => void faire(() => p.retirer(r.id), setListe)}>
                    Retirer
                  </button>
                </div>
              </li>
            ))}
        </ul>
      )}

      {p.possible && aEnvoyer.length > 0 && (
        <button
          type="button"
          className={PRINCIPAL}
          disabled={occupe}
          onClick={() =>
            void faire(
              () => p.envoyerRemarques(aEnvoyer.map((r) => r.id)),
              (d) => {
                setListe(d.remarques);
                if (!parti.current) p.onEnvoyee?.();
              },
            )
          }
        >
          {aEnvoyer.length === 1 ? "Envoyer ma remarque" : `Envoyer mes ${aEnvoyer.length} remarques`}
        </button>
      )}
    </section>
  );
}
