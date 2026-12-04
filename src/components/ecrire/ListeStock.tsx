"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { ajouterEntree } from "@/app/(studio)/calendrier/actions/ajouter";
import { archiverEntreeStockAction, planifierEntreeStockAction } from "@/app/(studio)/ecrire/stock/actions";
import { notifier } from "@/components/ui/Toast";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import { filtrerStock, etatDe, reseauxDe, type EtatStock, type MessageStock } from "@/domaine/stock-messages";
import { RESEAUX_TAXONOMIE } from "@/domaine/taxonomie-contenu";
import type { IdReseau } from "@/domaine/types";
import { nomDuReseau } from "@/reseaux/hors-video";

const ETATS: { valeur: EtatStock; libelle: string }[] = [
  { valeur: "en-stock", libelle: "À placer" },
  { valeur: "planifie", libelle: "Planifié" },
  { valeur: "publie", libelle: "Publié" },
];
const RESEAUX = RESEAUX_TAXONOMIE;
const nom = (r: IdReseau) => nomDuReseau(r);

/** Le stock ne garde que le réseau, pas le compte : on le dit à chaque placement. */
export const AVERTISSEMENT_COMPTE_PAR_DEFAUT = "Ce texte est placé sur le compte par défaut du réseau. Vérifiez le compte dans le calendrier.";

export type ResultatPlacement = { ok: true; avertissement: string } | { ok: false; message: string; aConfirmer?: "passe" | "proximite" | "quota" };

/**
 * Place un texte du stock au calendrier : crée l'entrée « proposée » (rien ne part), puis lie le texte à ce créneau.
 * Le compte est le compte par défaut (le stock n'en connaît pas d'autre) ; une date passée ou voisine se confirme d'un clic.
 */
export async function placerTexteDansCalendrier(m: MessageStock, choix: { jour: string; heure: string; reseau: IdReseau; confirmer?: boolean }, cle: string): Promise<ResultatPlacement> {
  const ajout = await ajouterEntree({
    jour: choix.jour,
    heure: choix.heure,
    compteCible: COMPTE_PAR_DEFAUT,
    reseau: choix.reseau,
    textes: { [choix.reseau]: { texte: m.texte, premierCommentaire: "" } },
    cle,
    ...(choix.confirmer ? { confirmerPasse: true, confirmerProximite: true } : {}),
  });
  if (!ajout.ok) return { ok: false, message: ajout.avertissement ?? ajout.message, ...(ajout.aConfirmer ? { aConfirmer: ajout.aConfirmer } : {}) };
  const lien = await planifierEntreeStockAction(m.id, ajout.donnees.id);
  if (!lien.ok) return { ok: false, message: lien.message };
  return { ok: true, avertissement: AVERTISSEMENT_COMPTE_PAR_DEFAUT };
}

/** Archive un texte du stock (rien n'est supprimé) et rend le résultat de l'action. */
export async function archiverTexteStock(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const r = await archiverEntreeStockAction(id);
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}

