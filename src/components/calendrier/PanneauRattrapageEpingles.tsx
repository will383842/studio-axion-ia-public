"use client";

/**
 * Rattrapage des épingles déjà faites pour le site. Trois gestes, jamais enchaînés tout seuls :
 * 1. « Voir les anciennes épingles » (essai) : liste ce qui peut être déclaré « maison, sans personne » ; rien n'est écrit ;
 * 2. « Déclarer les épingles cochées » : exige l'attestation cochée ET une confirmation ; écrit seulement une déclaration (refusée si l'interrupteur du site est allumé) ;
 * 3. « Essai du rattrapage » puis « Envoi réel » (confirmation) : le réel ne part que si l'interrupteur du site est allumé.
 */
import { useState } from "react";
import type { declarerAnciennesEpinglesAction, rattraperEpinglesSurLeSiteAction } from "@/app/(studio)/calendrier/importer-epingles/actions";

type Declaration = Awaited<ReturnType<typeof declarerAnciennesEpinglesAction>>;
type Rattrapage = Awaited<ReturnType<typeof rattraperEpinglesSurLeSiteAction>>;
export interface PropsPanneauRattrapageEpingles {
  declarer: typeof declarerAnciennesEpinglesAction;
  rattraper: typeof rattraperEpinglesSurLeSiteAction;
}

const BOUTON = "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-trait-fort bg-surface-1 px-4 text-sm font-bold text-texte hover:bg-surface-2 disabled:opacity-60";
const PANNE = "L'opération n'a pas pu être faite. Réessayez dans un instant.";
const NOMS: Array<[keyof Rattrapage["compte"], string]> = [["eligibles", "partent telles quelles"], ["photoWilliams", "photo de Williams"], ["tiersAvecCredit", "fond de tiers avec crédit"], ["tiersSansCredit", "fond de tiers sans crédit"], ["sujetFaibleAVerifier", "sujet faible, lien à vérifier"], ["sujetFaibleGardee", "sujet faible gardée (Pinterest seulement)"], ["sansEmplacement", "page sans emplacement"], ["sansImage", "sans image"], ["autres", "autres (lot non déclaré…)"]];

