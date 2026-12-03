"use client";

// Guide livre S5 : aperçu du livre (schéma v2) bloc par bloc, EN LECTURE SEULE. Seul geste : « Valider », qui envoie
// l'empreinte du texte affiché (le serveur refuse si le brouillon a changé entre-temps).
import { useState } from "react";
import { Bouton } from "@/components/ui/Bouton";
import { CaseACocher } from "@/components/ui/CaseACocher";
import type { ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";

export const TEXTES_LIVRE = {
  titreApercu: "Aperçu du livre",
  lectureSeule: "Lecture seule : pour changer le texte, rédigez une nouvelle version.",
  resume: "En résumé",
  chiffres: "En chiffres",
  chapitres: "Chapitres",
  aRetenir: "À retenir",
  exemples: "Exemples par métier",
  modeles: "Modèles à copier",
  liste: "Liste de vérification",
  plan: "Plan sur 30 jours",
  faq: "Questions fréquentes",
  toutLu: "J'ai tout lu",
  toutLuDetail: "Cochez après avoir relu le livre en entier.",
  valider: "Valider ce livre",
  erreur: "Une erreur est survenue : rien n'a été validé. Réessayez.",
} as const;
const T = TEXTES_LIVRE;

export type ResultatValidationLivre = { ok: boolean; phrase: string };
export interface LivreAffiche {
  version: number;
  empreinte: string;
  contenu: ContenuGuideV2;
}
export interface PropsApercuLivre {
  livre: LivreAffiche;
  /** « À valider » : le bouton est proposé ; « Validé » : lecture seule sans bouton. */
  statut: string;
  /** Nombre de pages du PDF, quand il est connu. */
  pages?: number | null;
  valider: (version: number, empreinte: string, toutLu: boolean) => Promise<ResultatValidationLivre>;
  onChange?: () => void;
}

const TITRE = "text-base font-semibold text-orange";

function Bloc({ titre, enfants }: { titre: string; enfants: React.ReactNode }) {
  return (
    <section aria-label={titre} className="space-y-2">
      <h4 className={TITRE}>{titre}</h4>
      {enfants}
    </section>
  );
}
const Puces = ({ items }: { items: readonly string[] }) => (
  <ul className="list-disc space-y-1 pl-5">
    {items.map((x, i) => (
      <li key={i}>{x}</li>
    ))}
  </ul>
);

export function ApercuLivre({ livre, statut, pages, valider, onChange }: PropsApercuLivre) {
  const c = livre.contenu;
  const [toutLu, setToutLu] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  async function lancer() {
    setEnCours(true);
    try {
      const r = await valider(livre.version, livre.empreinte, toutLu);
      setMessage({ ok: r.ok, texte: r.phrase });
      if (r.ok) onChange?.();
    } catch {
      setMessage({ ok: false, texte: T.erreur });
    } finally {
      setEnCours(false);
    }
  }

  return (
    <article aria-label={T.titreApercu} className="space-y-5 rounded-carte border border-trait bg-surface-2 p-4 text-sm text-texte">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase text-orange">
          {T.titreApercu} · version {livre.version}
          {pages ? ` · ${pages} ${pages === 1 ? "page" : "pages"}` : ""}
        </p>
        <h3 className="text-lg font-semibold">{c.titre}</h3>
        <p className="text-texte-doux">{c.sousTitre}</p>
        <p>{c.promesse}</p>
        <p className="text-texte-doux">{c.pourQui}</p>
        <p className="text-xs text-texte-faible">{T.lectureSeule}</p>
      </header>

      <Bloc titre={T.resume} enfants={<Puces items={c.resume} />} />

      {c.chiffres.length > 0 && (
        <Bloc
          titre={T.chiffres}
          enfants={
            <ul className="space-y-2">
              {c.chiffres.map((x) => (
                <li key={x.ref}>
                  <span className="font-semibold text-orange">{x.valeur}</span> {x.libelle}
                  <br />
                  <span className="text-xs text-texte-faible">
                    Source : {x.url.startsWith("https://") ? <a className="underline" href={x.url} target="_blank" rel="noopener noreferrer">{x.source}</a> : x.source} ({x.datePublication})
                  </span>
                </li>
              ))}
            </ul>
          }
        />
      )}

      <Bloc
        titre={T.chapitres}
        enfants={
          <div className="space-y-4">
            {c.chapitres.map((ch, i) => (
              <div key={i} className="space-y-2 border-l-2 border-orange pl-3">
                <h5 className="font-semibold">{i + 1}. {ch.titre}</h5>
                <p className="text-texte-doux">{ch.intro}</p>
                {ch.paragraphes.map((p, j) => (
                  <p key={j}>{p}</p>
                ))}
                {ch.etapes.length > 0 && (
                  <ol className="list-decimal space-y-1 pl-5">
                    {ch.etapes.map((e, j) => (
                      <li key={j}>
                        <span className="font-semibold">{e.titre}</span> {e.texte}
                      </li>
                    ))}
                  </ol>
                )}
                {ch.encadres.map((e, j) => (
                  <aside key={j} className="rounded-champ border border-trait bg-surface-1 p-2">
                    <p className="font-semibold">{e.titre}</p>
                    <p>{e.texte}</p>
                  </aside>
                ))}
                <div>
                  <p className="font-semibold text-orange">{T.aRetenir}</p>
                  <Puces items={ch.aRetenir} />
                </div>
              </div>
            ))}
          </div>
        }
      />

      <Bloc
        titre={T.exemples}
        enfants={
          <div className="space-y-3">
            {c.exemplesMetiers.map((m, i) => (
              <div key={i} className="space-y-1">
                <p className="font-semibold">{m.metier}</p>
                <p>{m.situation}</p>
                <p>{m.demarche}</p>
                <p className="text-texte-doux">{m.effetObserve}</p>
              </div>
            ))}
          </div>
        }
      />

      <Bloc
        titre={T.modeles}
        enfants={
          <div className="space-y-3">
            {c.modeles.map((m, i) => (
              <div key={i} className="space-y-1">
                <p className="font-semibold">{m.titre}</p>
                <p className="text-texte-doux">{m.usage}</p>
                <pre className="whitespace-pre-wrap rounded-champ border border-trait bg-surface-1 p-2 font-sans">{m.texte}</pre>
              </div>
            ))}
          </div>
        }
      />

      <Bloc titre={T.liste} enfants={<Puces items={c.checklist} />} />

      <Bloc
        titre={T.plan}
        enfants={
          <ol className="space-y-2">
            {c.plan30.map((s, i) => (
              <li key={i}>
                <p className="font-semibold">Semaine {i + 1} : {s.objectif}</p>
                <Puces items={s.actions} />
              </li>
            ))}
          </ol>
        }
      />

      <Bloc
        titre={T.faq}
        enfants={
          <dl className="space-y-2">
            {c.faq.map((q, i) => (
              <div key={i}>
                <dt className="font-semibold">{q.question}</dt>
                <dd>{q.reponse}</dd>
              </div>
            ))}
          </dl>
        }
      />

      {statut !== "Validé" && (
        <div className="space-y-3 border-t border-trait pt-4">
          <CaseACocher libelle={T.toutLu} detail={T.toutLuDetail} coche={toutLu} desactive={enCours} onChange={setToutLu} />
          <Bouton type="button" disabled={enCours || !toutLu} onClick={lancer}>
            {T.valider}
          </Bouton>
        </div>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-texte" : "text-sm font-semibold text-brique"}>
          {message.texte}
        </p>
      )}
    </article>
  );
}
