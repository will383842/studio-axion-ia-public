"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { ajouterEntree } from "@/app/(studio)/calendrier/actions/ajouter";
import { archiverEntreeStockAction, listerComptesStockAction, planifierEntreeStockAction } from "@/app/(studio)/ecrire/stock/actions";
import { repereDe, type CanalRepere } from "@/components/calendrier/comptes-calendrier";
import { empreinteTexte } from "./BoutonMettreEnStock";
import { notifier } from "@/components/ui/Toast";
import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import { comptesDe, filtrerStock, etatDe, reseauxDe, type EtatStock, type MessageStock } from "@/domaine/stock-messages";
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

/** Sans compte stocké ni coché, le texte est placé sur le compte par défaut du réseau : on le dit à chaque placement. */
export const AVERTISSEMENT_COMPTE_PAR_DEFAUT = "Ce texte est placé sur le compte par défaut du réseau. Vérifiez le compte dans le calendrier.";

export type ResultatPlacement = { ok: true; avertissement: string } | { ok: false; message: string; aConfirmer?: "passe" | "proximite" | "quota" };

const RESEAUX_A_COMPTES: readonly IdReseau[] = ["linkedin", "facebook"];
/** Marque d'un identifiant Zernio : un compte Facebook ne sert jamais à un placement LinkedIn, et inversement. */
const MARQUE_AUTRE_RESEAU: Partial<Record<IdReseau, string>> = { linkedin: ":fb:", facebook: ":li:" };

/**
 * Place un texte du stock au calendrier : crée une entrée « proposée » (rien ne part) PAR compte, puis lie le texte au premier créneau.
 * Comptes : ceux de `choix.comptes`, sinon ceux du message (LinkedIn, Facebook) ; aucun : le compte par défaut, avec l'avertissement.
 * Deux comptes sur un même réseau = deux créneaux frères ; chacun a sa clé de rejeu, donc un nouvel essai ne double rien.
 * Une date passée ou voisine se confirme d'un clic : au premier refus, rien n'est lié au texte.
 */
export async function placerTexteDansCalendrier(m: MessageStock, choix: { jour: string; heure: string; reseau: IdReseau; confirmer?: boolean; comptes?: string[] }, cle: string): Promise<ResultatPlacement> {
  const autre = MARQUE_AUTRE_RESEAU[choix.reseau];
  const comptes = RESEAUX_A_COMPTES.includes(choix.reseau) ? (choix.comptes ?? comptesDe(m).filter((c) => !autre || !c.includes(autre))) : [];
  const cibles = comptes.length ? comptes : [COMPTE_PAR_DEFAUT];
  let premier: string | undefined;
  for (const compte of cibles) {
    const ajout = await ajouterEntree({
      jour: choix.jour,
      heure: choix.heure,
      compteCible: compte,
      reseau: choix.reseau,
      textes: { [choix.reseau]: { texte: m.texte, premierCommentaire: "" } },
      cle: comptes.length ? `${cle}-${empreinteTexte(compte)}` : cle,
      ...(choix.confirmer ? { confirmerPasse: true, confirmerProximite: true } : {}),
    });
    if (!ajout.ok) return { ok: false, message: ajout.avertissement ?? ajout.message, ...(ajout.aConfirmer ? { aConfirmer: ajout.aConfirmer } : {}) };
    premier ??= ajout.donnees.id;
  }
  const lien = await planifierEntreeStockAction(m.id, premier!);
  if (!lien.ok) return { ok: false, message: lien.message };
  return { ok: true, avertissement: comptes.length ? "" : AVERTISSEMENT_COMPTE_PAR_DEFAUT };
}

/** Archive un texte du stock (rien n'est supprimé) et rend le résultat de l'action. */
export async function archiverTexteStock(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const r = await archiverEntreeStockAction(id);
  return r.ok ? { ok: true } : { ok: false, message: r.message };
}