export function PanneauRattrapageEpingles({ declarer, rattraper }: PropsPanneauRattrapageEpingles) {
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [liste, setListe] = useState<Declaration | null>(null);
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [agrandie, setAgrandie] = useState<string | null>(null);
  const [attestation, setAttestation] = useState(false);
  const [essai, setEssai] = useState<Rattrapage | null>(null);

  async function lancer(travail: () => Promise<void>) {
    if (occupe) return;
    setOccupe(true);
    setMessage(null);
    try {
      await travail();
    } catch {
      setMessage(PANNE);
    } finally {
      setOccupe(false);
    }
  }

  const voir = () => lancer(async () => {
    const r = await declarer(false);
    setListe(r);
    setCoches(new Set());
    setMessage(`${r.declarables.length} épingle(s) déclarable(s), ${r.refusees.length} refusée(s). Rien n'a été écrit.`);
  });

  const declarerCoches = () => lancer(async () => {
    const ok = new Set(liste?.declarables.filter((l) => l.imageUrl).map((l) => l.visuelId));
    const choisis = [...coches].filter((i) => ok.has(i));
    if (!attestation || choisis.length === 0) return;
    if (!window.confirm(`Déclarer ${choisis.length} épingle(s) comme faites maison, sans aucune personne ? Rien n'est envoyé au site maintenant, mais ces épingles deviendront éligibles : si l'interrupteur du site est allumé plus tard, la comparaison quotidienne les enverra.`)) return;
    const r = await declarer(true, choisis, attestation);
    setMessage(r.refus ? `Refusé : ${r.refus}` : `${r.declarees.length} épingle(s) déclarée(s). Rien n'a été envoyé pour l'instant.`);
    setListe(await declarer(false));
    setCoches(new Set());
    setEssai(null);
  });

  const essayer = () => lancer(async () => {
    const r = await rattraper(false);
    setEssai(r);
    setMessage(`Essai : ${r.compte.eligibles} épingle(s) partiraient. Rien n'a été envoyé.`);
  });

  const envoyer = () => lancer(async () => {
    if (!essai || essai.compte.eligibles === 0) return;
    if (!window.confirm(`Envoyer réellement ${essai.compte.eligibles} image(s) au site ? (Ne part que si l'interrupteur du site est allumé.)`)) return;
    const r = await rattraper(true);
    setMessage("saute" in r && r.saute === "eteint" ? "Interrupteur du site éteint : rien n'est parti." : `${r.misEnFile} image(s) mise(s) en file pour le site.`);
  });

  const bascule = (id: string) => setCoches((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <section className="mt-8 rounded-lg border border-trait-fort p-4" aria-label="Rattrapage pour le site">
      <h2 className="text-lg font-bold text-texte">Rattraper les anciennes épingles pour le site</h2>
      <p className="mt-1 text-sm text-texte-doux">Étape 1 : déclarer, une par une, les anciennes épingles faites maison et sans personne. Étape 2 : essai du rattrapage. Étape 3 : envoi réel, avec confirmation.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={BOUTON} disabled={occupe} onClick={voir}>1. Voir les anciennes épingles</button>
        <button type="button" className={BOUTON} disabled={occupe} onClick={essayer}>2. Essai du rattrapage</button>
        <button type="button" className={BOUTON} disabled={occupe || !essai || essai.compte.eligibles === 0} onClick={envoyer}>3. Envoi réel…</button>
      </div>
      {message ? <p role="status" className="mt-3 text-sm font-bold text-texte">{message}</p> : null}
      {liste ? (
        <div className="mt-4">
          {liste.declarables.length ? (
            <>
              <ul className="space-y-1 text-sm">
                {liste.declarables.map((l) => (
                  <li key={l.visuelId}><label className="flex items-start gap-2"><input type="checkbox" aria-label={`Cocher ${l.titre}`} disabled={!l.imageUrl} checked={coches.has(l.visuelId)} onChange={() => bascule(l.visuelId)} />
                    {l.imageUrl ? (
                      <button type="button" className="shrink-0" aria-label={`Agrandir l'image de ${l.titre}`} onClick={() => setAgrandie(l.imageUrl ?? null)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={l.imageUrl} alt={`Image de ${l.titre}`} className="h-24 w-16 rounded border border-trait object-cover" />
                      </button>
                    ) : <span className="shrink-0 text-xs font-bold">Image indisponible : case bloquée.</span>}
                    <span>{l.titre}</span></label></li>
                ))}
              </ul>
              <label className="mt-3 flex items-start gap-2 text-sm font-bold"><input type="checkbox" checked={attestation} onChange={(e) => setAttestation(e.target.checked)} /><span>J&apos;atteste que les images cochées sont faites maison et ne montrent aucune personne.</span></label>
              <button type="button" className={`${BOUTON} mt-3`} disabled={occupe || !attestation || coches.size === 0} onClick={declarerCoches}>Déclarer les épingles cochées…</button>
            </>
          ) : <p className="text-sm">Aucune ancienne épingle à déclarer.</p>}
          {liste.refusees.length ? (
            <details className="mt-3 text-sm"><summary>{liste.refusees.length} refusée(s)</summary><ul className="mt-1 space-y-1">{liste.refusees.map((l) => <li key={l.visuelId}>{l.titre} — {l.motifs.join(" ; ")}</li>)}</ul></details>
          ) : null}
        </div>
      ) : null}
      {agrandie ? (
        <div role="dialog" aria-label="Image agrandie" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setAgrandie(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={agrandie} alt="Image agrandie de l'épingle" className="max-h-full max-w-full rounded-lg" />
        </div>
      ) : null}
      {essai ? (
        <ul className="mt-4 space-y-1 text-sm">{NOMS.map(([k, nom]) => <li key={k}>{nom} : {essai.compte[k]}</li>)}</ul>
      ) : null}
    </section>
  );
}
