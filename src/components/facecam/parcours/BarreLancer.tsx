"use client";

/** X-22d : la barre « Lancer » et ses boutons. Aucune action serveur : l'écran qui la pose décide quoi faire. */
import { useId } from "react";
import { gestesDeLaBarre, type EtatBarre, type GesteBarre } from "@/domaine/barre-lancer";

interface Proprietes {
  changements: number;
  etat: Omit<EtatBarre, "changements">;
  onGeste: (geste: GesteBarre) => void;
  /** Heure prévue de la vidéo en fabrication, déjà écrite (« 14:32 »). */
  finPrevue?: string;
}

const BASE = "w-full rounded-xl border border-(--charte-noir) px-4 text-base font-semibold disabled:opacity-50";
const PRINCIPAL = "min-h-14 bg-(--charte-orange) text-(--sur-orange)";
const SECONDAIRE = "min-h-11 bg-(--charte-ivoire) text-(--charte-noir)";

/** Ce que la barre annonce (lu à voix haute quand il change) ; rien sur l'aperçu quand il est éteint. */
function annonce({ etat, finPrevue }: Proprietes): string {
  if (etat.enFabrication) return finPrevue ? `Vidéo en fabrication : prête vers ${finPrevue}.` : "Vidéo en fabrication.";
  if (etat.premiereVideo) return "";
  if (etat.temoin === "en-file") return "Animation témoin en attente de son tour.";
  if (etat.temoin === "en-cours") return "Animation témoin en préparation.";
  if (etat.temoin === "echec") return "L'animation témoin n'a pas pu se faire. Votre vidéo n'est pas touchée.";
  if (etat.temoin === "pret") return "Animation témoin prête.";
  if (!etat.apercu) return "";
  if (etat.enApercu === "en-file") return "Aperçu en attente de son tour.";
  if (etat.enApercu === "en-cours") return "Aperçu en préparation.";
  if (etat.enApercu === "echec") return "L'aperçu n'a pas pu se faire. Votre vidéo n'est pas touchée.";
  if (etat.enApercu === "pret") return etat.perime ? "Vos choix ont changé depuis cet aperçu." : "Aperçu prêt.";
  return "";
}

/** Le dessin, sans crochet : l'essai appuie sur les boutons. */
export function corpsDeLaBarre(p: Proprietes & { idRaison: string }) {
  const { changements, etat, onGeste, idRaison } = p;
  return (
    <div className="space-y-2">
      <p aria-live="polite" className="text-sm text-(--charte-noir)">
        {annonce(p)}
      </p>
      {changements > 0 ? (
        <p className="text-sm text-(--charte-noir)">
          {changements} {changements > 1 ? "changements" : "changement"} à appliquer
        </p>
      ) : null}
      {gestesDeLaBarre({ ...etat, changements }).map((g) => (
        <div key={g.geste} className="space-y-1">
          <button type="button" disabled={!g.actif} aria-describedby={g.raison ? `${idRaison}-${g.geste}` : undefined} onClick={() => onGeste(g.geste)} className={`${BASE} ${g.principal ? PRINCIPAL : SECONDAIRE}`}>
            {g.libelle}
          </button>
          {g.raison ? (
            <p id={`${idRaison}-${g.geste}`} className="text-sm text-(--charte-noir)">
              {g.raison}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function BarreLancer(p: Proprietes) {
  return corpsDeLaBarre({ ...p, idRaison: useId() });
}