/** Une ligne « à placer » : deux gestes, « Placer dans le calendrier » (date, heure, réseau) et « Archiver ». */
function GestesTexte({ m, canaux }: { m: MessageStock; canaux: CanalRepere[] }) {
  const router = useRouter();
  const idForm = useId();
  const reseaux = reseauxDe(m);
  const [ouvert, setOuvert] = useState(false);
  const [jour, setJour] = useState("");
  const [heure, setHeure] = useState("09:00");
  const [reseau, setReseau] = useState<IdReseau | "">(reseaux[0] ?? "");
  const [aConfirmer, setAConfirmer] = useState<string | null>(null);
  // D14 · cases de compte (LinkedIn, Facebook) : ceux du message sont cochés d'avance ; décocher tout = compte par défaut.
  const stockes = comptesDe(m);
  const [decoches, setDecoches] = useState<string[]>([]);
  const duReseau = canaux.filter((c) => c.service === reseau);
  const coches = duReseau.filter((c) => stockes.includes(c.id) ? !decoches.includes(c.id) : decoches.includes(`+${c.id}`)).map((c) => c.id);
  const basculer = (id: string) => setDecoches((d) => (stockes.includes(id) ? (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]) : d.includes(`+${id}`) ? d.filter((x) => x !== `+${id}`) : [...d, `+${id}`]));
  const [cle] = useState(() => `stk-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`);
  const [enCours, demarrer] = useTransition();

  function placer(confirmer: boolean) {
    if (!jour || !reseau) return notifier.erreur("Choisissez un jour et un réseau.");
    demarrer(async () => {
      const r = await placerTexteDansCalendrier(m, { jour, heure, reseau, confirmer, ...(duReseau.length ? { comptes: coches } : {}) }, cle);
      if (r.ok) {
        notifier.succes("Texte placé dans le calendrier", r.avertissement || undefined);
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
          {coches.length === 0 && <p className="text-sm text-texte-doux">{AVERTISSEMENT_COMPTE_PAR_DEFAUT}</p>}
          {duReseau.length > 0 && (
            <fieldset data-comptes-placement className="text-sm">
              <legend className="font-semibold">Compte{duReseau.length > 1 ? "s" : ""}</legend>
              {duReseau.map((c) => (
                <label key={c.id} className="mr-3 inline-flex min-h-11 items-center gap-1">
                  <input type="checkbox" checked={coches.includes(c.id)} onChange={() => basculer(c.id)} className="size-5" />
                  {c.nom}
                </label>
              ))}
            </fieldset>
          )}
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
  const [compte, setCompte] = useState("");
  // D14 · les comptes enregistrés, lus une fois (lecture seule). Sans eux, aucun filtre ni pastille : l'écran reste celui d'avant.
  const [canaux, setCanaux] = useState<CanalRepere[]>([]);
  useEffect(() => {
    let vivant = true;
    listerComptesStockAction().then((c) => vivant && setCanaux(c), () => undefined);
    return () => { vivant = false; };
  }, []);
  const liste = filtrerStock(entrees, { reseau: reseau || undefined, etat: etat || undefined, echeanceAvant: avant || undefined, ...(compte ? { compte } : {}) });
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
        {canaux.length > 0 && (
          <label>
            Compte{" "}
            <select value={compte} onChange={(ev) => setCompte(ev.target.value)}>
              <option value="">Tous</option>
              {canaux.map((c) => (
                <option key={c.id} value={c.id}>{c.nom} · {nom(c.service as IdReseau)}</option>
              ))}
            </select>
          </label>
        )}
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
              {canaux.length > 0 && comptesDe(m).length > 0 && (
                <p data-comptes-texte className="flex flex-wrap items-center gap-x-3 text-sm">
                  {comptesDe(m).map((id) => {
                    const r = repereDe(id, canaux);
                    return r && r.famille !== "a-choisir" ? (
                      <span key={id} data-compte-famille={r.famille} title={r.nomCourt} className="font-semibold">
                        {r.nomComplet}
                      </span>
                    ) : null;
                  })}
                </p>
              )}
              {etatDe(m) === "en-stock" && <GestesTexte m={m} canaux={canaux} />}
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
