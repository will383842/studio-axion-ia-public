"use client";

/**
 * Petit champ « Mot à commenter » de la fiche d'une publication Facebook/Instagram (T10 PR4).
 * Il enregistre seulement le mot (et le guide, facultatif) : rien n'est envoyé, aucune réponse automatique n'est allumée.
 */
import { useState } from "react";
import { enregistrerMotPublicationAction } from "@/app/(studio)/calendrier/actions/enregistrer-mot";

export function SaisieMotCommentaire({ cle, mot, guideId }: { cle: string; mot?: string; guideId?: string }) {
  const [valeur, setValeur] = useState(mot ?? "");
  const [guide, setGuide] = useState(guideId ?? "");
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ton: "ok" | "refus"; texte: string } | null>(null);

  async function enregistrer() {
    if (enCours) return;
    setEnCours(true);
    setMessage(null);
    try {
      const r = await enregistrerMotPublicationAction(cle, valeur, guide.trim() === "" ? undefined : guide);
      setMessage(r.ok ? { ton: "ok", texte: r.donnees.motCommentaire ? "Mot enregistré. Rien n'est envoyé." : "Mot retiré." } : { ton: "refus", texte: r.message });
    } catch {
      setMessage({ ton: "refus", texte: "Le mot n'a pas pu être enregistré. Réessayez." });
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div data-saisie-mot className="mt-4 border-t border-trait pt-3 text-sm">
      <label htmlFor={`mot-${cle}`} className="mb-1.5 block font-semibold text-texte-doux">
        Mot à commenter
      </label>
      <input id={`mot-${cle}`} value={valeur} onChange={(e) => setValeur(e.target.value)} maxLength={40} className="w-full rounded-champ border border-trait bg-surface-1 px-3 py-2" />
      <label htmlFor={`guide-${cle}`} className="mb-1.5 mt-2 block font-semibold text-texte-doux">
        Guide (facultatif, vide : inchangé)
      </label>
      <input id={`guide-${cle}`} value={guide} onChange={(e) => setGuide(e.target.value)} maxLength={80} className="w-full rounded-champ border border-trait bg-surface-1 px-3 py-2" />
      <p className="mt-1.5 text-xs text-texte-faible">Le mot doit figurer dans la légende. Enregistré dans le calendrier : rien n&apos;est envoyé, la réponse automatique reste éteinte.</p>
      <button type="button" onClick={enregistrer} disabled={enCours} className="mt-2 min-h-[38px] rounded-[10px] border border-trait-fort bg-surface-2 px-3 py-1.5 font-bold text-texte hover:bg-surface-3">
        Enregistrer le mot
      </button>
      {message && (
        <p role={message.ton === "refus" ? "alert" : "status"} className="mt-2 font-semibold text-texte">
          {message.texte}
        </p>
      )}
    </div>
  );
}