/** Une ligne « à placer » : deux gestes, « Placer dans le calendrier » (date, heure, réseau) et « Archiver ». */
function GestesTexte({ m }: { m: MessageStock }) {
  const router = useRouter();
  const idForm = useId();
  const reseaux = reseauxDe(m);
  const [ouvert, setOuvert] = useState(false);
  const [jour, setJour] = useState("");
  const [heure, setHeure] = useState("09:00");
  const [reseau, setReseau] = useState<IdReseau | "">(reseaux[0] ?? "");
  const [aConfirmer, setAConfirmer] = useState<string | null>(null);
  const [cle] = useState(() => `stk-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`);
  const [enCours, demarrer] = useTransition();

  function placer(confirmer: boolean) {
    if (!jour || !reseau) return notifier.erreur("Choisissez un jour et un réseau.");
    demarrer(async () => {
      const r = await placerTexteDansCalendrier(m, { jour, heure, reseau, confirmer }, cle);
      if (r.ok) {
        notifier.succes("Texte placé dans le calendrier", r.avertissement);
        setOuvert(false);
        router.refresh();
      } else if (r.aConfirmer) setAConfirmer(r.message);
      else notifier.erreur(r.message);
    });
  }
  function archiver() {
    demarrer(async () => {
      const r = await archiverTexteStock(m.id);
      if (r.ok) {
        notifier.info("Texte archivé");
        router.refresh();
      } else notifier.erreur(r.message);
    });
  }

  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert} aria-controls={idForm} className="min-h-11 rounded-full border border-trait px-4 text-sm font-semibold text-texte hover:border-trait-fort">
          Placer dans le calendrier
        </button>
        <button type="button" onClick={archiver} disabled={enCours} className="min-h-11 rounded-full px-4 text-sm font-semibold text-texte-doux hover:text-texte disabled:opacity-50">
          Archiver
        </button>
      </div>
      {ouvert && (
        <div id={idForm} className="mt-2 space-y-2 rounded-carte border border-trait bg-surface-2 p-3">
          <p className="text-sm text-texte-doux">{AVERTISSEMENT_COMPTE_PAR_DEFAUT}</p>
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label>
              Jour <input type="date" value={jour} onChange={(ev) => { setJour(ev.target.value); setAConfirmer(null); }} />
            </label>
            <label>
              Heure <input type="time" value={heure} onChange={(ev) => { setHeure(ev.target.value); setAConfirmer(null); }} />
            </label>
            {reseaux.length !== 1 && (
              <label>
                Réseau{" "}
                <select value={reseau} onChange={(ev) => setReseau(ev.target.value as IdReseau | "")}>
                  <option value="">Choisir</option>
                  {(reseaux.length ? reseaux : RESEAUX).map((r) => (
                    <option key={r} value={r}>{nom(r)}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {aConfirmer && <p className="text-sm text-ambre">{aConfirmer}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => placer(!!aConfirmer)} disabled={enCours} className="min-h-11 rounded-full bg-orange px-4 text-sm font-semibold text-sur-orange hover:bg-orange-vif disabled:opacity-50">
              {aConfirmer ? "Placer quand même" : "Placer"}
            </button>
            <button type="button" onClick={() => setOuvert(false)} className="min-h-11 rounded-full px-4 text-sm font-semibold text-texte-doux hover:text-texte">
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Textes mis de côté : filtres par réseau, état et échéance. Liste distincte des idées et des scripts. */
export function ListeStock({ entrees }: { entrees: MessageStock[] }) {
  const [reseau, setReseau] = useState<IdReseau | "">("");
  const [etat, setEtat] = useState<EtatStock | "">("en-stock");
  const [avant, setAvant] = useState("");
  const liste = filtrerStock(entrees, { reseau: reseau || undefined, etat: etat || undefined, echeanceAvant: avant || undefined });
  return (
    <section aria-label="Mes textes">
      <div className="flex flex-wrap gap-3">
        <label>
          Réseau{" "}
          <select value={reseau} onChange={(ev) => setReseau(ev.target.value as IdReseau | "")}>
            <option value="">Tous</option>
            {RESEAUX.map((r) => (
              <option key={r} value={r}>{nom(r)}</option>
            ))}
          </select>
        </label>
        <label>
          État{" "}
          <select value={etat} onChange={(ev) => setEtat(ev.target.value as EtatStock | "")}>
            <option value="">Tous</option>
            {ETATS.map((x) => (
              <option key={x.valeur} value={x.valeur}>{x.libelle}</option>
            ))}
          </select>
        </label>
        <label>
          Échéance avant le <input type="date" value={avant} onChange={(ev) => setAvant(ev.target.value)} />
        </label>
      </div>
      {liste.length === 0 ? (
        <p>Aucun texte à placer pour ces critères.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {liste.map((m) => (
            <li key={m.id}>
              <p>{m.texte}</p>
              <p className="text-sm">
                {reseauxDe(m).map(nom).join(", ")} · priorité {m.priorite ?? "normale"}
                {m.echeance ? ` · à faire avant le ${m.echeance}` : ""} · {ETATS.find((x) => x.valeur === etatDe(m))?.libelle}
              </p>
              {etatDe(m) === "en-stock" && <GestesTexte m={m} />}
              {etatDe(m) === "planifie" && m.creneauId && (
                <p className="mt-1 text-sm">
                  <Link href="/calendrier" className="font-semibold text-orange-vif hover:underline">Voir au calendrier</Link>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
