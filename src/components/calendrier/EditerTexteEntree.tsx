"use client";

/**
 * TC1 · Corriger le texte et le premier commentaire d'une entrée de créneau PAS ENCORE PARTIE, dans l'aperçu du calendrier.
 * L'enregistrement passe par `enregistrerFicheEntreeAction`, qui écrit `c.textes[réseau]` : c'est ce texte-là qui part chez Zernio.
 * Le premier commentaire ne se montre que là où il part vraiment (Facebook, Instagram, LinkedIn ; jamais une story).
 * Rien ne part d'ici : une entrée déjà validée repasse « à valider » et attend le clic Valider.
 */
import { useState, type ReactNode } from "react";
import { enregistrerFicheEntreeAction } from "@/app/(studio)/calendrier/actions";
import { premierCommentairePermis } from "@/domaine/calendrier/import-manuel";
import type { IdReseau } from "@/domaine/types";
import { LONGUEUR_MAX_PREMIER_COMMENTAIRE, LONGUEUR_MAX_TEXTE } from "./FicheEntree";

export const PHRASE_A_VALIDER_DE_NOUVEAU = "Le texte changé doit être validé de nouveau : rien ne part avant votre clic sur Valider.";

export interface ProprietesEditerTexteEntree {
  /** Clé de la carte : « creneau:<id>|<réseau> ». */
  cle: string;
  reseau: IdReseau;
  texte: string;
  premierCommentaire?: string;
  story?: boolean;
}

const CHAMP = "mt-1 block w-full rounded-[9px] border border-trait-fort bg-surface-2 p-2 text-sm text-texte";
const BOUTON = "min-h-11 lg:min-h-[38px] rounded-[10px] border border-trait-fort bg-surface-2 px-3 py-1.5 text-sm font-bold text-texte hover:bg-surface-3 disabled:opacity-60";

export function EditerTexteEntree({ cle, reseau, texte, premierCommentaire, story }: ProprietesEditerTexteEntree): ReactNode {
  const [t, setT] = useState(texte);
  const [c, setC] = useState(premierCommentaire ?? "");
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ton: "ok" | "refus"; texte: string } | null>(null);
  const avecCommentaire = premierCommentairePermis(reseau, story === true ? "story" : "fil");
  const id = `editer-${cle.replace(/[^A-Za-z0-9_-]/g, "-")}`;

  async function enregistrer() {
    if (enCours) return;
    setEnCours(true);
    setMessage(null);
    try {
      const r = await enregistrerFicheEntreeAction(cle, { texte: t, ...(avecCommentaire ? { premierCommentaire: c } : {}) });
      if (!r.ok) setMessage({ ton: "refus", texte: r.message });
      else if (!r.donnees.modifie) setMessage({ ton: "ok", texte: "Rien n'a changé." });
      else setMessage({ ton: "ok", texte: r.donnees.aRevalider ? `Enregistré. ${PHRASE_A_VALIDER_DE_NOUVEAU}` : "Enregistré. Rien n'est envoyé avant votre validation." });
    } catch {
      setMessage({ ton: "refus", texte: "Le texte n'a pas pu être enregistré. Réessayez." });
    } finally {
      setEnCours(false);
    }
  }

  return (
    <section data-editer-texte={cle} aria-label="Corriger le texte" className="mt-3 text-sm">
      <label htmlFor={`${id}-texte`} className="font-bold text-texte">
        Texte
      </label>
      <textarea id={`${id}-texte`} data-champ-texte value={t} onChange={(e) => setT(e.target.value)} rows={5} maxLength={LONGUEUR_MAX_TEXTE} className={CHAMP} />
      {avecCommentaire && (
        <>
          <label htmlFor={`${id}-commentaire`} className="mt-2 block font-bold text-texte">
            Premier commentaire
          </label>
          <textarea id={`${id}-commentaire`} data-champ-premier-commentaire value={c} onChange={(e) => setC(e.target.value)} rows={2} maxLength={LONGUEUR_MAX_PREMIER_COMMENTAIRE} className={CHAMP} />
        </>
      )}
      <p className="mt-1 text-xs text-texte-doux">{PHRASE_A_VALIDER_DE_NOUVEAU}</p>
      <button type="button" onClick={() => void enregistrer()} disabled={enCours} aria-busy={enCours} className={`${BOUTON} mt-2`}>
        Enregistrer
      </button>
      {message && (
        <p role={message.ton === "refus" ? "alert" : "status"} className="mt-1 text-xs font-bold text-texte">
          {message.texte}
        </p>
      )}
    </section>
  );
}
